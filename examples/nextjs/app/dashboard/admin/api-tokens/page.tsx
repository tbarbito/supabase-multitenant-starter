import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { ApiTokenForm } from '@/components/api-token-form';
import { ApiTokenRevoke } from '@/components/api-token-revoke';

export const dynamic = 'force-dynamic';

function timeAgo(iso: string | null): string {
  if (!iso) return 'nunca';
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60_000);
  if (min < 1) return 'agora';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d`;
  return new Date(iso).toLocaleDateString('pt-BR');
}

export default async function ApiTokensPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/auth/login');

  const appMeta = (user.app_metadata ?? {}) as {
    memberships?: { company_id: string; role: string }[];
    active_company_id?: string;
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
  if (!companyId) redirect('/dashboard');
  if (!(myRole === 'owner' || myRole === 'admin')) redirect('/dashboard');

  const { data: tokens } = await supabase
    .from('api_tokens')
    .select('id, name, prefix, scopes, rate_limit_per_minute, status, last_used_at, created_at, revoked_at')
    .order('created_at', { ascending: false });

  return (
    <main className="min-h-screen bg-background">
      <header className="border-b border-subtle">
        <div className="max-w-4xl mx-auto px-6 py-5 flex items-center justify-between">
          <Link href="/dashboard" className="text-sm text-muted hover:text-foreground transition-colors">
            ← Dashboard
          </Link>
          <p className="text-[11px] tracking-[0.4em] text-muted uppercase">· nativos ·</p>
          <span className="w-16" />
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-6 py-12">
        <div className="mb-10">
          <h1 className="font-serif text-4xl text-foreground mb-2">API tokens</h1>
          <p className="text-sm text-muted leading-relaxed">
            Tokens pra outras IAs/sistemas consumirem o tutor via{' '}
            <code className="text-primary">POST /api/v1/ask</code>. Cada token tem rate limit próprio e
            passa pelos mesmos guards do chat web.{' '}
            <Link href="/docs/api-v1" className="text-primary hover:underline">Ver documentação →</Link>
          </p>
        </div>

        <section className="mb-12">
          <h2 className="font-serif text-xl text-foreground mb-5">Criar novo token</h2>
          <ApiTokenForm />
        </section>

        <section>
          <div className="flex items-baseline justify-between mb-5">
            <h2 className="font-serif text-xl text-foreground">Tokens existentes</h2>
            <span className="text-xs text-muted">
              {tokens?.filter((t) => t.status === 'active').length ?? 0} ativos
            </span>
          </div>

          {!tokens || tokens.length === 0 ? (
            <div className="bg-surface border border-subtle rounded-xl p-12 text-center">
              <p className="font-serif italic text-muted">Nenhum token criado ainda.</p>
            </div>
          ) : (
            <div className="bg-surface border border-subtle rounded-xl overflow-hidden">
              {tokens.map((t: any, i: number) => {
                const isActive = t.status === 'active';
                return (
                  <div
                    key={t.id}
                    className={`flex items-center gap-4 px-5 py-4 ${i > 0 ? 'border-t border-subtle' : ''} ${isActive ? '' : 'opacity-50'}`}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-baseline gap-3 flex-wrap">
                        <span className="font-medium text-foreground">{t.name}</span>
                        <code className="text-[11px] text-muted bg-background border border-subtle px-2 py-0.5 rounded font-mono">
                          {t.prefix}…
                        </code>
                        {!isActive && (
                          <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-danger/10 text-danger border border-danger/30">
                            Revogado
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted mt-1">
                        {t.rate_limit_per_minute} req/min · scopes: {t.scopes.join(', ')} · criado{' '}
                        {timeAgo(t.created_at)} · último uso {timeAgo(t.last_used_at)}
                      </p>
                    </div>
                    {isActive && <ApiTokenRevoke id={t.id} />}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
