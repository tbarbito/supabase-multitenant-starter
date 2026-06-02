// Valida Bearer token em endpoints /api/v1/*.
// Retorna o token + company associada se válido, ou null.

import { createServiceClient } from './supabase/service';
import { hashApiToken, looksLikeApiToken } from './api-token';
import type { NextRequest } from 'next/server';

export type ApiAuth = {
  token_id: string;
  company_id: string;
  scopes: string[];
  rate_limit_per_minute: number;
};

export type ApiAuthError =
  | 'missing_header'
  | 'malformed'
  | 'not_found'
  | 'revoked'
  | 'expired'
  | 'insufficient_scope';

export type ApiAuthResult =
  | { ok: true; auth: ApiAuth }
  | { ok: false; error: ApiAuthError };

function extractBearer(req: NextRequest): string | null {
  const header = req.headers.get('authorization') ?? req.headers.get('Authorization');
  if (!header) return null;
  const [scheme, value] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !value) return null;
  return value.trim();
}

export async function authenticateApiToken(
  req: NextRequest,
  requiredScope: string,
): Promise<ApiAuthResult> {
  const token = extractBearer(req);
  if (!token) return { ok: false, error: 'missing_header' };
  if (!looksLikeApiToken(token)) return { ok: false, error: 'malformed' };

  const hash = hashApiToken(token);
  const service = createServiceClient();

  const { data, error } = await service
    .from('api_tokens')
    .select('id, company_id, scopes, rate_limit_per_minute, status, expires_at')
    .eq('token_hash', hash)
    .maybeSingle();

  if (error || !data) return { ok: false, error: 'not_found' };
  if (data.status === 'revoked') return { ok: false, error: 'revoked' };
  if (data.expires_at && new Date(data.expires_at) < new Date()) {
    return { ok: false, error: 'expired' };
  }
  if (!data.scopes.includes(requiredScope)) {
    return { ok: false, error: 'insufficient_scope' };
  }

  // Atualiza last_used_at (fire-and-forget, sem await)
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  service
    .from('api_tokens')
    .update({ last_used_at: new Date().toISOString(), last_used_ip: ip ?? null })
    .eq('id', data.id)
    .then(() => undefined);

  return {
    ok: true,
    auth: {
      token_id: data.id,
      company_id: data.company_id,
      scopes: data.scopes,
      rate_limit_per_minute: data.rate_limit_per_minute,
    },
  };
}

export async function logApiCall(params: {
  api_token_id: string | null;
  company_id: string;
  endpoint: string;
  method: string;
  status_code: number;
  latency_ms: number;
  ip_address?: string | null;
  user_agent?: string | null;
  error_message?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const service = createServiceClient();
  await service.from('api_calls').insert({
    api_token_id: params.api_token_id,
    company_id: params.company_id,
    endpoint: params.endpoint,
    method: params.method,
    status_code: params.status_code,
    latency_ms: params.latency_ms,
    ip_address: params.ip_address ?? null,
    user_agent: params.user_agent ?? null,
    error_message: params.error_message ?? null,
    metadata: params.metadata ?? {},
  });
}
