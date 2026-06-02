import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { InviteForm } from '@/components/invite-form';
import { MemberActions } from '@/components/member-actions';
import { roleLabel, roleBadgeClass, rolesCallerCanInvite } from '@/lib/roles';

export default async function MembersPage() {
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

  const canInvite = rolesCallerCanInvite(myRole).length > 0;
  const canSeeAdminBlock = myRole === 'owner' || myRole === 'admin' || myRole === 'professor';

  const [{ data: members }, { data: invitations }] = await Promise.all([
    supabase
      .from('memberships')
      .select('user_id, role, joined_at, suspended_at, profiles(full_name, email)')
      .eq('company_id', companyId)
      .order('joined_at', { ascending: true }),
    canSeeAdminBlock
      ? supabase
          .from('invitations')
          .select('id, email, role, status, expires_at, created_at')
          .eq('company_id', companyId)
          .eq('status', 'pending')
      : Promise.resolve({ data: null }),
  ]);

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
          <h1 className="font-serif text-4xl text-foreground mb-2">Pessoas</h1>
          <p className="text-sm text-muted">
            Gerencie quem participa do grupo, papéis e acessos.
          </p>
        </div>

        {/* Lista de membros */}
        <section className="mb-12">
          <div className="flex items-baseline justify-between mb-5">
            <h2 className="font-serif text-xl text-foreground">Membros</h2>
            <span className="text-xs text-muted">{members?.length ?? 0} no total</span>
          </div>

          <div className="bg-surface border border-subtle rounded-xl overflow-hidden">
            {(members ?? []).map((m: any, i: number) => {
              const suspended = !!m.suspended_at;
              return (
                <div
                  key={m.user_id}
                  className={`flex items-center gap-4 px-5 py-4 ${i > 0 ? 'border-t border-subtle' : ''} ${suspended ? 'opacity-60' : ''}`}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline gap-3 flex-wrap">
                      <span className="text-foreground font-medium">
                        {m.profiles?.full_name ?? '—'}
                      </span>
                      <span className={`text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full ${roleBadgeClass(m.role)}`}>
                        {roleLabel(m.role)}
                      </span>
                      {suspended && (
                        <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-danger/10 text-danger border border-danger/30">
                          Suspenso
                        </span>
                      )}
                      {m.user_id === user.id && (
                        <span className="text-[10px] uppercase tracking-wider text-muted">
                          (você)
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted mt-1">
                      {m.profiles?.email} · desde {new Date(m.joined_at).toLocaleDateString('pt-BR')}
                    </p>
                  </div>
                  <MemberActions
                    userId={m.user_id}
                    currentRole={m.role}
                    isSelf={m.user_id === user.id}
                    isSuspended={suspended}
                    callerRole={myRole}
                    companyId={companyId!}
                  />
                </div>
              );
            })}
          </div>
        </section>

        {/* Convidar */}
        {canInvite && (
          <section className="mb-12">
            <div className="flex items-baseline justify-between mb-5">
              <h2 className="font-serif text-xl text-foreground">Convidar novo membro</h2>
            </div>
            <div className="bg-surface border border-subtle rounded-xl p-6">
              <InviteForm companyId={companyId!} callerRole={myRole} />
            </div>
          </section>
        )}

        {/* Convites pendentes */}
        {canSeeAdminBlock && invitations && invitations.length > 0 && (
          <section className="mb-12">
            <div className="flex items-baseline justify-between mb-5">
              <h2 className="font-serif text-xl text-foreground">Convites pendentes</h2>
              <span className="text-xs text-muted">{invitations.length}</span>
            </div>
            <div className="bg-surface border border-subtle rounded-xl overflow-hidden">
              {invitations.map((i: any, idx: number) => (
                <div
                  key={i.id}
                  className={`flex items-center gap-4 px-5 py-3 ${idx > 0 ? 'border-t border-subtle' : ''}`}
                >
                  <div className="flex-1">
                    <span className="text-sm text-foreground">{i.email}</span>
                    <span className={`ml-3 text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full ${roleBadgeClass(i.role)}`}>
                      {roleLabel(i.role)}
                    </span>
                  </div>
                  <span className="text-xs text-muted">
                    expira {new Date(i.expires_at).toLocaleDateString('pt-BR')}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
