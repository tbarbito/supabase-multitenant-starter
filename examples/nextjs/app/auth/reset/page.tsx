'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';

function ResetForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionReady, setSessionReady] = useState<boolean | null>(null); // null = checando

  useEffect(() => {
    const supabase = createClient();
    const code = params.get('code');

    (async () => {
      // Se veio com ?code=, troca por sessão.
      if (code) {
        const { error: exchErr } = await supabase.auth.exchangeCodeForSession(code);
        if (exchErr) {
          setError('Link expirado ou já usado. Peça um novo em "Recuperar acesso".');
          setSessionReady(false);
          return;
        }
      }
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        setSessionReady(true);
      } else {
        setError('Sessão de redefinição não encontrada. Solicite um novo link em "Recuperar acesso".');
        setSessionReady(false);
      }
    })();
  }, [params]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (password.length < 12) {
      setError('Senha precisa ter ao menos 12 caracteres.');
      return;
    }
    if (password !== confirm) {
      setError('As senhas não conferem.');
      return;
    }

    setLoading(true);
    const supabase = createClient();
    const { error: err } = await supabase.auth.updateUser({ password });
    setLoading(false);

    if (err) {
      setError(err.message);
      return;
    }
    setDone(true);
    setTimeout(() => router.push('/dashboard'), 2000);
  }

  if (done) {
    return (
      <div className="bg-success/10 border border-success/30 rounded-lg px-5 py-4 text-sm text-success text-center">
        <p className="font-medium mb-1">✓ Senha atualizada</p>
        <p>Levando você pro dashboard…</p>
      </div>
    );
  }

  if (sessionReady === false) {
    return (
      <div className="bg-danger/10 border border-danger/30 rounded-lg px-5 py-5 text-sm text-danger text-center">
        <p className="font-medium mb-3">Não foi possível abrir essa redefinição.</p>
        <p className="leading-relaxed mb-5">{error ?? 'Link inválido.'}</p>
        <Link
          href="/auth/recover"
          className="inline-block px-5 py-2 bg-primary text-background rounded-md text-sm font-semibold hover:bg-primary-hover transition-colors"
        >
          Pedir novo link
        </Link>
      </div>
    );
  }

  if (sessionReady === null) {
    return (
      <p className="text-center text-muted font-serif italic">verificando link…</p>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div>
        <label className="block text-xs font-medium text-muted uppercase tracking-wider mb-2">
          Nova senha
        </label>
        <input
          type="password"
          required
          minLength={12}
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full px-4 py-3 bg-surface border border-subtle rounded-md focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 transition-all"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-muted uppercase tracking-wider mb-2">
          Confirmar
        </label>
        <input
          type="password"
          required
          minLength={12}
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          className="w-full px-4 py-3 bg-surface border border-subtle rounded-md focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 transition-all"
        />
      </div>

      <button
        type="submit"
        disabled={loading}
        className="w-full py-3 bg-primary text-background font-semibold rounded-md hover:bg-primary-hover transition-colors text-sm disabled:opacity-50 mt-2"
      >
        {loading ? 'Atualizando…' : 'Atualizar senha'}
      </button>

      {error && <p className="text-sm text-danger text-center pt-2">{error}</p>}
    </form>
  );
}

export default function ResetPasswordPage() {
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
            Nova senha
          </h1>
          <p className="text-sm text-muted">
            Escolha uma senha forte (mínimo 12 caracteres com maiúscula, minúscula, número e símbolo).
          </p>
        </div>

        <Suspense fallback={<p className="text-center text-muted font-serif italic">carregando…</p>}>
          <ResetForm />
        </Suspense>
      </div>
    </main>
  );
}
