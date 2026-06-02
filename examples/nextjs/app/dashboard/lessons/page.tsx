import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { LessonActions } from '@/components/lesson-actions';

export default async function LessonsAdminPage() {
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

  const canDelete = myRole === 'owner';

  // Lista todas as aulas (rascunhos + publicadas) com contagem de chunks
  const { data: lessons } = await supabase
    .from('lessons')
    .select('id, title, topic, order_index, published_at, created_at, lesson_chunks(count)')
    .is('deleted_at', null)
    .order('order_index')
    .order('created_at');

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
        <div className="flex items-start justify-between mb-10 gap-4 flex-wrap">
          <div>
            <h1 className="font-serif text-4xl text-foreground mb-2">Aulas</h1>
            <p className="text-sm text-muted">
              Crie, edite e publique aulas. Cada aula é indexada como trechos pro tutor consultar.
            </p>
          </div>
          <div className="flex gap-2 shrink-0 flex-wrap">
            <Link
              href="/dashboard/lessons/ingest"
              className="px-5 py-2.5 bg-primary text-background font-semibold rounded-md hover:bg-primary-hover transition-colors text-sm font-medium"
            >
              📄 Ingerir PDF/texto
            </Link>
            <Link
              href="/dashboard/lessons/new"
              className="px-5 py-2.5 border border-primary/30 text-primary rounded-md hover:bg-whisper hover:border-primary transition-colors text-sm font-medium"
            >
              + Nova aula
            </Link>
            <Link
              href="/dashboard/lessons/history"
              className="px-5 py-2.5 border border-subtle text-muted rounded-md hover:border-primary hover:text-primary transition-colors text-sm font-medium"
            >
              Histórico
            </Link>
          </div>
        </div>

        {!lessons || lessons.length === 0 ? (
          <div className="bg-surface border border-subtle rounded-xl p-12 text-center">
            <p className="font-serif italic text-muted mb-6">Nenhuma aula criada ainda.</p>
            <Link
              href="/dashboard/lessons/new"
              className="text-primary hover:underline text-sm"
            >
              Criar a primeira aula →
            </Link>
          </div>
        ) : (
          <div className="bg-surface border border-subtle rounded-xl overflow-hidden">
            {lessons.map((l: any, i: number) => {
              const isPublished = !!l.published_at;
              const chunkCount = l.lesson_chunks?.[0]?.count ?? 0;
              return (
                <div
                  key={l.id}
                  className={`px-6 py-5 ${i > 0 ? 'border-t border-subtle' : ''}`}
                >
                  <div className="flex items-start justify-between gap-4 flex-wrap">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-baseline gap-3 flex-wrap mb-1">
                        <span className="text-xs text-muted tabular-nums">
                          {String(l.order_index).padStart(2, '0')}
                        </span>
                        <h3 className="text-foreground font-medium text-lg">{l.title}</h3>
                        {isPublished ? (
                          <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-50 text-success">
                            Publicada
                          </span>
                        ) : (
                          <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/5 text-muted border border-white/10">
                            Rascunho
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted ml-9">
                        {l.topic && <span className="italic">{l.topic} · </span>}
                        {chunkCount} {chunkCount === 1 ? 'trecho indexado' : 'trechos indexados'}
                      </p>
                    </div>
                    <LessonActions
                      lessonId={l.id}
                      isPublished={isPublished}
                      hasChunks={chunkCount > 0}
                      canDelete={canDelete}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
