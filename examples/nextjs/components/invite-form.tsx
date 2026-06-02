'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { ROLE_LABELS, rolesCallerCanInvite, type AppRole } from '@/lib/roles';

type Props = {
  companyId: string;
  callerRole: string;
};

export function InviteForm({ companyId, callerRole }: Props) {
  const router = useRouter();
  const allowed = rolesCallerCanInvite(callerRole);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<AppRole>(allowed[allowed.length - 1] ?? 'member');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMessage(null);

    const supabase = createClient();
    const { data: { session } } = await supabase.auth.getSession();
    const url = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/invitations`;

    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session?.access_token}`,
        apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      },
      body: JSON.stringify({ company_id: companyId, email, role }),
    });

    const body = await resp.json().catch(() => ({}));
    setLoading(false);

    if (!resp.ok) {
      setMessage({ kind: 'error', text: body?.error?.message ?? `Erro (${resp.status})` });
      return;
    }

    setMessage({ kind: 'success', text: 'Convite enviado.' });
    setEmail('');
    router.refresh();
  }

  if (allowed.length === 0) return null;

  return (
    <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-3">
      <div className="flex-1 min-w-[240px]">
        <label className="block text-xs font-medium text-muted uppercase tracking-wider mb-2">
          Email
        </label>
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="email@exemplo.com"
          className="w-full px-4 py-2.5 bg-surface border border-subtle rounded-md focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 transition-all text-sm"
        />
      </div>
      <div className="w-44">
        <label className="block text-xs font-medium text-muted uppercase tracking-wider mb-2">
          Papel
        </label>
        <select
          value={role}
          onChange={(e) => setRole(e.target.value as AppRole)}
          disabled={allowed.length === 1}
          className="w-full px-4 py-2.5 bg-surface border border-subtle rounded-md focus:outline-none focus:border-primary text-sm disabled:opacity-60"
        >
          {allowed.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
      </div>
      <button
        type="submit"
        disabled={loading}
        className="px-5 py-2.5 bg-primary text-background font-semibold rounded-md hover:bg-primary-hover transition-colors text-sm font-medium disabled:opacity-50"
      >
        {loading ? 'Enviando…' : 'Convidar'}
      </button>
      {message && (
        <p className={`w-full text-sm ${message.kind === 'error' ? 'text-danger' : 'text-success'}`}>
          {message.text}
        </p>
      )}
    </form>
  );
}
