import OpenAI from 'openai';
import { logLLM, type LLMLog } from './llm-log';

// Embeddings normalmente são rápidos (~100-500ms). Timeout curto pra não
// segurar a request principal se OpenAI estiver lento.
const OPENAI_TIMEOUT_MS = 15_000;

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
  timeout: OPENAI_TIMEOUT_MS,
  maxRetries: 1,
});

export const EMBEDDING_MODEL = 'text-embedding-3-small';
export const EMBEDDING_DIM = 1536;

type LogCtx = Pick<LLMLog, 'user_id' | 'company_id' | 'session_id' | 'purpose'>;

export async function embed(text: string, ctx?: LogCtx): Promise<number[]> {
  const t0 = Date.now();
  try {
    const res = await client.embeddings.create({
      model: EMBEDDING_MODEL,
      input: text,
    });
    if (ctx) {
      logLLM({
        ...ctx,
        provider: 'openai',
        model: EMBEDDING_MODEL,
        tokens_in: res.usage?.total_tokens ?? Math.round(text.length / 4),
        tokens_out: 0,
        latency_ms: Date.now() - t0,
        success: true,
      });
    }
    return res.data[0].embedding;
  } catch (err: any) {
    if (ctx) {
      logLLM({
        ...ctx,
        provider: 'openai',
        model: EMBEDDING_MODEL,
        latency_ms: Date.now() - t0,
        success: false,
        error_message: err?.message?.slice(0, 500),
      });
    }
    throw err;
  }
}

export async function embedBatch(texts: string[], ctx?: LogCtx): Promise<number[][]> {
  const t0 = Date.now();
  try {
    const res = await client.embeddings.create({
      model: EMBEDDING_MODEL,
      input: texts,
    });
    if (ctx) {
      logLLM({
        ...ctx,
        provider: 'openai',
        model: EMBEDDING_MODEL,
        tokens_in:
          res.usage?.total_tokens ?? Math.round(texts.reduce((acc, t) => acc + t.length, 0) / 4),
        tokens_out: 0,
        latency_ms: Date.now() - t0,
        success: true,
      });
    }
    return res.data.map((d) => d.embedding);
  } catch (err: any) {
    if (ctx) {
      logLLM({
        ...ctx,
        provider: 'openai',
        model: EMBEDDING_MODEL,
        latency_ms: Date.now() - t0,
        success: false,
        error_message: err?.message?.slice(0, 500),
      });
    }
    throw err;
  }
}
