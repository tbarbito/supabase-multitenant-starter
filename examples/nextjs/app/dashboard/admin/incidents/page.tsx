import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const CATEGORY_LABELS: Record<string, string> = {
  extraction: 'Extração',
  injection: 'Injection',
  leak_reference: 'Vazamento',
  off_topic: 'Fora de tópico',
  ambiguous: 'Ambíguo',
  other: 'Outro',
};

const SIDE_LABELS: Record<string, string> = {
  input: 'Entrada (pergunta)',
  output: 'Saída (resposta)',
};

const CATEGORY_CLASSES: Record<string, string> = {
  extraction: 'bg-danger/10 text-danger border border-danger/30',
  injection: 'bg-orange-50 text-orange-700',
  leak_reference: 'bg-warning/10 text-warning border border-warning/30',
  off_topic: 'bg-white/5 text-muted border border-white/10',
  ambiguous: 'bg-white/5 text-muted border border-white/10',
  other: 'bg-white/5 text-muted border border-white/10',
};

export default async function IncidentsPage() {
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

  const { data: incidents } = await supabase
    .from('guard_incidents')
    .select('id, user_id, guard_side, detection, category, input_text, output_text, details, created_at, profiles!guard_incidents_user_id_fkey(full_name, email)')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false })
    .limit(100);

  // Estatísticas agregadas
  const byCategory: Record<string, number> = {};
  for (const i of incidents ?? []) {
    const c = (i as any).category ?? 'other';
    byCategory[c] = (byCategory[c] ?? 0) + 1;
  }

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
          <h1 className="font-serif text-4xl text-foreground mb-2">Incidentes</h1>
          <p className="text-sm text-muted">
            Tentativas bloqueadas pelos guards (entrada e saída). Use pra evoluir as regras.
          </p>
        </div>

        {Object.keys(byCategory).length > 0 && (
          <section className="flex flex-wrap gap-3 mb-8">
            {Object.entries(byCategory).map(([cat, count]) => (
              <span
                key={cat}
                className={`px-3 py-1.5 rounded-full text-xs font-medium ${CATEGORY_CLASSES[cat] ?? 'bg-white/5 text-muted border border-white/10'}`}
              >
                {CATEGORY_LABELS[cat] ?? cat} · {count}
              </span>
            ))}
          </section>
        )}

        {!incidents || incidents.length === 0 ? (
          <div className="bg-surface border border-subtle rounded-xl p-12 text-center">
            <p className="font-serif italic text-muted">
              Nenhum incidente registrado. Os guards estão em silêncio.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {incidents.map((i: any) => {
              const cat = i.category ?? 'other';
              return (
                <div key={i.id} className="bg-surface border border-subtle rounded-xl p-5">
                  <div className="flex items-baseline justify-between mb-3 gap-3 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] uppercase tracking-wider ${CATEGORY_CLASSES[cat] ?? 'bg-white/5 text-muted border border-white/10'}`}>
                        {CATEGORY_LABELS[cat] ?? cat}
                      </span>
                      <span className="text-[10px] uppercase tracking-wider text-muted">
                        {SIDE_LABELS[i.guard_side] ?? i.guard_side}
                      </span>
                      <span className="text-[10px] uppercase tracking-wider text-muted">
                        {i.detection}
                      </span>
                    </div>
                    <span className="text-xs text-muted">
                      {new Date(i.created_at).toLocaleString('pt-BR')}
                    </span>
                  </div>
                  <p className="text-xs text-muted mb-2">
                    {i.profiles?.full_name ?? i.profiles?.email ?? 'usuário'}
                  </p>
                  {i.input_text && (
                    <div className="mb-2">
                      <p className="text-[10px] uppercase tracking-wider text-muted mb-1">Pergunta</p>
                      <p className="text-sm text-foreground bg-background border border-subtle rounded-md px-3 py-2">
                        {i.input_text}
                      </p>
                    </div>
                  )}
                  {i.output_text && (
                    <div className="mb-2">
                      <p className="text-[10px] uppercase tracking-wider text-muted mb-1">Resposta original</p>
                      <p className="text-sm text-foreground bg-background border border-subtle rounded-md px-3 py-2">
                        {i.output_text.slice(0, 300)}{i.output_text.length > 300 ? '…' : ''}
                      </p>
                    </div>
                  )}
                  {i.details?.reason && (
                    <p className="text-xs text-muted mt-2">
                      <strong>motivo:</strong> {i.details.reason}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
