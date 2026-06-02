'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function ApiTokenForm() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [rateLimit, setRateLimit] = useState(60);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ token: string; prefix: string; name: string } | null>(null);
  const [copied, setCopied] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 1) {
      setError('Nome obrigatório.');
      return;
    }
    setLoading(true);
    const res = await fetch('/api/admin/api-tokens', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: name.trim(), rate_limit_per_minute: rateLimit }),
    });
    const body = await res.json().catch(() => ({}));
    setLoading(false);
    if (!res.ok) {
      setError(body.detail ?? body.error ?? 'Falha');
      return;
    }
    setCreated({ token: body.token, prefix: body.prefix, name: body.name });
    setName('');
    setRateLimit(60);
    router.refresh();
  }

  async function copyToken() {
    if (!created) return;
    await navigator.clipboard.writeText(created.token);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  if (created) {
    return (
      <div className="bg-success/10 border border-success/30 rounded-lg p-6">
        <p className="text-sm font-medium text-success mb-2">✓ Token "{created.name}" criado</p>
        <p className="text-xs text-muted mb-4 leading-relaxed">
          Este é o único momento em que você pode ver o token completo. <strong>Copie agora</strong> e guarde
          em local seguro. Se perder, terá que criar um novo.
        </p>
        <div className="flex items-center gap-2 mb-4">
          <code className="flex-1 bg-background border border-subtle rounded px-3 py-2 text-xs text-foreground font-mono break-all">
            {created.token}
          </code>
          <button
            onClick={copyToken}
            className="px-3 py-2 bg-primary text-background font-semibold rounded text-xs whitespace-nowrap"
          >
            {copied ? '✓ Copiado' : 'Copiar'}
          </button>
        </div>
        <button
          onClick={() => setCreated(null)}
          className="text-xs text-muted hover:text-foreground transition-colors"
        >
          Criar outro token →
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4 bg-surface border border-subtle rounded-lg p-6">
      <div>
        <label className="block text-xs font-medium text-muted uppercase tracking-wider mb-2">
          Nome do token
        </label>
        <input
          type="text"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ex: n8n produção, Agente Claude, Make.com"
          className="w-full px-4 py-2.5 bg-background border border-subtle rounded-md focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 transition-all text-sm"
        />
      </div>
      <div>
        <label className="block text-xs font-medium text-muted uppercase tracking-wider mb-2">
          Rate limit (perguntas por minuto)
        </label>
        <input
          type="number"
          min={1}
          max={600}
          value={rateLimit}
          onChange={(e) => setRateLimit(parseInt(e.target.value) || 60)}
          className="w-full px-4 py-2.5 bg-background border border-subtle rounded-md focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 transition-all text-sm"
        />
        <p className="text-xs text-muted mt-1.5">Default 60. Máximo 600.</p>
      </div>
      <div className="flex items-center gap-3 pt-2">
        <button
          type="submit"
          disabled={loading}
          className="px-5 py-2.5 bg-primary text-background font-semibold rounded-md hover:bg-primary-hover transition-colors text-sm disabled:opacity-50"
        >
          {loading ? 'Criando…' : 'Criar token'}
        </button>
        {error && <p className="text-sm text-danger">{error}</p>}
      </div>
    </form>
  );
}
