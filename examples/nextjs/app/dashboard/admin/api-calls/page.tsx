import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { estimateApiCallCost, formatUsd, formatBrl } from '@/lib/pricing';

export const dynamic = 'force-dynamic';

const STATUS_CLASSES: Record<string, string> = {
  passed: 'bg-success/10 text-success border border-success/30',
  rewritten: 'bg-primary/10 text-primary border border-primary/30',
  blocked_input: 'bg-warning/10 text-warning border border-warning/30',
  blocked_output: 'bg-warning/10 text-warning border border-warning/30',
};

const STATUS_LABELS: Record<string, string> = {
  passed: 'OK',
  rewritten: 'Reformulado',
  blocked_input: 'Bloqueado (entrada)',
  blocked_output: 'Bloqueado (saída)',
};

export default async function AdminApiCallsPage() {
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

  const { data: calls } = await supabase
    .from('api_calls')
    .select('id, token_id, question, answer, language, guard_status, guard_reason, matches_count, tokens_in, tokens_out, latency_ms, client_ip, error_code, created_at, api_tokens!api_calls_token_id_fkey(name, client_id, api_clients(name))')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false })
    .limit(100);

  // Stats agregadas (últimas 100)
  const total = calls?.length ?? 0;
  const passed = calls?.filter((c: any) => c.guard_status === 'passed').length ?? 0;
  const blocked = calls?.filter((c: any) => c.guard_status?.startsWith('blocked')).length ?? 0;
  const totalTokens = calls?.reduce((acc, c: any) => acc + (c.tokens_in ?? 0) + (c.tokens_out ?? 0), 0) ?? 0;
  const totalCost = (calls ?? []).reduce((acc, c: any) => acc + estimateApiCallCost(c), 0);
  const avgLatency =
    total > 0
      ? Math.round((calls!.reduce((acc, c: any) => acc + (c.latency_ms ?? 0), 0) / total))
      : 0;

  return (
    <main className="min-h-screen bg-background">
      <header className="border-b border-subtle">
        <div className="max-w-6xl mx-auto px-6 py-5 flex items-center justify-between">
          <Link href="/dashboard" className="text-sm text-muted hover:text-foreground">← Dashboard</Link>
          <p className="text-[11px] tracking-[0.4em] text-muted uppercase">· nativos ·</p>
          <span className="w-16" />
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-6 py-12">
        <div className="mb-10">
          <h1 className="font-serif text-4xl text-foreground mb-2">Chamadas API</h1>
          <p className="text-sm text-muted">
            Histórico de requisições em <code className="text-xs">POST /api/v1/ask</code>. Últimas 100.
          </p>
        </div>

        <section className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-10">
          <Stat label="Total" value={String(total)} />
          <Stat label="OK" value={String(passed)} tone="primary" />
          <Stat label="Bloqueadas" value={String(blocked)} tone="warning" />
          <Stat label="Custo (últimas 100)" value={formatUsd(totalCost)} sub={formatBrl(totalCost)} tone="primary" />
          <Stat label="Latência média" value={total > 0 ? `${(avgLatency / 1000).toFixed(1)}s` : '—'} sub={`${totalTokens.toLocaleString()} tokens`} />
        </section>

        {!calls || calls.length === 0 ? (
          <div className="bg-surface border border-subtle rounded-xl p-12 text-center">
            <p className="font-serif italic text-muted">Nenhuma chamada registrada ainda.</p>
            <Link href="/dashboard/admin/tokens" className="text-primary hover:underline text-sm mt-3 inline-block">
              Criar um token →
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {calls.map((c: any) => (
              <div key={c.id} className="bg-surface border border-subtle rounded-lg p-5">
                <div className="flex items-baseline justify-between mb-3 gap-3 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] uppercase tracking-wider ${STATUS_CLASSES[c.guard_status ?? 'passed'] ?? 'bg-white/5 text-muted'}`}>
                      {STATUS_LABELS[c.guard_status ?? 'passed'] ?? c.guard_status}
                    </span>
                    {c.language && (
                      <span className="text-[10px] uppercase tracking-wider text-muted">
                        {c.language === 'pt' ? 'Português' : 'English'}
                      </span>
                    )}
                    {c.api_tokens?.api_clients?.name && (
                      <Link
                        href={`/dashboard/admin/clients/${c.api_tokens.client_id}`}
                        className="text-[10px] uppercase tracking-wider text-primary hover:underline"
                      >
                        {c.api_tokens.api_clients.name}
                      </Link>
                    )}
                    {c.api_tokens?.name && (
                      <span className="text-[10px] uppercase tracking-wider text-muted">
                        · via {c.api_tokens.name}
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-muted">
                    {new Date(c.created_at).toLocaleString('pt-BR')}
                  </span>
                </div>
                <div className="mb-2">
                  <p className="text-[10px] uppercase tracking-wider text-muted mb-1">Pergunta</p>
                  <p className="text-sm text-foreground">{c.question}</p>
                </div>
                {c.answer && (
                  <div className="mb-2">
                    <p className="text-[10px] uppercase tracking-wider text-muted mb-1">Resposta</p>
                    <p className="text-sm text-foreground bg-background border border-subtle rounded-md px-3 py-2 line-clamp-4">
                      {c.answer.slice(0, 500)}{c.answer.length > 500 ? '…' : ''}
                    </p>
                  </div>
                )}
                <div className="flex items-center gap-4 text-xs text-muted mt-3 flex-wrap">
                  {c.matches_count !== null && <span>{c.matches_count} trechos</span>}
                  {c.tokens_in && <span>{c.tokens_in}+{c.tokens_out} tok</span>}
                  {(c.tokens_in || c.tokens_out) && (
                    <span className="text-foreground/70">
                      {formatUsd(estimateApiCallCost(c))} · {formatBrl(estimateApiCallCost(c))}
                    </span>
                  )}
                  {c.latency_ms && <span>{(c.latency_ms / 1000).toFixed(1)}s</span>}
                  {c.client_ip && <span className="font-mono">{c.client_ip}</span>}
                  {c.guard_reason && <span className="italic text-warning">{c.guard_reason}</span>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'primary' | 'warning' }) {
  const c = tone === 'primary' ? 'text-primary' : tone === 'warning' ? 'text-warning' : 'text-foreground';
  return (
    <div className="bg-surface border border-subtle rounded-xl px-5 py-4">
      <p className="text-[10px] uppercase tracking-[0.15em] text-muted mb-1.5">{label}</p>
      <p className={`font-serif text-2xl tabular-nums leading-none ${c}`}>{value}</p>
      {sub && <p className="text-xs text-muted mt-1.5">{sub}</p>}
    </div>
  );
}
