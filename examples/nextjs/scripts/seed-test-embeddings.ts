// Re-embed dos 4 chunks da aula de teste com text-embedding-3-small (real).
// Roda com: npm run embeddings:test
//
// Conecta no Supabase via service_role (bypassa RLS) e atualiza
// public.lesson_chunks.embedding para cada chunk da aula de teste.

import { createClient } from '@supabase/supabase-js';
import { embedBatch, EMBEDDING_DIM } from '../lib/openai';

const TEST_LESSON_ID = '00000000-0000-0000-0000-000000000001';

async function main() {
  const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const SERVICE_ROLE = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  if (!SUPABASE_URL || !SERVICE_ROLE) {
    throw new Error('Faltam NEXT_PUBLIC_SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY no env.');
  }
  if (!process.env.OPENAI_API_KEY) {
    throw new Error('Falta OPENAI_API_KEY no env.');
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  console.log('→ Lendo chunks da aula de teste…');
  const { data: chunks, error: readErr } = await supabase
    .from('lesson_chunks')
    .select('id, chunk_index, chunk_text')
    .eq('lesson_id', TEST_LESSON_ID)
    .order('chunk_index');

  if (readErr) throw readErr;
  if (!chunks || chunks.length === 0) throw new Error('Nenhum chunk encontrado pra aula de teste.');

  console.log(`✓ ${chunks.length} chunks lidos.`);

  console.log('→ Gerando embeddings via text-embedding-3-small…');
  const texts = chunks.map((c) => c.chunk_text);
  const embeddings = await embedBatch(texts);

  if (embeddings.length !== chunks.length) {
    throw new Error(`Mismatch: ${embeddings.length} embeddings pra ${chunks.length} chunks.`);
  }
  if (embeddings[0].length !== EMBEDDING_DIM) {
    throw new Error(`Embedding dim ${embeddings[0].length} != esperado ${EMBEDDING_DIM}.`);
  }
  console.log(`✓ ${embeddings.length} embeddings gerados (${EMBEDDING_DIM}d cada).`);

  console.log('→ Atualizando lesson_chunks…');
  for (let i = 0; i < chunks.length; i++) {
    const { error: updErr } = await supabase
      .from('lesson_chunks')
      .update({ embedding: JSON.stringify(embeddings[i]) })
      .eq('id', chunks[i].id);
    if (updErr) throw updErr;
    process.stdout.write(`  chunk_index=${chunks[i].chunk_index} ✓\n`);
  }

  console.log('\n✅ Pronto. Embeddings reais persistidos.');
}

main().catch((err) => {
  console.error('✗ Falhou:', err);
  process.exit(1);
});
