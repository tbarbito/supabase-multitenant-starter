// Pipeline de ingestão: PDF/texto bruto → paráfrase → lesson (rascunho) + chunks.
//
// IMPORTANTE: o conteúdo bruto NUNCA é persistido. É processado em memória
// e descartado após gerar a lesson. Só o texto sanitizado fica no banco.

import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import { extractPDF } from '@/lib/pdf';
import { sanitizeText } from '@/lib/sanitize';
import { chunkText } from '@/lib/chunking';
import { embedBatch } from '@/lib/openai';
import { checkRateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const maxDuration = 300; // até 5min (paráfrase + embeddings)

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  // Rate limit: 5 ingestões/hora por usuário (são caras)
  const rl = checkRateLimit(`ingest:${user.id}`, 5, 60 * 60 * 1000);
  if (!rl.ok) {
    return NextResponse.json(
      { error: 'rate_limited', detail: `Espere ${Math.ceil(rl.resetMs / 1000)}s.` },
      { status: 429 },
    );
  }

  const appMeta = (user.app_metadata ?? {}) as {
    active_company_id?: string;
    memberships?: { company_id: string; role: string }[];
  };
  let companyId: string | undefined = appMeta.active_company_id ?? appMeta.memberships?.[0]?.company_id;
  let myRole = appMeta.memberships?.find((m) => m.company_id === companyId)?.role ?? 'viewer';

  if (!companyId) {
    const { data: m } = await supabase
      .from('memberships')
      .select('company_id, role')
      .eq('user_id', user.id)
      .limit(1)
      .maybeSingle();
    companyId = m?.company_id;
    myRole = m?.role ?? 'viewer';
  }

  if (!companyId) return NextResponse.json({ error: 'no_active_company' }, { status: 400 });

  const isStaff = myRole === 'owner' || myRole === 'admin' || myRole === 'professor';
  if (!isStaff) return NextResponse.json({ error: 'forbidden' }, { status: 403 });

  const formData = await request.formData().catch(() => null);
  if (!formData) return NextResponse.json({ error: 'invalid_form' }, { status: 400 });

  const file = formData.get('file') as File | null;
  const pastedText = (formData.get('text') as string | null)?.trim() ?? '';
  const title = (formData.get('title') as string | null)?.trim() ?? '';
  const topic = ((formData.get('topic') as string | null)?.trim() ?? '') || null;
  const orderIndex = parseInt((formData.get('order_index') as string | null) ?? '0', 10) || 0;

  if (!title || title.length < 3) {
    return NextResponse.json({ error: 'missing_title' }, { status: 400 });
  }

  let rawText = '';
  let pages: number | undefined;
  let filename = 'colado.txt';
  let sizeBytes = 0;

  if (file && file.size > 0) {
    if (file.size > 25 * 1024 * 1024) {
      return NextResponse.json({ error: 'file_too_large', detail: 'máx 25 MB' }, { status: 400 });
    }
    filename = file.name;
    sizeBytes = file.size;

    if (file.type === 'application/pdf' || filename.toLowerCase().endsWith('.pdf')) {
      const buffer = Buffer.from(await file.arrayBuffer());
      const extracted = await extractPDF(buffer);
      rawText = extracted.text;
      pages = extracted.pages;
    } else if (file.type.startsWith('text/') || filename.match(/\.(txt|md|markdown)$/i)) {
      rawText = await file.text();
    } else {
      return NextResponse.json({ error: 'unsupported_file_type' }, { status: 400 });
    }
  } else if (pastedText) {
    rawText = pastedText;
    sizeBytes = Buffer.byteLength(pastedText, 'utf8');
  } else {
    return NextResponse.json({ error: 'no_content' }, { status: 400 });
  }

  if (rawText.length < 200) {
    return NextResponse.json({ error: 'content_too_short' }, { status: 400 });
  }

  const service = createServiceClient();

  // Inicia registro de audit
  const { data: doc, error: docErr } = await service
    .from('knowledge_documents')
    .insert({
      company_id: companyId,
      filename,
      size_bytes: sizeBytes,
      pages,
      raw_chars: rawText.length,
      status: 'extracted',
      processed_by: user.id,
    })
    .select('id')
    .single();

  if (docErr || !doc) {
    return NextResponse.json({ error: 'audit_failed', detail: docErr?.message }, { status: 500 });
  }

  // === PARÁFRASE ===
  const sanitizeCtx = { user_id: user.id, company_id: companyId };
  let sanitized;
  try {
    sanitized = await sanitizeText(rawText, sanitizeCtx);
  } catch (err: any) {
    await service
      .from('knowledge_documents')
      .update({ status: 'failed', error_message: err?.message?.slice(0, 500) })
      .eq('id', doc.id);
    return NextResponse.json({ error: 'sanitize_failed', detail: err?.message }, { status: 500 });
  }

  if (sanitized.rejected) {
    await service
      .from('knowledge_documents')
      .update({
        status: 'failed',
        sanitized_chars: sanitized.sanitized.length,
        sanitize_tokens_in: sanitized.tokensIn,
        sanitize_tokens_out: sanitized.tokensOut,
        error_message: `Vazamento residual: ${sanitized.rejected.reason}`,
      })
      .eq('id', doc.id);
    return NextResponse.json(
      { error: 'sanitize_rejected', detail: sanitized.rejected },
      { status: 422 },
    );
  }

  await service
    .from('knowledge_documents')
    .update({
      status: 'sanitized',
      sanitized_chars: sanitized.sanitized.length,
      sanitize_tokens_in: sanitized.tokensIn,
      sanitize_tokens_out: sanitized.tokensOut,
    })
    .eq('id', doc.id);

  // === CRIA LESSON ===
  const { data: lesson, error: lessonErr } = await supabase
    .from('lessons')
    .insert({
      company_id: companyId,
      title,
      topic,
      order_index: orderIndex,
      content: sanitized.sanitized,
      created_by: user.id,
    })
    .select('id')
    .single();

  if (lessonErr || !lesson) {
    await service
      .from('knowledge_documents')
      .update({ status: 'failed', error_message: lessonErr?.message?.slice(0, 500) })
      .eq('id', doc.id);
    return NextResponse.json({ error: 'lesson_create_failed', detail: lessonErr?.message }, { status: 500 });
  }

  // === CHUNKS + EMBEDDINGS ===
  const chunks = chunkText(sanitized.sanitized);
  let embeddings: number[][];
  try {
    embeddings = await embedBatch(chunks, { ...sanitizeCtx, purpose: 'embedding' });
  } catch (err: any) {
    return NextResponse.json(
      { error: 'embedding_failed', detail: err?.message, lesson_id: lesson.id },
      { status: 500 },
    );
  }

  const rows = chunks.map((text, idx) => ({
    lesson_id: lesson.id,
    company_id: companyId!,
    chunk_text: text,
    chunk_index: idx,
    embedding: JSON.stringify(embeddings[idx]),
    metadata: { source: 'ingest', filename, tokens_estimate: Math.round(text.length / 4) },
  }));

  const { error: chunkErr } = await service.from('lesson_chunks').insert(rows);
  if (chunkErr) {
    return NextResponse.json({ error: 'chunks_insert_failed', detail: chunkErr.message }, { status: 500 });
  }

  await service
    .from('knowledge_documents')
    .update({ status: 'lesson_created', lesson_id: lesson.id })
    .eq('id', doc.id);

  return NextResponse.json({
    ok: true,
    lesson_id: lesson.id,
    chunks: chunks.length,
    raw_chars: rawText.length,
    sanitized_chars: sanitized.sanitized.length,
    tokens: { in: sanitized.tokensIn, out: sanitized.tokensOut },
  });
}
