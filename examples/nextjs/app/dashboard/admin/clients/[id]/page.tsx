import { redirect, notFound } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { TokenCreateForm } from '@/components/token-create-form';
import { TokenActions } from '@/components/token-actions';
import { ClientActions } from '@/components/client-actions';
import { ClientForm } from '@/components/client-form';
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

export default async function ClientDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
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

  const startOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();

  const [{ data: client }, { data: tokens }, { data: calls }, { data: monthCalls }] = await Promise.all([
    supabase
      .from('api_clients')
      .select('id, company_id, name, contact_name, contact_email, cpf_cnpj, notes, status, suspended_at, suspended_reason, created_at, updated_at')
      .eq('id', id)
      .single(),
    supabase
      .from('api_tokens')
      .select('id, name, token_prefix, rate_limit_rpm, monthly_quota, monthly_usage, last_used_at, revoked_at, created_at')
      .eq('client_id', id)
      .order('created_at', { ascending: false }),
    supabase
      .from('api_calls')
      .select('id, question, answer, language, guard_status, latency_ms, tokens_in, tokens_out, created_at, api_tokens!api_calls_token_id_fkey(name, client_id)')
      .order('created_at', { ascending: false })
      .limit(20),
    supabase
      .from('api_calls')
      .select('tokens_in, tokens_out, api_tokens!api_calls_token_id_fkey(client_id)')
      .gte('created_at', startOfMonth),
  ]);

  if (!client) notFound();

  // Filtra chamadas que vieram de tokens deste cliente
  const clientCalls = (calls ?? []).filter((c: any) => c.api_tokens?.client_id === id);
  const clientMonthCalls = (monthCalls ?? []).filter((c: any) => c.api_tokens?.client_id === id);

  const activeTokens = (tokens ?? []).filter((t: any) => !t.revoked_at);
  const totalUsage = (tokens ?? []).reduce((acc: number, t: any) => acc + (t.monthly_usage ?? 0), 0);
  const isSuspended = client.status === 'suspended';

  // Custo agregado do mês corrente (somente tutor; guards são logados em llm_calls).
  const monthCost = clientMonthCalls.reduce((acc: number, c: any) => acc + estimateApiCallCost(c), 0);
  const monthCallsCount = clientMonthCalls.length;
  const avgCost = monthCallsCount > 0 ? monthCost / monthCallsCount : 0;

  return (
    <main className="min-h-screen bg-background">
      <header className="border-b border-subtle">
        <div className="max-w-5xl mx-auto px-6 py-5 flex items-center justify-between">
          <Link href="/dashboard/admin/clients" className="text-sm text-muted hover:text-foreground">← Clientes</Link>
          <p className="text-[11px] tracking-[0.4em] text-muted uppercase">· nativos ·</p>
          <span className="w-16" />
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-6 py-12 space-y-12">
        {/* Header */}
        <div>
          <div className="flex items-baseline gap-3 flex-wrap mb-2">
            <h1 className="font-serif text-4xl text-foreground">{client.name}</h1>
            {isSuspended && (
              <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-warning/10 text-warning border border-warning/30">
                Suspenso
              </span>
            )}
          </div>
          <p className="text-sm text-muted mb-4">
            Cadastrado {timeAgo(client.created_at)}
            {client.suspended_reason && ` · suspensão: ${client.suspended_reason}`}
          </p>
          <ClientActions clientId={client.id} isSuspended={isSuspended} />
        </div>

        {/* Stats */}
        <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
          <Stat label="Tokens ativos" value={String(activeTokens.length)} sub={`${(tokens?.length ?? 0) - activeTokens.length} revogado(s)`} tone="primary" />
          <Stat label="Chamadas no mês" value={monthCallsCount.toLocaleString()} sub={`${totalUsage.toLocaleString()} cont. tokens`} />
          <Stat label="Custo no mês" value={formatUsd(monthCost)} sub={formatBrl(monthCost)} tone="primary" />
          <Stat label="Custo médio/chamada" value={formatUsd(avgCost)} sub={monthCallsCount > 0 ? formatBrl(avgCost) : '—'} />
          <Stat label="Última chamada" value={timeAgo(activeTokens[0]?.last_used_at ?? null)} />
        </section>

        {/* Dados */}
        <section>
          <h2 className="font-serif text-xl text-foreground mb-4">Dados do cliente</h2>
          <div className="bg-surface border border-subtle rounded-xl p-6">
            <ClientForm
              companyId={client.company_id}
              initial={{
                id: client.id,
                name: client.name,
                contact_name: client.contact_name,
                contact_email: client.contact_email,
                cpf_cnpj: client.cpf_cnpj,
                notes: client.notes,
              }}
            />
          </div>
        </section>

        {/* Tokens */}
        <section>
          <div className="flex items-baseline justify-between mb-4">
            <h2 className="font-serif text-xl text-foreground">Tokens</h2>
            <span className="text-xs text-muted">{tokens?.length ?? 0} no total · {activeTokens.length} ativo(s)</span>
          </div>

          {!isSuspended && (
            <div className="mb-6">
              <TokenCreateForm companyId={client.company_id} clientId={client.id} clientName={client.name} />
            </div>
          )}

          {!tokens || tokens.length === 0 ? (
            <p className="text-sm text-muted italic">Nenhum token gerado pra esse cliente.</p>
          ) : (
            <div className="bg-surface border border-subtle rounded-xl overflow-hidden">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-subtle">
                    <th className="text-left px-5 py-3 text-[11px] uppercase tracking-wider text-muted font-medium">Nome</th>
                    <th className="text-left px-5 py-3 text-[11px] uppercase tracking-wider text-muted font-medium">Prefixo</th>
                    <th className="text-right px-5 py-3 text-[11px] uppercase tracking-wider text-muted font-medium">Uso</th>
                    <th className="text-left px-5 py-3 text-[11px] uppercase tracking-wider text-muted font-medium">Último</th>
                    <th className="text-right px-5 py-3"></th>
                  </tr>
                </thead>
                <tbody>
                  {tokens.map((t: any) => (
                    <tr key={t.id} className={`border-b border-subtle last:border-0 ${t.revoked_at ? 'opacity-50' : ''}`}>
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

        {/* Últimas chamadas */}
        <section>
          <div className="flex items-baseline justify-between mb-4">
            <h2 className="font-serif text-xl text-foreground">Últimas chamadas</h2>
            <Link href="/dashboard/admin/api-calls" className="text-xs text-primary hover:underline">Ver todas →</Link>
          </div>

          {clientCalls.length === 0 ? (
            <p className="text-sm text-muted italic">Esse cliente ainda não fez nenhuma chamada.</p>
          ) : (
            <div className="space-y-2">
              {clientCalls.slice(0, 10).map((c: any) => (
                <div key={c.id} className="bg-surface border border-subtle rounded-lg p-4">
                  <div className="flex items-baseline justify-between gap-3 flex-wrap mb-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[10px] uppercase tracking-wider text-muted">
                        {c.api_tokens?.name ?? 'token'}
                      </span>
                      {c.language && (
                        <span className="text-[10px] uppercase tracking-wider text-muted">
                          {c.language === 'pt' ? 'PT' : 'EN'}
                        </span>
                      )}
                      <span className={`text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full ${
                        c.guard_status?.startsWith('blocked')
                          ? 'bg-warning/10 text-warning border border-warning/30'
                          : 'bg-success/10 text-success border border-success/30'
                      }`}>
                        {c.guard_status === 'passed' ? 'OK' : c.guard_status}
                      </span>
                    </div>
                    <span className="text-xs text-muted">{timeAgo(c.created_at)}</span>
                  </div>
                  <p className="text-sm text-foreground mb-1">{c.question}</p>
                  {c.answer && (
                    <p className="text-xs text-muted line-clamp-2">{c.answer.slice(0, 300)}…</p>
                  )}
                  <p className="text-[10px] text-muted mt-2">
                    {c.tokens_in ? `${c.tokens_in}+${c.tokens_out} tok · ` : ''}
                    {c.latency_ms ? `${(c.latency_ms / 1000).toFixed(1)}s · ` : ''}
                    <span className="text-foreground/70">{formatUsd(estimateApiCallCost(c))}</span>
                    {' · '}<span className="text-muted">{formatBrl(estimateApiCallCost(c))}</span>
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'primary' }) {
  const c = tone === 'primary' ? 'text-primary' : 'text-foreground';
  return (
    <div className="bg-surface border border-subtle rounded-xl px-5 py-4">
      <p className="text-[10px] uppercase tracking-[0.15em] text-muted mb-1.5">{label}</p>
      <p className={`font-serif text-2xl ${c} tabular-nums leading-none`}>{value}</p>
      {sub && <p className="text-xs text-muted mt-1.5">{sub}</p>}
    </div>
  );
}
