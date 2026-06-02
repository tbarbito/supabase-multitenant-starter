'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';

type Banner = { tone: 'warning' | 'info'; title: string; body: string; cta?: { href: string; label: string } } | null;

function readAuthFeedback(searchInfo: string | null): Banner {
  if (typeof window !== 'undefined' && window.location.hash) {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const errorCode = hash.get('error_code');
    const error = hash.get('error');
    if (errorCode === 'otp_expired') {
      return {
        tone: 'warning',
        title: 'Link expirado ou já usado',
        body: 'Esse link de recuperação não vale mais. Peça um novo e clique nele dentro de 1 hora, no mesmo navegador onde você pediu.',
        cta: { href: '/auth/recover', label: 'Pedir novo link' },
      };
    }
    if (error === 'access_denied') {
      return {
        tone: 'warning',
        title: 'Acesso negado',
        body: hash.get('error_description')?.replace(/\+/g, ' ') ?? 'Link inválido.',
        cta: { href: '/auth/recover', label: 'Pedir novo link' },
      };
    }
  }
  if (searchInfo === 'already_confirmed') {
    return {
      tone: 'info',
      title: 'Email já confirmado',
      body: 'Sua conta já foi confirmada anteriormente. Pode entrar normalmente.',
    };
  }
  if (searchInfo === 'not_allowed') {
    return {
      tone: 'warning',
      title: 'Acesso não autorizado',
      body: 'Este email não tem permissão pra acessar o painel. Se acha que é engano, fale com o administrador.',
    };
  }
  return null;
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState<Banner>(null);

  useEffect(() => {
    const b = readAuthFeedback(params.get('info'));
    if (b) {
      setBanner(b);
      if (window.location.hash) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    }
  }, [params]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    router.push(params.get('redirect') ?? '/dashboard');
    router.refresh();
  }

  return (
    <>
      {banner && (
        <div
          className={`mb-6 rounded-lg border px-5 py-4 text-sm ${
            banner.tone === 'warning'
              ? 'bg-warning/10 border-warning/30 text-warning'
              : 'bg-primary/10 border-primary/30 text-primary'
          }`}
        >
          <p className="font-medium mb-1">{banner.title}</p>
          <p className="leading-relaxed">{banner.body}</p>
          {banner.cta && (
            <Link href={banner.cta.href} className="inline-block mt-3 underline font-medium">
              {banner.cta.label} →
            </Link>
          )}
        </div>
      )}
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

      <div>
        <label className="block text-xs font-medium text-muted uppercase tracking-wider mb-2">
          Senha
        </label>
        <input
          type="password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full px-4 py-3 bg-surface border border-subtle rounded-md focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 transition-all"
        />
      </div>

      <button
        type="submit"
        disabled={loading}
        className="w-full py-3 bg-primary text-background font-semibold rounded-md hover:bg-primary-hover transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed mt-2"
      >
        {loading ? 'Entrando…' : 'Entrar'}
      </button>

      {error && (
        <p className="text-sm text-danger text-center pt-2">{error}</p>
      )}
    </form>
    </>
  );
}

export default function LoginPage() {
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
            Bem-vindo
          </h1>
          <p className="text-sm text-muted">
            Acesse para continuar seu estudo.
          </p>
        </div>

        <Suspense fallback={<div className="text-center text-muted">Carregando…</div>}>
          <LoginForm />
        </Suspense>

        <p className="text-center text-sm text-muted mt-8">
          Ainda não tem conta?{' '}
          <Link href="/auth/signup" className="text-primary hover:underline">
            Criar agora
          </Link>
        </p>

        <p className="text-center text-sm text-muted mt-4">
          Esqueceu a senha?{' '}
          <Link href="/auth/recover" className="text-primary hover:underline">
            Recuperar acesso
          </Link>
        </p>
      </div>
    </main>
  );
}
