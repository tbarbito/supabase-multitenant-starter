import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import { chunkText } from '@/lib/chunking';
import { embedBatch } from '@/lib/openai';

export const runtime = 'nodejs';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: lessonId } = await params;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  // Lê a aula. RLS garante que só professor+ vê rascunho/publicado.
  const { data: lesson, error: lessonErr } = await supabase
    .from('lessons')
    .select('id, company_id, title, content')
    .eq('id', lessonId)
    .single();

  if (lessonErr || !lesson) {
    return NextResponse.json({ error: 'lesson_not_found', detail: lessonErr?.message }, { status: 404 });
  }

  const chunks = chunkText(lesson.content);
  if (chunks.length === 0) {
    return NextResponse.json({ error: 'empty_content' }, { status: 400 });
  }

  let embeddings: number[][];
  try {
    embeddings = await embedBatch(chunks, {
      user_id: user.id,
      company_id: lesson.company_id,
      purpose: 'embedding',
    });
  } catch (err: any) {
    return NextResponse.json({ error: 'embedding_failed', detail: err?.message }, { status: 500 });
  }

  const service = createServiceClient();

  // Limpa chunks antigos e insere novos.
  const { error: delErr } = await service
    .from('lesson_chunks')
    .delete()
    .eq('lesson_id', lessonId);
  if (delErr) {
    return NextResponse.json({ error: 'delete_old_failed', detail: delErr.message }, { status: 500 });
  }

  const rows = chunks.map((text, idx) => ({
    lesson_id: lessonId,
    company_id: lesson.company_id,
    chunk_text: text,
    chunk_index: idx,
    embedding: JSON.stringify(embeddings[idx]),
    metadata: { source: 'manual', tokens_estimate: Math.round(text.length / 4) },
  }));

  const { error: insErr } = await service.from('lesson_chunks').insert(rows);
  if (insErr) {
    return NextResponse.json({ error: 'insert_failed', detail: insErr.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, chunks: chunks.length });
}
