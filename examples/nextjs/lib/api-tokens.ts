// Geração, validação e lock anti-share dos API tokens (`/api/v1/*`).
//
// Formato: nat_live_<32 bytes hex>
// Armazenamos só o SHA-256. Original mostrado uma vez na criação.
//
// Lock anti-share: 60s sliding window por fingerprint (sha256(ip + UA)).
// Mesma fingerprint ou lock expirado → libera. Fingerprint diferente +
// lock vivo → rejeita com TOKEN_IN_USE_ELSEWHERE.

import { createHash, randomBytes } from 'node:crypto';
import { createServiceClient } from './supabase/service';

export const TOKEN_PREFIX = 'nat_live_';
export const LOCK_WINDOW_SECONDS = 60;

export type GeneratedToken = {
  token: string;       // o token completo, mostrado UMA vez ao admin
  tokenHash: string;   // SHA-256 hex, persistido
  tokenPrefix: string; // primeiros 16 chars do token completo (pra debug/UI)
};

export function generateApiToken(): GeneratedToken {
  const bytes = randomBytes(32).toString('hex');
  const token = `${TOKEN_PREFIX}${bytes}`;
  const tokenHash = sha256Hex(token);
  const tokenPrefix = token.slice(0, 16) + '…';
  return { token, tokenHash, tokenPrefix };
}

export function sha256Hex(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

export function fingerprintOf(ip: string | null, userAgent: string | null): string {
  return sha256Hex(`${ip ?? 'unknown'}|${userAgent ?? 'unknown'}`);
}

export type TokenValidationError =
  | 'missing_authorization'
  | 'malformed_token'
  | 'invalid_token'
  | 'token_revoked'
  | 'token_in_use_elsewhere'
  | 'rate_limited'
  | 'quota_exceeded';

export type ValidatedToken = {
  id: string;
  name: string;
  company_id: string;
  scope: string;
  rate_limit_rpm: number;
  monthly_quota: number | null;
  monthly_usage: number;
};

export type ValidationResult =
  | { ok: true; token: ValidatedToken }
  | { ok: false; error: TokenValidationError; detail?: string };

/**
 * Valida o Authorization header, aplica lock anti-share, rate limit e quota.
 * Em caso de sucesso, atualiza last_used_at + lock_expires_at.
 */
export async function validateAndLockToken(
  authorizationHeader: string | null,
  fingerprint: string,
): Promise<ValidationResult> {
  if (!authorizationHeader) {
    return { ok: false, error: 'missing_authorization' };
  }

  const match = authorizationHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return { ok: false, error: 'malformed_token', detail: 'Use: Authorization: Bearer nat_live_...' };
  }
  const token = match[1].trim();
  if (!token.startsWith(TOKEN_PREFIX)) {
    return { ok: false, error: 'malformed_token', detail: `Token deve começar com "${TOKEN_PREFIX}"` };
  }

  const tokenHash = sha256Hex(token);
  const service = createServiceClient();

  const { data: row, error } = await service
    .from('api_tokens')
    .select('id, name, company_id, scope, rate_limit_rpm, monthly_quota, monthly_usage, usage_period_start, current_fingerprint, lock_expires_at, revoked_at')
    .eq('token_hash', tokenHash)
    .maybeSingle();

  if (error || !row) {
    return { ok: false, error: 'invalid_token' };
  }
  if (row.revoked_at) {
    return { ok: false, error: 'token_revoked' };
  }

  const now = new Date();

  // Lock anti-share — desativado para tokens compartilhados (scope contém
  // "shared"): ex. token distribuído num GPT/integração usada por vários
  // clientes legítimos ao mesmo tempo, vindos de IPs/fingerprints diferentes.
  const isShared = (row.scope ?? '').includes('shared');
  const lockAlive = row.lock_expires_at && new Date(row.lock_expires_at) > now;
  const sameFingerprint = row.current_fingerprint === fingerprint;
  if (!isShared && lockAlive && !sameFingerprint) {
    return {
      ok: false,
      error: 'token_in_use_elsewhere',
      detail: `Token em uso por outro cliente. Tente novamente em ${LOCK_WINDOW_SECONDS}s.`,
    };
  }

  // Quota mensal (reseta se virou o mês)
  const currentMonth = startOfMonth(now);
  const periodStart = new Date(row.usage_period_start);
  let monthlyUsage = row.monthly_usage;
  let periodReset = false;
  if (periodStart < currentMonth) {
    monthlyUsage = 0;
    periodReset = true;
  }
  if (row.monthly_quota !== null && monthlyUsage >= row.monthly_quota) {
    return { ok: false, error: 'quota_exceeded', detail: `Quota mensal de ${row.monthly_quota} atingida.` };
  }

  // Rate limit por minuto (consulta api_calls do último minuto)
  const oneMinuteAgo = new Date(now.getTime() - 60_000).toISOString();
  const { count: recentCount } = await service
    .from('api_calls')
    .select('id', { count: 'exact', head: true })
    .eq('token_id', row.id)
    .gte('created_at', oneMinuteAgo);
  if ((recentCount ?? 0) >= row.rate_limit_rpm) {
    return { ok: false, error: 'rate_limited', detail: `Máximo ${row.rate_limit_rpm} req/min.` };
  }

  // Atualiza lock + last_used_at + uso
  const update: Record<string, unknown> = {
    current_fingerprint: fingerprint,
    lock_expires_at: new Date(now.getTime() + LOCK_WINDOW_SECONDS * 1000).toISOString(),
    last_used_at: now.toISOString(),
    monthly_usage: monthlyUsage + 1,
  };
  if (periodReset) {
    update.usage_period_start = currentMonth.toISOString().slice(0, 10);
  }
  await service.from('api_tokens').update(update).eq('id', row.id);

  return {
    ok: true,
    token: {
      id: row.id,
      name: row.name,
      company_id: row.company_id,
      scope: row.scope,
      rate_limit_rpm: row.rate_limit_rpm,
      monthly_quota: row.monthly_quota,
      monthly_usage: monthlyUsage + 1,
    },
  };
}

function startOfMonth(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
}

/**
 * Códigos HTTP recomendados por tipo de erro.
 */
export function httpStatusForError(err: TokenValidationError): number {
  switch (err) {
    case 'missing_authorization': return 401;
    case 'malformed_token':       return 401;
    case 'invalid_token':         return 401;
    case 'token_revoked':         return 403;
    case 'token_in_use_elsewhere': return 409;
    case 'rate_limited':          return 429;
    case 'quota_exceeded':        return 429;
  }
}
