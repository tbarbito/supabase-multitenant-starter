import { redirect, notFound } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { LessonForm } from '@/components/lesson-form';

export default async function EditLessonPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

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

  const { data: lesson } = await supabase
    .from('lessons')
    .select('id, title, topic, order_index, content')
    .eq('id', id)
    .single();

  if (!lesson) notFound();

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

      <div className="max-w-3xl mx-auto px-6 py-12">
        <div className="mb-10">
          <h1 className="font-serif text-4xl text-foreground mb-2">Editar aula</h1>
          <p className="text-sm text-muted">
            Ao salvar, os trechos indexados são regenerados (custos de embedding).
          </p>
        </div>

        <LessonForm
          companyId={companyId}
          userId={user.id}
          initial={{
            id: lesson.id,
            title: lesson.title,
            topic: lesson.topic ?? '',
            order_index: lesson.order_index ?? 0,
            content: lesson.content,
          }}
        />
      </div>
    </main>
  );
}
