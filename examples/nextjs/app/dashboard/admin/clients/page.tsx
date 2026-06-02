import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

function timeAgo(iso: string | null): string {
  if (!iso) return 'nunca';
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'agora';
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d`;
  return new Date(iso).toLocaleDateString('pt-BR');
}

export default async function AdminClientsPage() {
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

  const { data: clients } = await supabase
    .from('api_clients')
    .select('id, name, contact_name, contact_email, status, created_at, api_tokens(id, revoked_at, last_used_at, monthly_usage)')
    .eq('company_id', companyId)
    .order('status')
    .order('name');

  return (
    <main className="min-h-screen bg-background">
      <header className="border-b border-subtle">
        <div className="max-w-5xl mx-auto px-6 py-5 flex items-center justify-between">
          <Link href="/dashboard" className="text-sm text-muted hover:text-foreground">← Dashboard</Link>
          <p className="text-[11px] tracking-[0.4em] text-muted uppercase">· nativos ·</p>
          <span className="w-16" />
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-6 py-12">
        <div className="flex items-start justify-between gap-4 flex-wrap mb-10">
          <div>
            <h1 className="font-serif text-4xl text-foreground mb-2">Clientes API</h1>
            <p className="text-sm text-muted">
              Empresas e contatos que consomem o endpoint <code className="text-xs">/api/v1/ask</code>.
              Cada cliente pode ter múltiplos tokens (prod, staging, webhook…).
            </p>
          </div>
          <Link
            href="/dashboard/admin/clients/new"
            className="px-5 py-2.5 bg-primary text-background font-semibold rounded-md hover:bg-primary-hover transition-colors text-sm shrink-0"
          >
            + Novo cliente
          </Link>
        </div>

        {!clients || clients.length === 0 ? (
          <div className="bg-surface border border-subtle rounded-xl p-12 text-center">
            <p className="font-serif italic text-muted mb-3">Nenhum cliente cadastrado ainda.</p>
            <Link href="/dashboard/admin/clients/new" className="text-primary hover:underline text-sm">
              Cadastrar o primeiro →
            </Link>
          </div>
        ) : (
          <div className="grid gap-3">
            {clients.map((c: any) => {
              const activeTokens = (c.api_tokens ?? []).filter((t: any) => !t.revoked_at);
              const totalUsage = (c.api_tokens ?? []).reduce((acc: number, t: any) => acc + (t.monthly_usage ?? 0), 0);
              const lastUsed = (c.api_tokens ?? [])
                .map((t: any) => t.last_used_at)
                .filter(Boolean)
                .sort()
                .reverse()[0] ?? null;
              const isSuspended = c.status === 'suspended';
              return (
                <Link
                  key={c.id}
                  href={`/dashboard/admin/clients/${c.id}`}
                  className={`group block bg-surface border border-subtle rounded-xl p-5 hover:border-primary/40 hover:bg-surface-elevated transition-all ${isSuspended ? 'opacity-60' : ''}`}
                >
                  <div className="flex items-start justify-between gap-4 flex-wrap">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-baseline gap-3 flex-wrap mb-1">
                        <h2 className="font-serif text-lg text-foreground group-hover:text-primary transition-colors">
                          {c.name}
                        </h2>
                        {isSuspended && (
                          <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-warning/10 text-warning border border-warning/30">
                            Suspenso
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted">
                        {c.contact_name && <span>{c.contact_name} · </span>}
                        {c.contact_email && <span>{c.contact_email} · </span>}
                        cadastrado {timeAgo(c.created_at)}
                      </p>
                    </div>
                    <div className="flex items-center gap-6 text-right text-xs">
                      <div>
                        <p className="text-muted uppercase tracking-wider text-[10px]">Tokens ativos</p>
                        <p className="font-serif text-xl text-foreground tabular-nums">{activeTokens.length}</p>
                      </div>
                      <div>
                        <p className="text-muted uppercase tracking-wider text-[10px]">Uso/mês</p>
                        <p className="font-serif text-xl text-foreground tabular-nums">{totalUsage.toLocaleString()}</p>
                      </div>
                      <div>
                        <p className="text-muted uppercase tracking-wider text-[10px]">Último uso</p>
                        <p className="font-serif text-base text-muted">{timeAgo(lastUsed)}</p>
                      </div>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
