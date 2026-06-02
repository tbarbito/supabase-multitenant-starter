import Anthropic from '@anthropic-ai/sdk';
import { logLLM, type LLMLog } from './llm-log';

// Timeout server-side dos requests pra Anthropic. Sem isso, um upstream lento
// (cold start, fila ou rede) pode deixar o handler pendurado indefinidamente,
// como aconteceu no test runbook (chamada hang >4min).
const ANTHROPIC_TIMEOUT_MS = 25_000;

const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
  timeout: ANTHROPIC_TIMEOUT_MS,
  maxRetries: 1,
});

export const TUTOR_MODEL = 'claude-sonnet-4-6';
export const GUARD_MODEL = 'claude-haiku-4-5-20251001';

type LogCtx = Pick<LLMLog, 'user_id' | 'company_id' | 'session_id' | 'purpose'>;

type MessageInput = {
  system?: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  max_tokens?: number;
  temperature?: number;
  ctx?: LogCtx;
};

export async function sonnet({ system, messages, max_tokens = 1024, temperature = 0.7, ctx }: MessageInput) {
  const t0 = Date.now();
  try {
    const res = await client.messages.create({
      model: TUTOR_MODEL,
      max_tokens,
      temperature,
      system,
      messages,
    });
    if (ctx) {
      logLLM({
        ...ctx,
        provider: 'anthropic',
        model: TUTOR_MODEL,
        tokens_in: res.usage.input_tokens,
        tokens_out: res.usage.output_tokens,
        latency_ms: Date.now() - t0,
        success: true,
      });
    }
    return res;
  } catch (err: any) {
    if (ctx) {
      logLLM({
        ...ctx,
        provider: 'anthropic',
        model: TUTOR_MODEL,
        latency_ms: Date.now() - t0,
        success: false,
        error_message: err?.message?.slice(0, 500),
      });
    }
    throw err;
  }
}

export async function haiku({ system, messages, max_tokens = 256, temperature = 0, ctx }: MessageInput) {
  const t0 = Date.now();
  try {
    const res = await client.messages.create({
      model: GUARD_MODEL,
      max_tokens,
      temperature,
      system,
      messages,
    });
    if (ctx) {
      logLLM({
        ...ctx,
        provider: 'anthropic',
        model: GUARD_MODEL,
        tokens_in: res.usage.input_tokens,
        tokens_out: res.usage.output_tokens,
        latency_ms: Date.now() - t0,
        success: true,
      });
    }
    return res;
  } catch (err: any) {
    if (ctx) {
      logLLM({
        ...ctx,
        provider: 'anthropic',
        model: GUARD_MODEL,
        latency_ms: Date.now() - t0,
        success: false,
        error_message: err?.message?.slice(0, 500),
      });
    }
    throw err;
  }
}

export { client as anthropic };
