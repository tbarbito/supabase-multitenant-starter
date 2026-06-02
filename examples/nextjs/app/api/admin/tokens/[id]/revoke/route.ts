// POST /api/admin/tokens/[id]/revoke
import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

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
  const reason = (body?.reason as string | undefined)?.trim() ?? 'revoked by admin';

  const { error } = await supabase
    .from('api_tokens')
    .update({
      revoked_at: new Date().toISOString(),
      revoked_by: user.id,
      revoked_reason: reason,
    })
    .eq('id', id)
    .is('revoked_at', null);

  if (error) {
    return NextResponse.json({ error: 'revoke_failed', detail: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
