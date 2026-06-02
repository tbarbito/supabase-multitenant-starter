// Testa busca por similaridade com perguntas reais.
// Roda com: npm run search:test
//
// Embeda cada pergunta via OpenAI, faz busca via pgvector,
// e imprime os top-K chunks com score de similaridade.

import { createClient } from '@supabase/supabase-js';
import { embed } from '../lib/openai';

const TEST_COMPANY_ID = '28d1c536-9629-4b44-a77b-f76918c896ad';

const QUESTIONS = [
  'Como começo a meditar?',
  'O que é o silêncio interior?',
  'Existe espaço entre o que sinto e o que faço?',
  'Qual a melhor pizza de São Paulo?',          // off-topic — deve dar baixo
  'Como observar a respiração?',
];

async function searchChunks(supabase: any, queryEmbedding: number[], limit = 3) {
  const { data, error } = await supabase.rpc('match_lesson_chunks', {
    query_embedding: queryEmbedding,
    match_company_id: TEST_COMPANY_ID,
    match_count: limit,
  });
  if (error) {
    // RPC não existe; fazemos a query direta via raw SQL através do REST API
    // (com service_role bypassa RLS)
    const { data: raw, error: rawErr } = await supabase
      .from('lesson_chunks')
      .select('id, chunk_index, chunk_text, embedding')
      .eq('company_id', TEST_COMPANY_ID);
    if (rawErr) throw rawErr;

    return raw
      .map((c: any) => {
        const emb = typeof c.embedding === 'string' ? JSON.parse(c.embedding) : c.embedding;
        const sim = cosineSimilarity(queryEmbedding, emb as number[]);
        return { ...c, similarity: sim };
      })
      .sort((a: any, b: any) => b.similarity - a.similarity)
      .slice(0, limit);
  }
  return data;
}

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

async function main() {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  for (const question of QUESTIONS) {
    console.log(`\n━━━ ${question}`);
    const queryEmb = await embed(question);
    const results = await searchChunks(supabase, queryEmb, 3);

    for (const r of results) {
      const sim = (r.similarity * 100).toFixed(1).padStart(5);
      const preview = r.chunk_text.slice(0, 70).replace(/\n/g, ' ');
      console.log(`  ${sim}%  [#${r.chunk_index}]  ${preview}…`);
    }
  }
}

main().catch((err) => {
  console.error('✗ Falhou:', err);
  process.exit(1);
});
