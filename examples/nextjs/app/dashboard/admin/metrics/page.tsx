import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { estimateApiCallCost, formatUsd, formatBrl } from '@/lib/pricing';

export const dynamic = 'force-dynamic';

const PURPOSE_LABELS: Record<string, string> = {
  embedding: 'Embeddings',
  tutor: 'Tutor (Sonnet)',
  input_guard: 'Input Guard',
  output_guard_rewrite: 'Output Guard (rewrite)',
  output_guard_judge: 'Output Guard (judge)',
  sanitize: 'Sanitize',
};

export default async function MetricsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/auth/login');

  const appMeta = (user.app_metadata ?? {}) as {
    memberships?: { company_id: string; role: string }[];
    active_company_id?: string;
  };
  let companyId: string | undefined = appMeta.active_company_id ?? appMeta.memberships?.[0]?.company_id;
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

  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
  const startOf7d = new Date(now.getTime() - 7 * 24 * 3600 * 1000).toISOString();
  const startOf30d = new Date(now.getTime() - 30 * 24 * 3600 * 1000).toISOString();

  const [{ data: today }, { data: last7 }, { data: last30 }, { data: byPurpose }, { data: topClientsCalls }] = await Promise.all([
    supabase.from('llm_calls').select('cost_usd, tokens_in, tokens_out, latency_ms').eq('company_id', companyId).gte('created_at', startOfDay),
    supabase.from('llm_calls').select('cost_usd, success').eq('company_id', companyId).gte('created_at', startOf7d),
    supabase.from('llm_calls').select('cost_usd').eq('company_id', companyId).gte('created_at', startOf30d),
    supabase.from('llm_calls').select('purpose, cost_usd, tokens_in, tokens_out').eq('company_id', companyId).gte('created_at', startOf7d),
    // Top clientes — só endpoint público (api_calls), 7d
    supabase
      .from('api_calls')
      .select('tokens_in, tokens_out, api_tokens!api_calls_token_id_fkey(client_id, api_clients(name))')
      .eq('company_id', companyId)
      .gte('created_at', startOf7d),
  ]);

  const sum = (rows: any[] | null, key: string) =>
    (rows ?? []).reduce((acc, r) => acc + Number(r[key] ?? 0), 0);

  const todayCost = sum(today, 'cost_usd');
  const todayTokensIn = sum(today, 'tokens_in');
  const todayTokensOut = sum(today, 'tokens_out');
  const todayCalls = (today ?? []).length;
  const todayAvgLatency = todayCalls > 0 ? sum(today, 'latency_ms') / todayCalls : 0;

  const cost7d = sum(last7, 'cost_usd');
  const failures7d = (last7 ?? []).filter((r: any) => r.success === false).length;
  const calls7d = (last7 ?? []).length;
  const cost30d = sum(last30, 'cost_usd');

  // Agrupa por purpose
  const purposeAgg: Record<string, { calls: number; cost: number; tokensIn: number; tokensOut: number }> = {};
  for (const r of byPurpose ?? []) {
    const p = (r as any).purpose;
    if (!purposeAgg[p]) purposeAgg[p] = { calls: 0, cost: 0, tokensIn: 0, tokensOut: 0 };
    purposeAgg[p].calls++;
    purposeAgg[p].cost += Number((r as any).cost_usd ?? 0);
    purposeAgg[p].tokensIn += Number((r as any).tokens_in ?? 0);
    purposeAgg[p].tokensOut += Number((r as any).tokens_out ?? 0);
  }

  // Top clientes por custo (7d). Usa api_calls + estimateApiCallCost (assume Sonnet).
  // Não inclui custo dos guards (Haiku) — esses ficam só em llm_calls sem vínculo de cliente.
  const clientAgg: Record<string, { name: string; calls: number; cost: number; tokensIn: number; tokensOut: number }> = {};
  for (const r of topClientsCalls ?? []) {
    const cid = (r as any).api_tokens?.client_id;
    const name = (r as any).api_tokens?.api_clients?.name ?? '—';
    if (!cid) continue;
    if (!clientAgg[cid]) clientAgg[cid] = { name, calls: 0, cost: 0, tokensIn: 0, tokensOut: 0 };
    clientAgg[cid].calls++;
    clientAgg[cid].cost += estimateApiCallCost(r as any);
    clientAgg[cid].tokensIn += Number((r as any).tokens_in ?? 0);
    clientAgg[cid].tokensOut += Number((r as any).tokens_out ?? 0);
  }
  const topClients = Object.entries(clientAgg)
    .sort((a, b) => b[1].cost - a[1].cost)
    .slice(0, 10);

  return (
    <main className="min-h-screen bg-background">
      <header className="border-b border-subtle">
        <div className="max-w-5xl mx-auto px-6 py-5 flex items-center justify-between">
          <Link href="/dashboard" className="text-sm text-muted hover:text-foreground transition-colors">
            ← Dashboard
          </Link>
          <p className="text-[11px] tracking-[0.4em] text-muted uppercase">· nativos ·</p>
          <span className="w-16" />
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-6 py-12">
        <div className="mb-10">
          <h1 className="font-serif text-4xl text-foreground mb-2">Métricas</h1>
          <p className="text-sm text-muted">Consumo de LLMs, custos e latência.</p>
        </div>

        <section className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-12">
          <MetricCard label="Custo hoje" value={formatUsd(todayCost)} sub={`${formatBrl(todayCost)} · ${todayCalls} chamadas`} />
          <MetricCard label="Custo 7d" value={formatUsd(cost7d)} sub={`${formatBrl(cost7d)} · ${calls7d} chamadas · ${failures7d} falhas`} />
          <MetricCard label="Custo 30d" value={formatUsd(cost30d)} sub={`${formatBrl(cost30d)} · período total`} />
          <MetricCard label="Latência média hoje" value={todayAvgLatency > 0 ? `${(todayAvgLatency / 1000).toFixed(1)}s` : '—'} sub={`${todayTokensIn + todayTokensOut} tokens hoje`} />
        </section>

        <section>
          <h2 className="font-serif text-xl text-foreground mb-5">Por finalidade (últimos 7 dias)</h2>
          <div className="bg-surface border border-subtle rounded-xl overflow-hidden">
            <table className="w-full">
              <thead>
                <tr className="border-b border-subtle">
                  <th className="text-left px-5 py-3 text-[11px] uppercase tracking-wider text-muted font-medium">Finalidade</th>
                  <th className="text-right px-5 py-3 text-[11px] uppercase tracking-wider text-muted font-medium">Chamadas</th>
                  <th className="text-right px-5 py-3 text-[11px] uppercase tracking-wider text-muted font-medium">Tokens in</th>
                  <th className="text-right px-5 py-3 text-[11px] uppercase tracking-wider text-muted font-medium">Tokens out</th>
                  <th className="text-right px-5 py-3 text-[11px] uppercase tracking-wider text-muted font-medium">Custo</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(purposeAgg).length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center text-muted italic py-8 text-sm">
                      Nenhuma chamada registrada ainda.
                    </td>
                  </tr>
                ) : (
                  Object.entries(purposeAgg)
                    .sort((a, b) => b[1].cost - a[1].cost)
                    .map(([purpose, agg]) => (
                      <tr key={purpose} className="border-b border-subtle last:border-0">
                        <td className="px-5 py-3 text-sm text-foreground">{PURPOSE_LABELS[purpose] ?? purpose}</td>
                        <td className="px-5 py-3 text-sm text-foreground text-right tabular-nums">{agg.calls}</td>
                        <td className="px-5 py-3 text-sm text-muted text-right tabular-nums">{agg.tokensIn.toLocaleString()}</td>
                        <td className="px-5 py-3 text-sm text-muted text-right tabular-nums">{agg.tokensOut.toLocaleString()}</td>
                        <td className="px-5 py-3 text-sm text-foreground text-right tabular-nums">
                          {formatUsd(agg.cost)}
                          <span className="block text-[10px] text-muted">{formatBrl(agg.cost)}</span>
                        </td>
                      </tr>
                    ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="mt-12">
          <h2 className="font-serif text-xl text-foreground mb-5">Top clientes por custo (últimos 7 dias)</h2>
          <div className="bg-surface border border-subtle rounded-xl overflow-hidden">
            <table className="w-full">
              <thead>
                <tr className="border-b border-subtle">
                  <th className="text-left px-5 py-3 text-[11px] uppercase tracking-wider text-muted font-medium">Cliente</th>
                  <th className="text-right px-5 py-3 text-[11px] uppercase tracking-wider text-muted font-medium">Chamadas</th>
                  <th className="text-right px-5 py-3 text-[11px] uppercase tracking-wider text-muted font-medium">Tokens in</th>
                  <th className="text-right px-5 py-3 text-[11px] uppercase tracking-wider text-muted font-medium">Tokens out</th>
                  <th className="text-right px-5 py-3 text-[11px] uppercase tracking-wider text-muted font-medium">Custo</th>
                </tr>
              </thead>
              <tbody>
                {topClients.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center text-muted italic py-8 text-sm">
                      Nenhuma chamada de cliente nos últimos 7 dias.
                    </td>
                  </tr>
                ) : (
                  topClients.map(([cid, agg]) => (
                    <tr key={cid} className="border-b border-subtle last:border-0">
                      <td className="px-5 py-3 text-sm text-foreground">
                        <Link href={`/dashboard/admin/clients/${cid}`} className="hover:text-primary">
                          {agg.name}
                        </Link>
                      </td>
                      <td className="px-5 py-3 text-sm text-foreground text-right tabular-nums">{agg.calls}</td>
                      <td className="px-5 py-3 text-sm text-muted text-right tabular-nums">{agg.tokensIn.toLocaleString()}</td>
                      <td className="px-5 py-3 text-sm text-muted text-right tabular-nums">{agg.tokensOut.toLocaleString()}</td>
                      <td className="px-5 py-3 text-sm text-foreground text-right tabular-nums">
                        {formatUsd(agg.cost)}
                        <span className="block text-[10px] text-muted">{formatBrl(agg.cost)}</span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <p className="text-xs text-muted mt-6">
          Custos estimados com tabela de preços local. Por cliente, considera só o tutor (Sonnet); os guards (Haiku) entram no agregado por finalidade.
          BRL via taxa fixa {(Number(process.env.USD_TO_BRL ?? '5.5') || 5.5).toFixed(2)} (env <code>USD_TO_BRL</code>).
        </p>
      </div>
    </main>
  );
}

function MetricCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="bg-surface border border-subtle rounded-xl px-5 py-4">
      <p className="text-[11px] uppercase tracking-wider text-muted mb-2">{label}</p>
      <p className="font-serif text-2xl text-foreground tabular-nums">{value}</p>
      {sub && <p className="text-xs text-muted mt-1">{sub}</p>}
    </div>
  );
}
