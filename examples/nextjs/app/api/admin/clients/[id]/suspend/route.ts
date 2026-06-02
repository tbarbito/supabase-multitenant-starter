// POST /api/admin/clients/[id]/suspend
// Suspende cliente E revoga todos os tokens ativos dele
import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';

export const runtime = 'nodejs';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const reason = (body?.reason as string | undefined)?.trim() ?? 'suspended by admin';
  const now = new Date().toISOString();

  // Atualiza o cliente (RLS valida admin+)
  const { error: clientErr } = await supabase
    .from('api_clients')
    .update({
      status: 'suspended',
      suspended_at: now,
      suspended_by: user.id,
      suspended_reason: reason,
    })
    .eq('id', id);
  if (clientErr) {
    return NextResponse.json({ error: 'suspend_failed', detail: clientErr.message }, { status: 500 });
  }

  // Revoga todos os tokens ativos do cliente — usa service pra garantir
  const service = createServiceClient();
  const { data: revoked, error: tokErr } = await service
    .from('api_tokens')
    .update({
      revoked_at: now,
      revoked_by: user.id,
      revoked_reason: `cliente suspenso: ${reason}`,
    })
    .eq('client_id', id)
    .is('revoked_at', null)
    .select('id');
  if (tokErr) {
    return NextResponse.json({ error: 'revoke_tokens_failed', detail: tokErr.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, revoked_tokens: revoked?.length ?? 0 });
}
