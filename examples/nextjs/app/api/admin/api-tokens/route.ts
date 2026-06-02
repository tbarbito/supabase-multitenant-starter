// CRUD de API tokens (consumido pela UI admin).
// POST   /api/admin/api-tokens         → cria token, retorna plain UMA vez
// DELETE /api/admin/api-tokens/:id     → revoga token (em route dinâmica)

import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import { generateApiToken } from '@/lib/api-token';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const body = await req.json().catch(() => null);
  const name: string = body?.name?.trim() ?? '';
  const rateLimit: number = Math.min(Math.max(Number(body?.rate_limit_per_minute) || 60, 1), 600);

  if (name.length < 1 || name.length > 100) {
    return NextResponse.json({ error: 'invalid_name' }, { status: 400 });
  }

  const appMeta = (user.app_metadata ?? {}) as {
    active_company_id?: string;
    memberships?: { company_id: string; role: string }[];
  };
  let companyId = appMeta.active_company_id ?? appMeta.memberships?.[0]?.company_id;
  let myRole = appMeta.memberships?.find((m) => m.company_id === companyId)?.role ?? 'viewer';

  if (!companyId) {
    const { data: m } = await supabase
      .from('memberships')
      .select('company_id, role')
      .eq('user_id', user.id)
      .limit(1)
      .maybeSingle();
    companyId = m?.company_id;
    myRole = m?.role ?? 'viewer';
  }
  if (!companyId) return NextResponse.json({ error: 'no_active_company' }, { status: 400 });
  if (!(myRole === 'owner' || myRole === 'admin')) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }

  const { plain, hash, prefix } = generateApiToken();

  const service = createServiceClient();
  const { data, error } = await service
    .from('api_tokens')
    .insert({
      company_id: companyId,
      name,
      token_hash: hash,
      prefix,
      scopes: ['tutor:ask'],
      rate_limit_per_minute: rateLimit,
      created_by: user.id,
    })
    .select('id, name, prefix, scopes, rate_limit_per_minute, created_at')
    .single();

  if (error || !data) {
    return NextResponse.json({ error: 'insert_failed', detail: error?.message }, { status: 500 });
  }

  // Retorna o token plain UMA vez — cliente é responsável por copiar
  return NextResponse.json({
    ok: true,
    token: plain,
    ...data,
  });
}
