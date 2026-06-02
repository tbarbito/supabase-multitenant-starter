'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

type Props = {
  tokenId: string;
  isRevoked: boolean;
};

export function TokenActions({ tokenId, isRevoked }: Props) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function revoke() {
    if (!confirm('Revogar este token? Quem está usando perde acesso imediatamente.')) return;
    setLoading(true);
    const res = await fetch(`/api/admin/tokens/${tokenId}/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'revogado manualmente' }),
    });
    setLoading(false);
    if (!res.ok) {
      alert('Falha ao revogar.');
      return;
    }
    router.refresh();
  }

  if (isRevoked) {
    return <span className="text-xs text-muted italic">revogado</span>;
  }
  return (
    <button
      onClick={revoke}
      disabled={loading}
      className="text-xs text-danger hover:underline disabled:opacity-50"
    >
      {loading ? '…' : 'Revogar'}
    </button>
  );
}
