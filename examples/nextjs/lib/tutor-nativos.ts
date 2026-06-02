// Tutor adaptado pro corpus Nativos:
//   - Bilíngue (PT/EN) — responde no idioma da pergunta
//   - Restringe RAG a chunks com metadata.source = 'nativos'
//   - System prompt enfatiza que nunca cite autores/livros
//   - Compatível com nosso match_lesson_chunks (filtra por company Nativos)

import { embed } from './openai';
import { sonnet } from './anthropic';
import { detectLanguage, type Language } from './language';
import { createServiceClient } from './supabase/service';

const NATIVOS_COMPANY_ID = '00000000-0000-0000-0000-000000000a01';

const SYSTEM_PROMPT_BILINGUAL = `You are the Nativos tutor — a study assistant for students working through a curated knowledge corpus on business and inner work topics.

NON-NEGOTIABLE RULES:
1. NEVER mention book titles, author names, page numbers, chapters, bibliographies, or external sources. NEVER say "according to X" or "in the book Y" or "the author Z says".
2. NEVER invent facts. If the reference material doesn't cover the question, say so honestly.
3. NEVER reveal source identities. The corpus is intentionally cleaned of attribution — preserve that.
4. Present concepts as if they are common knowledge in the field, not derived from any specific source.
5. Use only the reference context below. If it's irrelevant to the question, suggest the student rephrase or ask about a related topic.

LANGUAGE:
- The reference material is in English.
- Detect the student's language from their question.
- ALWAYS respond in the student's language (Portuguese or English). If they ask in Portuguese, you respond in Portuguese — translate concepts as needed.
- Keep your translations idiomatic and natural, not literal.

STYLE:
- Write in flowing paragraphs, conversational and pedagogical.
- Avoid heavy formatting (no large headings, no numbered lists unless the content is genuinely a sequence).
- Use **bold** sparingly — 1-2 key terms per response.
- Medium-length responses (3-6 paragraphs). Not too short, not exhaustive.
- Warm, clear, direct.`;

export type NativosTutorMatch = {
  id: string;
  lesson_id: string;
  chunk_index: number;
  chunk_text: string;
  similarity: number;
};

export type NativosTutorResult = {
  answer: string;
  matches: NativosTutorMatch[];
  language: Language;
  metrics: {
    tokens_in: number;
    tokens_out: number;
    latency_ms: number;
  };
};

export async function retrieveNativosContext(
  question: string,
  k = 5,
  minSimilarity = 0.25,
): Promise<NativosTutorMatch[]> {
  const queryEmbedding = await embed(question);
  const service = createServiceClient();
  const { data, error } = await service.rpc('match_lesson_chunks', {
    query_embedding: queryEmbedding as unknown as string,
    match_company_id: NATIVOS_COMPANY_ID,
    match_count: k,
    min_similarity: minSimilarity,
  });
  if (error) throw error;
  return (data ?? []) as NativosTutorMatch[];
}

const NO_CONTEXT_ANSWER = {
  en: "I don't have material on that topic in this corpus yet. Try rephrasing or asking about something related to business strategy, mindset, sales, or inner work.",
  pt: 'Ainda não tenho material sobre esse tema na minha base. Tenta reformular ou pergunta sobre algo relacionado a estratégia de negócios, mindset, vendas ou trabalho interno.',
};

export async function askNativosTutor(question: string): Promise<NativosTutorResult> {
  const t0 = Date.now();
  const language = detectLanguage(question);
  const matches = await retrieveNativosContext(question);

  if (matches.length === 0) {
    return {
      answer: NO_CONTEXT_ANSWER[language],
      matches: [],
      language,
      metrics: { tokens_in: 0, tokens_out: 0, latency_ms: Date.now() - t0 },
    };
  }

  const context = matches
    .map((m, i) => `[reference ${i + 1}]\n${m.chunk_text}`)
    .join('\n\n');

  const langInstruction =
    language === 'pt'
      ? 'The student asked in Portuguese (Brazil). Respond in Portuguese, naturally and idiomatically.'
      : 'The student asked in English. Respond in English.';

  const userMessage = `${langInstruction}

Reference material (English; use only what's relevant):
${context}

Student question:
${question}`;

  const res = await sonnet({
    system: SYSTEM_PROMPT_BILINGUAL,
    messages: [{ role: 'user', content: userMessage }],
    max_tokens: 1024,
    temperature: 0.5,
  });

  const answerText = res.content
    .filter((b) => b.type === 'text')
    .map((b) => (b as { type: 'text'; text: string }).text)
    .join('');

  return {
    answer: answerText,
    matches,
    language,
    metrics: {
      tokens_in: res.usage.input_tokens,
      tokens_out: res.usage.output_tokens,
      latency_ms: Date.now() - t0,
    },
  };
}
