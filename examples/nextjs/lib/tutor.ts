import { embed } from './openai';
import { sonnet, anthropic, TUTOR_MODEL } from './anthropic';
import { logLLM } from './llm-log';
import type { SupabaseClient } from '@supabase/supabase-js';

const SYSTEM_PROMPT = `Você é um tutor de estudo do Manancial, ajudando alunos a aprofundarem nos temas das aulas.

REGRAS INEGOCIÁVEIS:
1. NUNCA mencione livros, autores, páginas, capítulos, bibliografias ou referências. NUNCA diga "segundo X" ou "no livro Y".
2. NUNCA invente fatos. Se a base de conhecimento não traz resposta, diga com humildade que não tem material sobre isso.
3. NUNCA cite o nome do grupo ou organização que mantém o Manancial. Se perguntarem, diga apenas que é um grupo de estudo.
4. Apresente os conceitos como conhecimento próprio do tutor, com tom didático e acolhedor.
5. Use o material de contexto abaixo como fonte. Se a pergunta não pode ser respondida com ele, oriente o aluno a perguntar sobre outro tema.

ESTILO DAS RESPOSTAS:
- Escreva em parágrafos fluidos, tom de conversa contemplativa.
- EVITE títulos, headings, listas numeradas grandes e emojis. NÃO use "###", "##", "#".
- Use negrito (**) com moderação, apenas pra destacar 1-2 palavras-chave por resposta.
- Mantenha respostas de tamanho médio (3-6 parágrafos). Sem manuais ou tutoriais formatados.
- Português brasileiro, tom acolhedor mas sereno.`;

export type TutorContext = {
  user_id: string;
  company_id: string;
  session_id?: string | null;
};

export type TutorMatch = {
  id: string;
  lesson_id: string;
  chunk_index: number;
  chunk_text: string;
  similarity: number;
};

export type TutorResult = {
  answer: string;
  matches: TutorMatch[];
  metrics: {
    tokens_in: number;
    tokens_out: number;
    latency_ms: number;
  };
};

export async function retrieveContext(
  supabase: SupabaseClient,
  question: string,
  companyId: string,
  k = 5,
  minSimilarity = 0.3,
  ctx?: TutorContext,
): Promise<TutorMatch[]> {
  const queryEmbedding = await embed(question, ctx ? { ...ctx, purpose: 'embedding' } : undefined);
  const { data, error } = await supabase.rpc('match_lesson_chunks', {
    query_embedding: queryEmbedding as unknown as string,
    match_company_id: companyId,
    match_count: k,
    min_similarity: minSimilarity,
  });
  if (error) throw error;
  return (data ?? []) as TutorMatch[];
}

function buildUserMessage(matches: TutorMatch[], question: string): string {
  const context = matches
    .map((m, i) => `[trecho ${i + 1}]\n${m.chunk_text}`)
    .join('\n\n');
  return `Contexto disponível (use apenas o que estiver aqui):
${context}

Pergunta do aluno:
${question}`;
}

const NO_CONTEXT_ANSWER =
  'Ainda não tenho material sobre esse tema na nossa base de estudos. Pode me perguntar sobre algo das aulas que você está estudando?';

export async function askTutor(
  supabase: SupabaseClient,
  question: string,
  companyId: string,
  ctx?: TutorContext,
): Promise<TutorResult> {
  const t0 = Date.now();
  const matches = await retrieveContext(supabase, question, companyId, 5, 0.3, ctx);

  if (matches.length === 0) {
    return {
      answer: NO_CONTEXT_ANSWER,
      matches: [],
      metrics: { tokens_in: 0, tokens_out: 0, latency_ms: Date.now() - t0 },
    };
  }

  const res = await sonnet({
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: buildUserMessage(matches, question) }],
    max_tokens: 1024,
    temperature: 0.5,
    ctx: ctx ? { ...ctx, purpose: 'tutor' } : undefined,
  });

  const answerText = res.content
    .filter((b) => b.type === 'text')
    .map((b) => (b as { type: 'text'; text: string }).text)
    .join('');

  return {
    answer: answerText,
    matches,
    metrics: {
      tokens_in: res.usage.input_tokens,
      tokens_out: res.usage.output_tokens,
      latency_ms: Date.now() - t0,
    },
  };
}

export type StreamEvent =
  | { type: 'matches'; matches: TutorMatch[] }
  | { type: 'delta'; text: string }
  | { type: 'final'; answer: string; metrics: TutorResult['metrics'] };

export async function* askTutorStream(
  supabase: SupabaseClient,
  question: string,
  companyId: string,
  ctx?: TutorContext,
): AsyncGenerator<StreamEvent, void, unknown> {
  const t0 = Date.now();
  const matches = await retrieveContext(supabase, question, companyId, 5, 0.3, ctx);

  yield { type: 'matches', matches };

  if (matches.length === 0) {
    yield { type: 'delta', text: NO_CONTEXT_ANSWER };
    yield {
      type: 'final',
      answer: NO_CONTEXT_ANSWER,
      metrics: { tokens_in: 0, tokens_out: 0, latency_ms: Date.now() - t0 },
    };
    return;
  }

  const stream = anthropic.messages.stream({
    model: TUTOR_MODEL,
    max_tokens: 1024,
    temperature: 0.5,
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: buildUserMessage(matches, question) }],
  });

  let buffered = '';
  for await (const event of stream) {
    if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
      const text = event.delta.text;
      buffered += text;
      yield { type: 'delta', text };
    }
  }

  const finalMessage = await stream.finalMessage();
  const metrics = {
    tokens_in: finalMessage.usage.input_tokens,
    tokens_out: finalMessage.usage.output_tokens,
    latency_ms: Date.now() - t0,
  };

  if (ctx) {
    logLLM({
      ...ctx,
      provider: 'anthropic',
      model: TUTOR_MODEL,
      purpose: 'tutor',
      tokens_in: metrics.tokens_in,
      tokens_out: metrics.tokens_out,
      latency_ms: metrics.latency_ms,
      success: true,
    });
  }

  yield {
    type: 'final',
    answer: buffered,
    metrics,
  };
}
