'use client';

import { useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { getSiteUrl } from '@/lib/site-url';

export default function RecoverPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const supabase = createClient();
    const { error: err } = await supabase.auth.resetPasswordForEmail(email, {
      // Passa pelo callback que troca o ?code= por sessão, e depois manda pra /auth/reset
      redirectTo: `${getSiteUrl()}/auth/callback?next=/auth/reset`,
    });
    setLoading(false);

    if (err) {
      setError(err.message);
      return;
    }
    setSent(true);
  }

  return (
    <main className="min-h-screen flex flex-col items-center justify-center px-6 py-16">
      <div className="max-w-sm w-full">
        <div className="text-center mb-12">
          <Link href="/" className="inline-block">
            <p className="text-[11px] tracking-[0.4em] text-muted uppercase mb-6 hover:text-primary transition-colors">
              · nativos ·
            </p>
          </Link>
          <h1 className="font-serif text-4xl font-normal text-foreground mb-3">
            Recuperar acesso
          </h1>
          <p className="text-sm text-muted">
            Vamos enviar um link pro seu email pra você definir uma nova senha.
          </p>
        </div>

        {sent ? (
          <div className="bg-success/10 border border-success/30 rounded-lg px-5 py-4 text-sm text-success">
            <p className="font-medium mb-1">📧 Email enviado</p>
            <p className="leading-relaxed">
              Se essa conta existe, você vai receber um link em alguns instantes. Confira sua caixa de entrada e a pasta de spam.
            </p>
            <Link href="/auth/login" className="block mt-4 text-primary hover:underline text-sm">
              ← Voltar pro login
            </Link>
          </div>
        ) : (
          <>
            <form onSubmit={onSubmit} className="space-y-5">
              <div>
                <label className="block text-xs font-medium text-muted uppercase tracking-wider mb-2">
                  Email
                </label>
                <input
                  type="email"
                  required
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-4 py-3 bg-surface border border-subtle rounded-md focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 transition-all"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 bg-primary text-background font-semibold rounded-md hover:bg-primary-hover transition-colors text-sm font-medium disabled:opacity-50 mt-2"
              >
                {loading ? 'Enviando…' : 'Enviar link de recuperação'}
              </button>

              {error && <p className="text-sm text-danger text-center pt-2">{error}</p>}
            </form>

            <p className="text-center text-sm text-muted mt-8">
              Lembrou da senha?{' '}
              <Link href="/auth/login" className="text-primary hover:underline">
                Voltar pro login
              </Link>
            </p>
          </>
        )}
      </div>
    </main>
  );
}
