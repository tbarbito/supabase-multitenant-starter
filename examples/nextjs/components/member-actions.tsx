'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { ROLE_LABELS, rolesCallerCanAssign, canManageRole, type AppRole } from '@/lib/roles';

type Props = {
  userId: string;
  currentRole: string;
  isSelf: boolean;
  isSuspended: boolean;
  callerRole: string;
  companyId: string;
};

export function MemberActions({ userId, currentRole, isSelf, isSuspended, callerRole, companyId }: Props) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const supabase = createClient();

  const assignableRoles = rolesCallerCanAssign(callerRole);
  const canChangeRole = !isSelf && canManageRole(callerRole, currentRole) && assignableRoles.length > 0;
  const canSuspend = !isSelf && canManageRole(callerRole, currentRole);
  const canRemove = !isSelf && canManageRole(callerRole, currentRole);

  async function onRoleChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const newRole = e.target.value;
    if (newRole === currentRole) return;
    if (!confirm(`Mudar papel para "${ROLE_LABELS[newRole as AppRole] ?? newRole}"?`)) return;

    setLoading(true);
    const { error } = await supabase
      .from('memberships')
      .update({ role: newRole })
      .eq('user_id', userId)
      .eq('company_id', companyId);
    setLoading(false);

    if (error) {
      alert('Erro: ' + error.message);
      return;
    }
    router.refresh();
  }

  async function onToggleSuspend() {
    const isCurrentlySuspended = isSuspended;
    const action = isCurrentlySuspended ? 'reativar' : 'suspender';
    if (!confirm(`Tem certeza que quer ${action} esse membro?`)) return;

    setLoading(true);
    const { error } = await supabase
      .from('memberships')
      .update({
        suspended_at: isCurrentlySuspended ? null : new Date().toISOString(),
      })
      .eq('user_id', userId)
      .eq('company_id', companyId);
    setLoading(false);

    if (error) {
      alert('Erro: ' + error.message);
      return;
    }
    router.refresh();
  }

  async function onRemove() {
    if (!confirm('Remover esse membro definitivamente? Para apenas bloquear, use suspender.')) return;
    setLoading(true);
    const { error } = await supabase
      .from('memberships')
      .delete()
      .eq('user_id', userId)
      .eq('company_id', companyId);
    setLoading(false);

    if (error) {
      alert('Erro: ' + error.message);
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex items-center gap-2 justify-end">
      {canChangeRole && (
        <select
          defaultValue={currentRole}
          onChange={onRoleChange}
          disabled={loading}
          className="px-2 py-1 bg-surface border border-subtle rounded text-xs focus:outline-none focus:border-primary"
        >
          {assignableRoles.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
      )}
      {canSuspend && (
        <button
          onClick={onToggleSuspend}
          disabled={loading}
          className={`px-3 py-1 rounded text-xs font-medium transition-colors disabled:opacity-50 ${
            isSuspended
              ? 'bg-success/10 text-success hover:bg-success/20 border border-success/30'
              : 'bg-warning/10 text-warning hover:bg-warning/20 border border-warning/30'
          }`}
        >
          {isSuspended ? 'Reativar' : 'Suspender'}
        </button>
      )}
      {canRemove && (
        <button
          onClick={onRemove}
          disabled={loading}
          className="px-3 py-1 rounded text-xs font-medium text-danger hover:bg-danger/10 transition-colors disabled:opacity-50"
        >
          Remover
        </button>
      )}
    </div>
  );
}
