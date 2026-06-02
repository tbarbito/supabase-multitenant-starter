// POST /api/admin/clients — cria novo cliente B2B
import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const companyId = body?.company_id as string | undefined;
  const name = (body?.name as string | undefined)?.trim();
  const contactName = (body?.contact_name as string | undefined)?.trim() || null;
  const contactEmail = (body?.contact_email as string | undefined)?.trim().toLowerCase() || null;
  const cpfCnpj = (body?.cpf_cnpj as string | undefined)?.trim() || null;
  const notes = (body?.notes as string | undefined)?.trim() || null;

  if (!companyId) return NextResponse.json({ error: 'missing_company_id' }, { status: 422 });
  if (!name || name.length < 2) return NextResponse.json({ error: 'invalid_name' }, { status: 422 });

  const { data: hasRole } = await supabase.rpc('has_role_in', {
    _company_id: companyId,
    _required: 'admin',
  });
  if (!hasRole) return NextResponse.json({ error: 'forbidden' }, { status: 403 });

  const { data, error } = await supabase
    .from('api_clients')
    .insert({
      company_id: companyId,
      name,
      contact_name: contactName,
      contact_email: contactEmail,
      cpf_cnpj: cpfCnpj,
      notes,
      created_by: user.id,
    })
    .select('id, name')
    .single();

  if (error || !data) {
    return NextResponse.json({ error: 'insert_failed', detail: error?.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, client: data });
}
