// =============================================================================
// Pricing — tabela de preços e helpers de formatação
// =============================================================================
// Centraliza preços (USD/1M tokens) de cada modelo, conversão pra BRL, e
// estimativa de custo pra rows de `api_calls` (que não persistem `model`).
//
// Os preços aqui são consultados também pelo llm-log.ts pra gravar `cost_usd`
// em `llm_calls`. Mudou de tier? Edita aqui e o resto reflete.
// =============================================================================

// Preços em USD por 1M tokens (referência: Maio 2026).
// docs.anthropic.com/en/docs/about-claude/pricing
// platform.openai.com/docs/pricing
export const PRICES: Record<string, { input: number; output: number }> = {
  'claude-sonnet-4-6': { input: 3, output: 15 },
  'claude-sonnet-4-7': { input: 3, output: 15 },
  'claude-opus-4-7': { input: 15, output: 75 },
  'claude-haiku-4-5-20251001': { input: 1, output: 5 },
  'text-embedding-3-small': { input: 0.02, output: 0 },
  'text-embedding-3-large': { input: 0.13, output: 0 },
};

// Modelo default pra rows que não persistem `model` (api_calls).
// O tutor Nativos sempre roda Sonnet 4.6 hoje.
const DEFAULT_API_CALL_MODEL = 'claude-sonnet-4-6';

// Taxa USD→BRL. Configurável via env, default 5.50.
function brlRate(): number {
  const env = Number(process.env.USD_TO_BRL ?? '');
  return Number.isFinite(env) && env > 0 ? env : 5.5;
}

export function estimateCostUsd(model: string, tokensIn: number, tokensOut: number): number {
  const p = PRICES[model];
  if (!p) return 0;
  return (tokensIn * p.input + tokensOut * p.output) / 1_000_000;
}

// Estima custo de uma row de api_calls (que persiste tokens_in/out mas não o modelo).
export function estimateApiCallCost(call: { tokens_in?: number | null; tokens_out?: number | null }): number {
  return estimateCostUsd(DEFAULT_API_CALL_MODEL, call.tokens_in ?? 0, call.tokens_out ?? 0);
}

// Formata USD adaptando precisão à magnitude.
//   $0.0000 — frações de cent
//   $0.012  — uns cents
//   $1.23   — dólares
//   <$0.0001 — quando é literalmente zero estimado mas tem tokens
export function formatUsd(value: number): string {
  if (value === 0) return '$0';
  if (value < 0.0001) return '<$0.0001';
  if (value < 0.01) return `$${value.toFixed(4)}`;
  if (value < 1) return `$${value.toFixed(3)}`;
  return `$${value.toFixed(2)}`;
}

// Formata em BRL usando taxa atual. Mesma lógica adaptativa.
export function formatBrl(usd: number): string {
  const brl = usd * brlRate();
  if (brl === 0) return 'R$0';
  if (brl < 0.001) return '<R$0,001';
  if (brl < 0.01) return `R$${brl.toFixed(4).replace('.', ',')}`;
  if (brl < 1) return `R$${brl.toFixed(3).replace('.', ',')}`;
  return `R$${brl.toFixed(2).replace('.', ',')}`;
}

// Atalho pra mostrar "$0.0023 · R$0,013" inline.
export function formatUsdBrl(usd: number): string {
  return `${formatUsd(usd)} · ${formatBrl(usd)}`;
}
