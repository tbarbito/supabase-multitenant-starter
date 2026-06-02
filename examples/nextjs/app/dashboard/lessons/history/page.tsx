import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const STATUS_LABELS: Record<string, string> = {
  extracted: 'Extraído',
  sanitized: 'Sanitizado',
  lesson_created: 'Aula criada',
  failed: 'Falhou',
};

const STATUS_CLASSES: Record<string, string> = {
  extracted: 'bg-white/5 text-muted border border-white/10',
  sanitized: 'bg-primary/10 text-primary border border-primary/30',
  lesson_created: 'bg-emerald-50 text-success',
  failed: 'bg-danger/10 text-danger border border-danger/30',
};

export default async function IngestHistoryPage() {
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

  const isStaff = myRole === 'owner' || myRole === 'admin' || myRole === 'professor';
  if (!isStaff) redirect('/dashboard');

  const { data: docs } = await supabase
    .from('knowledge_documents')
    .select('id, filename, size_bytes, pages, raw_chars, sanitized_chars, status, error_message, sanitize_tokens_in, sanitize_tokens_out, sanitize_cost_usd, lesson_id, created_at, lessons(title, published_at)')
    .order('created_at', { ascending: false })
    .limit(50);

  return (
    <main className="min-h-screen bg-background">
      <header className="border-b border-subtle">
        <div className="max-w-4xl mx-auto px-6 py-5 flex items-center justify-between">
          <Link href="/dashboard/lessons" className="text-sm text-muted hover:text-foreground transition-colors">
            ← Aulas
          </Link>
          <p className="text-[11px] tracking-[0.4em] text-muted uppercase">· nativos ·</p>
          <span className="w-16" />
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-6 py-12">
        <div className="mb-10">
          <h1 className="font-serif text-4xl text-foreground mb-2">Histórico de ingestão</h1>
          <p className="text-sm text-muted">
            Cada PDF/texto processado pelo pipeline de sanitização. Conteúdo original não foi armazenado — só metadados de auditoria.
          </p>
        </div>

        {!docs || docs.length === 0 ? (
          <div className="bg-surface border border-subtle rounded-xl p-12 text-center">
            <p className="font-serif italic text-muted mb-6">Nenhuma ingestão registrada.</p>
            <Link href="/dashboard/lessons/ingest" className="text-primary hover:underline text-sm">
              Ingerir primeiro material →
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {docs.map((d: any) => (
              <div key={d.id} className="bg-surface border border-subtle rounded-lg px-5 py-4">
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline gap-3 flex-wrap mb-1">
                      <span className="font-medium text-foreground">{d.filename}</span>
                      <span className={`text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full ${STATUS_CLASSES[d.status]}`}>
                        {STATUS_LABELS[d.status]}
                      </span>
                      {d.lessons?.title && (
                        <Link
                          href={`/dashboard/lessons/${d.lesson_id}/edit`}
                          className="text-xs text-primary hover:underline"
                        >
                          → {d.lessons.title}
                        </Link>
                      )}
                    </div>
                    <p className="text-xs text-muted">
                      {new Date(d.created_at).toLocaleString('pt-BR')}
                      {' · '}
                      {(d.size_bytes / 1024).toFixed(1)} KB
                      {d.pages ? ` · ${d.pages} páginas` : ''}
                      {d.raw_chars ? ` · ${d.raw_chars.toLocaleString()} chars brutos` : ''}
                      {d.sanitized_chars ? ` → ${d.sanitized_chars.toLocaleString()} sanitizados` : ''}
                    </p>
                    {d.sanitize_tokens_in && (
                      <p className="text-xs text-muted mt-1">
                        Tokens: {d.sanitize_tokens_in}+{d.sanitize_tokens_out}
                        {d.sanitize_cost_usd ? ` · ~$${Number(d.sanitize_cost_usd).toFixed(4)}` : ''}
                      </p>
                    )}
                    {d.error_message && (
                      <p className="text-xs text-danger mt-2 bg-danger/10 px-2 py-1 rounded">
                        {d.error_message}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
