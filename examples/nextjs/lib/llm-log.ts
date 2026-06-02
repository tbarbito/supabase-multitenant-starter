// Helper assíncrono (fire-and-forget) pra logar chamadas LLM em llm_calls.
// Não bloqueia o fluxo principal — se logar falhar, só warna.

import { createServiceClient } from './supabase/service';
import { estimateCostUsd } from './pricing';

export type LLMLog = {
  user_id?: string | null;
  company_id?: string | null;
  session_id?: string | null;
  provider: 'openai' | 'anthropic';
  model: string;
  purpose:
    | 'embedding'
    | 'tutor'
    | 'input_guard'
    | 'output_guard_rewrite'
    | 'output_guard_judge'
    | 'sanitize';
  tokens_in?: number;
  tokens_out?: number;
  cost_usd?: number;
  latency_ms?: number;
  success?: boolean;
  error_message?: string;
};

// Preços centralizados em lib/pricing.ts — importado acima como `estimateCostUsd`.

export function logLLM(entry: LLMLog): void {
  const cost =
    entry.cost_usd ?? estimateCostUsd(entry.model, entry.tokens_in ?? 0, entry.tokens_out ?? 0);
  const row = {
    user_id: entry.user_id ?? null,
    company_id: entry.company_id ?? null,
    session_id: entry.session_id ?? null,
    provider: entry.provider,
    model: entry.model,
    purpose: entry.purpose,
    tokens_in: entry.tokens_in ?? 0,
    tokens_out: entry.tokens_out ?? 0,
    cost_usd: Number(cost.toFixed(8)),
    latency_ms: entry.latency_ms ?? null,
    success: entry.success ?? true,
    error_message: entry.error_message ?? null,
  };

  // Fire-and-forget
  const service = createServiceClient();
  service
    .from('llm_calls')
    .insert(row)
    .then(({ error }) => {
      if (error) console.warn('[llm-log] falha:', error.message);
    });
}
