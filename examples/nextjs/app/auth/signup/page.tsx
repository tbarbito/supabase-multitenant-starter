'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { getSiteUrl } from '@/lib/site-url';

export default function SignupPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (password.length < 12) {
      setError('A senha precisa ter ao menos 12 caracteres.');
      return;
    }

    setLoading(true);
    const supabase = createClient();
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName },
        emailRedirectTo: `${getSiteUrl()}/auth/callback`,
      },
    });
    setLoading(false);

    if (error) {
      setError(error.message);
      return;
    }

    setInfo('Cadastro criado. Confira seu email para confirmar a conta.');
    setTimeout(() => router.push('/auth/login'), 4500);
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
            Criar conta
          </h1>
          <p className="text-sm text-muted">
            Comece sua jornada de estudo.
          </p>
        </div>

        <form onSubmit={onSubmit} className="space-y-5">
          <div>
            <label className="block text-xs font-medium text-muted uppercase tracking-wider mb-2">
              Nome completo
            </label>
            <input
              required
              autoFocus
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-4 py-3 bg-surface border border-subtle rounded-md focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 transition-all"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-muted uppercase tracking-wider mb-2">
              Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-4 py-3 bg-surface border border-subtle rounded-md focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 transition-all"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-muted uppercase tracking-wider mb-2">
              Senha
            </label>
            <input
              type="password"
              required
              minLength={12}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-4 py-3 bg-surface border border-subtle rounded-md focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 transition-all"
            />
            <p className="text-xs text-muted mt-2 leading-relaxed">
              Mínimo 12 caracteres, com maiúscula, minúscula, número e símbolo.
            </p>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-primary text-background font-semibold rounded-md hover:bg-primary-hover transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed mt-2"
          >
            {loading ? 'Criando…' : 'Criar conta'}
          </button>

          {error && (
            <p className="text-sm text-danger text-center pt-2">{error}</p>
          )}
          {info && (
            <p className="text-sm text-success text-center pt-2">{info}</p>
          )}
        </form>

        <p className="text-center text-sm text-muted mt-8">
          Já tem conta?{' '}
          <Link href="/auth/login" className="text-primary hover:underline">
            Entrar
          </Link>
        </p>

        <p className="text-center text-xs text-muted/70 mt-6 leading-relaxed">
          Ao criar conta, você concorda com os{' '}
          <Link href="/terms" className="text-muted hover:text-primary underline-offset-2 hover:underline">
            Termos de Uso
          </Link>{' '}
          e a{' '}
          <Link href="/privacy" className="text-muted hover:text-primary underline-offset-2 hover:underline">
            Política de Privacidade
          </Link>
          .
        </p>
      </div>
    </main>
  );
}
