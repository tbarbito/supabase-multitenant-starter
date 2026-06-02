import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { ChatWindow } from '@/components/chat-window';

export default async function ChatPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/auth/login');

  return (
    <main className="min-h-screen px-6 py-8 max-w-3xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <Link href="/dashboard" className="text-sm text-muted hover:text-primary transition-colors">
          ← Voltar
        </Link>
        <p className="text-[11px] tracking-[0.4em] text-muted uppercase">
          · nativos ·
        </p>
        <div className="w-12" />
      </div>

      <div className="text-center mb-8">
        <h1 className="font-serif text-3xl font-normal text-foreground">
          Tutor de estudo
        </h1>
      </div>

      <ChatWindow />
    </main>
  );
}
