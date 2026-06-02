import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { TokenCreateForm } from '@/components/token-create-form';
import { TokenActions } from '@/components/token-actions';

export const dynamic = 'force-dynamic';

function timeAgo(iso: string | null): string {
  if (!iso) return '—';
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

export default async function AdminTokensPage() {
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
      .from('memberships')
      .select('company_id, role')
      .eq('user_id', user.id)
      .limit(1)
      .maybeSingle();
    companyId = m?.company_id;
    myRole = m?.role ?? 'viewer';
  }
  if (!companyId) redirect('/dashboard');
  if (!(myRole === 'owner' || myRole === 'admin')) redirect('/dashboard');

  const [{ data: tokens }, { data: clients }] = await Promise.all([
    supabase
      .from('api_tokens')
      .select('id, name, token_prefix, rate_limit_rpm, monthly_quota, monthly_usage, last_used_at, revoked_at, revoked_reason, created_at, client_id, api_clients(name, status)')
      .eq('company_id', companyId)
      .order('created_at', { ascending: false }),
    supabase
      .from('api_clients')
      .select('id, name')
      .eq('company_id', companyId)
      .eq('status', 'active')
      .order('name'),
  ]);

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
        <div className="mb-10">
          <h1 className="font-serif text-4xl text-foreground mb-2">API tokens</h1>
          <p className="text-sm text-muted">
            Tokens Bearer pra integrações externas chamarem <code className="text-xs">POST /api/v1/ask</code>.
            Cada token tem limite por minuto + cota mensal. Lock anti-share de 60s por fingerprint.
          </p>
        </div>

        <section className="mb-12">
          <div className="flex items-baseline justify-between mb-4">
            <h2 className="font-serif text-xl text-foreground">Novo token</h2>
            <Link href="/dashboard/admin/clients" className="text-xs text-primary hover:underline">
              Gerenciar clientes →
            </Link>
          </div>
          {!clients || clients.length === 0 ? (
            <div className="bg-warning/10 border border-warning/30 rounded-xl p-6 text-sm">
              <p className="text-warning font-medium mb-2">Cadastre um cliente primeiro</p>
              <p className="text-muted leading-relaxed">
                Cada token precisa estar vinculado a um cliente B2B. Vai em{' '}
                <Link href="/dashboard/admin/clients/new" className="text-primary underline">
                  Clientes → Novo cliente
                </Link>{' '}
                pra cadastrar.
              </p>
            </div>
          ) : (
            <TokenCreateForm companyId={companyId} clients={clients} />
          )}
        </section>

        <section>
          <div className="flex items-baseline justify-between mb-5">
            <h2 className="font-serif text-xl text-foreground">Tokens existentes</h2>
            <span className="text-xs text-muted">{tokens?.length ?? 0} no total</span>
          </div>

          {!tokens || tokens.length === 0 ? (
            <div className="bg-surface border border-subtle rounded-xl p-10 text-center">
              <p className="font-serif italic text-muted">Nenhum token criado ainda.</p>
            </div>
          ) : (
            <div className="bg-surface border border-subtle rounded-xl overflow-hidden">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-subtle">
                    <th className="text-left px-5 py-3 text-[11px] uppercase tracking-wider text-muted font-medium">Cliente</th>
                    <th className="text-left px-5 py-3 text-[11px] uppercase tracking-wider text-muted font-medium">Token</th>
                    <th className="text-left px-5 py-3 text-[11px] uppercase tracking-wider text-muted font-medium">Prefixo</th>
                    <th className="text-right px-5 py-3 text-[11px] uppercase tracking-wider text-muted font-medium">Uso/Cota</th>
                    <th className="text-left px-5 py-3 text-[11px] uppercase tracking-wider text-muted font-medium">Último uso</th>
                    <th className="text-right px-5 py-3 text-[11px] uppercase tracking-wider text-muted font-medium"></th>
                  </tr>
                </thead>
                <tbody>
                  {tokens.map((t: any) => (
                    <tr key={t.id} className={`border-b border-subtle last:border-0 ${t.revoked_at ? 'opacity-50' : ''}`}>
                      <td className="px-5 py-3 text-sm text-foreground">
                        {t.client_id ? (
                          <Link href={`/dashboard/admin/clients/${t.client_id}`} className="text-primary hover:underline">
                            {t.api_clients?.name ?? '—'}
                          </Link>
                        ) : (
                          <span className="text-muted italic">sem cliente</span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-sm text-foreground">{t.name}</td>
                      <td className="px-5 py-3 text-xs text-muted font-mono">{t.token_prefix}</td>
                      <td className="px-5 py-3 text-sm text-right tabular-nums">
                        {t.monthly_usage}{t.monthly_quota ? <span className="text-muted">/{t.monthly_quota}</span> : ''}
                      </td>
                      <td className="px-5 py-3 text-xs text-muted">{timeAgo(t.last_used_at)}</td>
                      <td className="px-5 py-3 text-right">
                        <TokenActions tokenId={t.id} isRevoked={!!t.revoked_at} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
