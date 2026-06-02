'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function ApiTokenRevoke({ id }: { id: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function revoke() {
    if (!confirm('Revogar este token? Todas as integrações que usam ele vão parar imediatamente.')) return;
    setLoading(true);
    const res = await fetch(`/api/admin/api-tokens/${id}`, { method: 'DELETE' });
    setLoading(false);
    if (!res.ok) {
      alert('Falha ao revogar.');
      return;
    }
    router.refresh();
  }

  return (
    <button
      onClick={revoke}
      disabled={loading}
      className="px-3 py-1 rounded text-xs font-medium text-danger hover:bg-danger/10 transition-colors disabled:opacity-50"
    >
      {loading ? '…' : 'Revogar'}
    </button>
  );
}
