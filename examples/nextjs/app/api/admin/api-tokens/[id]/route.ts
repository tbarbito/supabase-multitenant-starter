// DELETE /api/admin/api-tokens/:id → revoga (não deleta, deixa pra audit)

import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';

export const runtime = 'nodejs';

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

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

  const service = createServiceClient();
  const { data, error } = await service
    .from('api_tokens')
    .update({
      status: 'revoked',
      revoked_at: new Date().toISOString(),
      revoked_by: user.id,
    })
    .eq('id', id)
    .eq('company_id', companyId)
    .eq('status', 'active')
    .select('id')
    .single();

  if (error || !data) {
    return NextResponse.json({ error: 'not_found_or_already_revoked' }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
