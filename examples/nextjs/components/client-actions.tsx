'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

type Props = {
  clientId: string;
  isSuspended: boolean;
};

export function ClientActions({ clientId, isSuspended }: Props) {
  const router = useRouter();
  const [loading, setLoading] = useState<string | null>(null);

  async function toggleSuspend() {
    if (!isSuspended) {
      const reason = prompt('Motivo da suspensão (opcional):') ?? '';
      if (!confirm('Suspender este cliente? Todos os tokens dele serão REVOGADOS imediatamente.')) return;
      setLoading('suspend');
      const res = await fetch(`/api/admin/clients/${clientId}/suspend`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reason || 'suspended by admin' }),
      });
      setLoading(null);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        alert('Erro: ' + (body.detail ?? body.error));
        return;
      }
      const data = await res.json();
      alert(`Cliente suspenso. ${data.revoked_tokens} token(s) revogado(s).`);
      router.refresh();
    } else {
      if (!confirm('Reativar este cliente? Os tokens revogados permanecem revogados — você precisa criar novos.')) return;
      setLoading('reactivate');
      const res = await fetch(`/api/admin/clients/${clientId}/reactivate`, { method: 'POST' });
      setLoading(null);
      if (!res.ok) {
        alert('Erro ao reativar');
        return;
      }
      router.refresh();
    }
  }

  return (
    <button
      onClick={toggleSuspend}
      disabled={loading !== null}
      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors disabled:opacity-50 ${
        isSuspended
          ? 'bg-success/10 text-success hover:bg-success/20 border border-success/30'
          : 'bg-warning/10 text-warning hover:bg-warning/20 border border-warning/30'
      }`}
    >
      {loading === 'suspend' || loading === 'reactivate' ? '…' : isSuspended ? 'Reativar' : 'Suspender'}
    </button>
  );
}
