import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { ClientForm } from '@/components/client-form';

export const dynamic = 'force-dynamic';

export default async function NewClientPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/auth/login');

  const appMeta = (user.app_metadata ?? {}) as {
    memberships?: { company_id: string; role: string }[];
    active_company_id?: string;
  };
  let companyId: string | undefined = appMeta.active_company_id ?? appMeta.memberships?.[0]?.company_id;
  let myRole: string = appMeta.memberships?.find((m) => m.company_id === companyId)?.role ?? 'viewer';
  if (!companyId) {
    const { data: m } = await supabase
      .from('memberships').select('company_id, role').eq('user_id', user.id).limit(1).maybeSingle();
    companyId = m?.company_id;
    myRole = m?.role ?? 'viewer';
  }
  if (!companyId) redirect('/dashboard');
  if (!(myRole === 'owner' || myRole === 'admin')) redirect('/dashboard');

  return (
    <main className="min-h-screen bg-background">
      <header className="border-b border-subtle">
        <div className="max-w-3xl mx-auto px-6 py-5 flex items-center justify-between">
          <Link href="/dashboard/admin/clients" className="text-sm text-muted hover:text-foreground">← Clientes</Link>
          <p className="text-[11px] tracking-[0.4em] text-muted uppercase">· nativos ·</p>
          <span className="w-16" />
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-6 py-12">
        <div className="mb-10">
          <h1 className="font-serif text-4xl text-foreground mb-2">Novo cliente</h1>
          <p className="text-sm text-muted">
            Cadastre uma empresa/cliente que vai consumir o endpoint. Depois você gera tokens vinculados a ele.
          </p>
        </div>
        <div className="bg-surface border border-subtle rounded-xl p-6">
          <ClientForm companyId={companyId} />
        </div>
      </div>
    </main>
  );
}
