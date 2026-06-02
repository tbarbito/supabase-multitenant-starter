// POST /api/admin/tokens — cria novo API token (admin+ da company)
// Body: { name, company_id, rate_limit_rpm?, monthly_quota? }
// Resposta inclui o token original UMA VEZ (não armazenamos em claro).

import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import { generateApiToken } from '@/lib/api-tokens';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const name = (body?.name as string | undefined)?.trim();
  const companyId = body?.company_id as string | undefined;
  const clientId = body?.client_id as string | undefined;
  const rateLimitRpm = body?.rate_limit_rpm ?? 60;
  const monthlyQuota = body?.monthly_quota ?? 10000;

  if (!name || name.length < 3) {
    return NextResponse.json({ error: 'invalid_name' }, { status: 422 });
  }
  if (!companyId) {
    return NextResponse.json({ error: 'missing_company_id' }, { status: 422 });
  }
  if (!clientId) {
    return NextResponse.json({ error: 'missing_client_id', detail: 'Todo token precisa estar vinculado a um cliente.' }, { status: 422 });
  }

  // Confere se o caller é admin+ da company (RLS também validaria mas damos erro claro)
  const { data: hasRole } = await supabase.rpc('has_role_in', {
    _company_id: companyId,
    _required: 'admin',
  });
  if (!hasRole) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }

  const { token, tokenHash, tokenPrefix } = generateApiToken();

  const service = createServiceClient();
  const { data, error } = await service
    .from('api_tokens')
    .insert({
      name,
      token_hash: tokenHash,
      token_prefix: tokenPrefix,
      company_id: companyId,
      client_id: clientId,
      created_by: user.id,
      scope: 'corpus:read',
      rate_limit_rpm: rateLimitRpm,
      monthly_quota: monthlyQuota,
    })
    .select('id, name, token_prefix, rate_limit_rpm, monthly_quota, created_at')
    .single();

  if (error || !data) {
    return NextResponse.json({ error: 'insert_failed', detail: error?.message }, { status: 500 });
  }

  // Shape estável documentado (docs/nativos-api-skill.md, runbook).
  // O campo `token.plaintext` aparece UMA ÚNICA vez na resposta — o cliente
  // tem que guardar imediatamente; depois disso só restam id + prefix.
  return NextResponse.json({
    ok: true,
    token: {
      plaintext: token,
      id: data.id,
      prefix: data.token_prefix,
      name: data.name,
      rate_limit_rpm: data.rate_limit_rpm,
      monthly_quota: data.monthly_quota,
      created_at: data.created_at,
    },
  });
}
