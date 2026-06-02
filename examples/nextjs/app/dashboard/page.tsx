// =============================================================================
// Painel Nativos — landing pós-login pro admin (você, Josi, Samir).
// =============================================================================
// Foca em B2B: clientes, tokens, custos, chamadas. Sem chat de tutor,
// sem aulas, sem streak — essas features moram em /dashboard/lessons e
// /dashboard/tutor (existem mas não aparecem aqui).
// =============================================================================

import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { estimateApiCallCost, formatUsd, formatBrl } from '@/lib/pricing';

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

export default async function DashboardPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/auth/login');

  const appMeta = (user.app_metadata ?? {}) as {
    memberships?: { company_id: string; role: string }[];
    active_company_id?: string;
  };
  let companyId: string | undefined =
    appMeta.active_company_id ?? appMeta.memberships?.[0]?.company_id;
  let myRole: string =
    appMeta.memberships?.find((m) => m.company_id === companyId)?.role ?? 'viewer';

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

  if (!companyId) {
    return (
      <main className="min-h-screen flex items-center justify-center px-6">
        <div className="text-center max-w-md">
          <p className="font-serif text-2xl text-foreground mb-2">Sem grupo associado</p>
          <p className="text-sm text-muted">
            Sua conta não tem grupo de trabalho vinculado. Fale com o administrador.
          </p>
        </div>
      </main>
    );
  }

  const isAdmin = myRole === 'owner' || myRole === 'admin';
  const startOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();

  const [
    { data: clients },
    { data: tokens },
    { data: monthCalls },
  ] = await Promise.all([
    supabase
      .from('api_clients')
      .select('id, name, status, contact_name, created_at, api_tokens(id, revoked_at, last_used_at, monthly_usage)')
      .eq('company_id', companyId)
      .order('status')
      .order('name'),
    supabase
      .from('api_tokens')
      .select('id, name, revoked_at, last_used_at, monthly_usage, client_id')
      .eq('company_id', companyId),
    supabase
      .from('api_calls')
      .select('id, tokens_in, tokens_out, created_at, api_tokens!api_calls_token_id_fkey(client_id)')
      .eq('company_id', companyId)
      .gte('created_at', startOfMonth),
  ]);

  // Agregados
  const activeClients = (clients ?? []).filter((c: any) => c.status !== 'suspended');
  const activeTokens = (tokens ?? []).filter((t: any) => !t.revoked_at);
  const monthCallsCount = monthCalls?.length ?? 0;
  const monthCost = (monthCalls ?? []).reduce(
    (acc: number, c: any) => acc + estimateApiCallCost(c),
    0,
  );

  // Custo + chamadas por cliente
  const costByClient: Record<string, number> = {};
  const callsByClient: Record<string, number> = {};
  for (const c of monthCalls ?? []) {
    const cid = (c as any).api_tokens?.client_id;
    if (!cid) continue;
    costByClient[cid] = (costByClient[cid] ?? 0) + estimateApiCallCost(c as any);
    callsByClient[cid] = (callsByClient[cid] ?? 0) + 1;
  }

  // Última chamada global (pra header)
  const lastCall = (monthCalls ?? [])
    .map((c: any) => c.created_at)
    .sort()
    .reverse()[0] ?? null;

  const firstName = (user.email ?? '').split('@')[0];

  return (
    <main className="min-h-screen bg-background">
      <header className="border-b border-subtle">
        <div className="max-w-6xl mx-auto px-6 py-5 flex items-center justify-between">
          <p className="text-[11px] tracking-[0.4em] text-muted uppercase">· nativos ·</p>
          <div className="flex items-center gap-4">
            <span className="text-xs text-muted hidden sm:inline">{user.email}</span>
            <Link href="/auth/logout" className="text-xs text-muted hover:text-foreground">
              Sair
            </Link>
          </div>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-6 py-12 space-y-12">
        {/* Saudação */}
        <div>
          <h1 className="font-serif text-4xl text-foreground mb-2">
            Olá, {firstName}.
          </h1>
          <p className="text-sm text-muted">
            Painel administrativo do endpoint <code className="text-xs text-foreground/70">nativos.jonicarmo.tech/api/v1/ask</code>.
          </p>
        </div>

        {/* Stats principais */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Stat
            label="Clientes ativos"
            value={String(activeClients.length)}
            sub={`${(clients?.length ?? 0) - activeClients.length} suspensos`}
            tone="primary"
          />
          <Stat
            label="Tokens ativos"
            value={String(activeTokens.length)}
            sub={`${(tokens?.length ?? 0) - activeTokens.length} revogados`}
          />
          <Stat
            label="Chamadas no mês"
            value={monthCallsCount.toLocaleString()}
            sub={`última ${timeAgo(lastCall)}`}
          />
          <Stat
            label="Custo no mês"
            value={formatUsd(monthCost)}
            sub={formatBrl(monthCost)}
            tone="primary"
          />
        </section>

        {/* Clientes */}
        <section>
          <div className="flex items-baseline justify-between mb-4 flex-wrap gap-3">
            <h2 className="font-serif text-2xl text-foreground">Clientes</h2>
            {isAdmin && (
              <Link
                href="/dashboard/admin/clients/new"
                className="px-4 py-2 bg-primary text-background font-semibold rounded-md hover:bg-primary-hover transition-colors text-sm"
              >
                + Novo cliente
              </Link>
            )}
          </div>

          {!clients || clients.length === 0 ? (
            <div className="bg-surface border border-subtle rounded-xl p-12 text-center">
              <p className="font-serif italic text-muted mb-3">Nenhum cliente cadastrado.</p>
              {isAdmin && (
                <Link href="/dashboard/admin/clients/new" className="text-primary hover:underline text-sm">
                  Cadastrar o primeiro →
                </Link>
              )}
            </div>
          ) : (
            <div className="grid gap-3">
              {clients.map((c: any) => {
                const cActiveTokens = (c.api_tokens ?? []).filter((t: any) => !t.revoked_at);
                const cCost = costByClient[c.id] ?? 0;
                const cCalls = callsByClient[c.id] ?? 0;
                const cLastUsed = (c.api_tokens ?? [])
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
                          <h3 className="font-serif text-lg text-foreground group-hover:text-primary transition-colors">
                            {c.name}
                          </h3>
                          {isSuspended && (
                            <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-warning/10 text-warning border border-warning/30">
                              Suspenso
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-muted">
                          {c.contact_name && <span>{c.contact_name} · </span>}
                          última chamada {timeAgo(cLastUsed)}
                        </p>
                      </div>
                      <div className="flex items-center gap-6 text-right text-xs">
                        <div>
                          <p className="text-muted uppercase tracking-wider text-[10px]">Tokens</p>
                          <p className="font-serif text-xl text-foreground tabular-nums">
                            {cActiveTokens.length}
                          </p>
                        </div>
                        <div>
                          <p className="text-muted uppercase tracking-wider text-[10px]">Chamadas mês</p>
                          <p className="font-serif text-xl text-foreground tabular-nums">{cCalls}</p>
                        </div>
                        <div>
                          <p className="text-muted uppercase tracking-wider text-[10px]">Custo mês</p>
                          <p className="font-serif text-xl text-foreground tabular-nums">
                            {formatUsd(cCost)}
                          </p>
                          <p className="text-[10px] text-muted">{formatBrl(cCost)}</p>
                        </div>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        {/* Atalhos */}
        {isAdmin && (
          <section>
            <h2 className="font-serif text-2xl text-foreground mb-4">Mais</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <ShortcutLink href="/dashboard/admin/api-calls" label="Chamadas" desc="Histórico /api/v1/ask" />
              <ShortcutLink href="/dashboard/admin/metrics" label="Métricas" desc="Custos, latência, top" />
              <ShortcutLink href="/dashboard/admin/incidents" label="Incidentes" desc="Tentativas dos guards" />
              <ShortcutLink href="/dashboard/admin/tokens" label="Tokens" desc="Lista de todos os tokens" />
            </div>
          </section>
        )}
      </div>
    </main>
  );
}

function Stat({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: 'primary';
}) {
  const c = tone === 'primary' ? 'text-primary' : 'text-foreground';
  return (
    <div className="bg-surface border border-subtle rounded-xl px-5 py-4">
      <p className="text-[10px] uppercase tracking-[0.15em] text-muted mb-1.5">{label}</p>
      <p className={`font-serif text-2xl ${c} tabular-nums leading-none`}>{value}</p>
      {sub && <p className="text-xs text-muted mt-1.5">{sub}</p>}
    </div>
  );
}

function ShortcutLink({ href, label, desc }: { href: string; label: string; desc: string }) {
  return (
    <Link
      href={href}
      className="block bg-surface border border-subtle rounded-xl px-5 py-4 hover:border-primary/40 hover:bg-surface-elevated transition-all"
    >
      <p className="font-serif text-base text-foreground mb-1">{label}</p>
      <p className="text-xs text-muted">{desc}</p>
    </Link>
  );
}
