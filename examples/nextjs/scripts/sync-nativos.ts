// Sincroniza topics + compilations do Supabase do Samir (nativos)
// pra nossas tabelas `lessons` + `lesson_chunks`, namespace company "nativos".
//
// Idempotente: cada compilation vira (ou atualiza) uma `lessons` row identificada
// por `metadata.nativos_compilation_id`. Se body mudou (cleaning_version diferente),
// re-chunka + re-embed.
//
// Roda com: npm run sync:nativos
//
// O conteúdo bruto do Samir é só metadata.body (já sanitizado). NÃO acessamos
// _source_ref nem _compilation_source_ref — regra do HANDOFF.

import { createClient } from '@supabase/supabase-js';
import { createNativosClient, type NativosCompilation } from '../lib/supabase/nativos';
import { chunkText } from '../lib/chunking';
import { embedBatch } from '../lib/openai';

const NATIVOS_COMPANY_ID = '00000000-0000-0000-0000-000000000a01';

type LessonRow = {
  id: string;
  metadata: Record<string, unknown>;
};

async function main() {
  const t0 = Date.now();

  // Cliente do Samir (anon — read-only)
  const nativos = createNativosClient();
  // Cliente nosso (service_role — pra inserir como company Nativos)
  const us = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  console.log('━━ Lendo compilations do projeto Nativos…');
  const { data: comps, error } = await nativos
    .from('compilations')
    .select('id, title, body, topic_slug, language, word_count, cleaning_version, rename_map_version, merge_status, cleaned_at, updated_at')
    .order('topic_slug')
    .order('title');

  if (error) throw new Error(`Falha ao ler compilations: ${error.message}`);
  if (!comps || comps.length === 0) {
    console.log('Nenhuma compilation encontrada. Nada a fazer.');
    return;
  }
  console.log(`✓ ${comps.length} compilations lidas.`);

  // Lê o que já temos no nosso banco pra essa company
  const { data: existing } = await us
    .from('lessons')
    .select('id, metadata')
    .eq('company_id', NATIVOS_COMPANY_ID);

  const existingByNativosId = new Map<string, LessonRow>();
  for (const l of (existing ?? []) as any[]) {
    const ext = l.metadata?.nativos_compilation_id;
    if (ext) existingByNativosId.set(ext, { id: l.id, metadata: l.metadata });
  }

  let created = 0;
  let updated = 0;
  let skipped = 0;
  let totalChunks = 0;

  for (const c of comps as unknown as NativosCompilation[]) {
    const existingRow = existingByNativosId.get(c.id);
    const prevCleaning = (existingRow?.metadata as any)?.nativos_cleaning_version;
    const prevRenameMap = (existingRow?.metadata as any)?.nativos_rename_map_version;

    const fingerprint = `${c.cleaning_version}|${c.rename_map_version}`;
    const previous = `${prevCleaning}|${prevRenameMap}`;

    if (existingRow && fingerprint === previous) {
      skipped++;
      console.log(`  ⊘  ${c.title}  (já sincronizada)`);
      continue;
    }

    const metadata = {
      source: 'nativos',
      nativos_compilation_id: c.id,
      nativos_topic_slug: c.topic_slug,
      nativos_language: c.language,
      nativos_word_count: c.word_count,
      nativos_cleaning_version: c.cleaning_version,
      nativos_rename_map_version: c.rename_map_version,
      nativos_merge_status: c.merge_status,
      nativos_updated_at: c.updated_at,
    };

    let lessonId = existingRow?.id;

    if (!existingRow) {
      const { data: newLesson, error: insErr } = await us
        .from('lessons')
        .insert({
          company_id: NATIVOS_COMPANY_ID,
          title: c.title,
          topic: c.topic_slug,
          order_index: 0,
          content: c.body,
          metadata,
          published_at: new Date().toISOString(),
        })
        .select('id')
        .single();
      if (insErr || !newLesson) throw new Error(`Falha ao criar lesson: ${insErr?.message}`);
      lessonId = newLesson.id;
      created++;
    } else {
      const { error: updErr } = await us
        .from('lessons')
        .update({
          title: c.title,
          topic: c.topic_slug,
          content: c.body,
          metadata,
          updated_at: new Date().toISOString(),
        })
        .eq('id', existingRow.id);
      if (updErr) throw new Error(`Falha ao atualizar lesson: ${updErr.message}`);
      updated++;
    }

    if (!lessonId) continue;

    // Re-chunka e re-embed
    const chunks = chunkText(c.body);
    const embeddings = await embedBatch(chunks);

    // Limpa chunks antigos
    await us.from('lesson_chunks').delete().eq('lesson_id', lessonId);

    const rows = chunks.map((text, idx) => ({
      lesson_id: lessonId,
      company_id: NATIVOS_COMPANY_ID,
      chunk_text: text,
      chunk_index: idx,
      embedding: JSON.stringify(embeddings[idx]),
      metadata: {
        source: 'nativos',
        nativos_compilation_id: c.id,
        nativos_topic_slug: c.topic_slug,
        nativos_language: c.language,
      },
    }));

    const { error: chunkErr } = await us.from('lesson_chunks').insert(rows);
    if (chunkErr) throw new Error(`Falha ao inserir chunks: ${chunkErr.message}`);

    totalChunks += chunks.length;
    console.log(`  ${existingRow ? '↻' : '✓'}  ${c.title}  (${chunks.length} chunks · ${c.word_count} words · ${c.language})`);
  }

  const dt = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`\n━━ Resumo`);
  console.log(`   Criadas:        ${created}`);
  console.log(`   Atualizadas:    ${updated}`);
  console.log(`   Sem mudanças:   ${skipped}`);
  console.log(`   Total chunks:   ${totalChunks}`);
  console.log(`   Tempo:          ${dt}s`);
}

main().catch((err) => {
  console.error('✗ Sync falhou:', err?.message ?? err);
  process.exit(1);
});
