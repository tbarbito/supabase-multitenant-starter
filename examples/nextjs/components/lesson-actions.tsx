'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';

type Props = {
  lessonId: string;
  isPublished: boolean;
  hasChunks: boolean;
  canDelete: boolean;
};

export function LessonActions({ lessonId, isPublished, hasChunks, canDelete }: Props) {
  const router = useRouter();
  const [loading, setLoading] = useState<string | null>(null);
  const supabase = createClient();

  async function togglePublish() {
    if (!isPublished && !hasChunks) {
      if (!confirm('Esta aula ainda não tem embeddings (trechos indexados). O tutor não vai conseguir responder usando ela. Publicar mesmo assim?')) {
        return;
      }
    }
    setLoading('publish');
    const { error } = await supabase
      .from('lessons')
      .update({
        published_at: isPublished ? null : new Date().toISOString(),
      })
      .eq('id', lessonId);
    setLoading(null);
    if (error) {
      alert('Erro: ' + error.message);
      return;
    }
    router.refresh();
  }

  async function reindex() {
    if (!confirm('Gerar/atualizar trechos e embeddings dessa aula? Pode levar alguns segundos e consumir tokens.')) return;
    setLoading('reindex');
    const res = await fetch(`/api/admin/lessons/${lessonId}/reindex`, { method: 'POST' });
    const body = await res.json().catch(() => ({}));
    setLoading(null);
    if (!res.ok) {
      alert('Erro: ' + (body.detail ?? body.error ?? res.statusText));
      return;
    }
    alert(`Reindexado. ${body.chunks} trechos gerados.`);
    router.refresh();
  }

  async function remove() {
    if (!confirm('Remover esta aula? Não dá pra desfazer pela UI.')) return;
    setLoading('remove');
    const { error } = await supabase.from('lessons').delete().eq('id', lessonId);
    setLoading(null);
    if (error) {
      alert('Erro: ' + error.message);
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex items-center gap-2">
      <button
        onClick={togglePublish}
        disabled={loading !== null}
        className={`px-3 py-1 rounded text-xs font-medium transition-colors disabled:opacity-50 ${
          isPublished
            ? 'bg-warning/10 text-warning hover:bg-warning/20 border border-warning/30'
            : 'bg-success/10 text-success hover:bg-success/20 border border-success/30'
        }`}
      >
        {loading === 'publish' ? '…' : isPublished ? 'Despublicar' : 'Publicar'}
      </button>
      <button
        onClick={reindex}
        disabled={loading !== null}
        className="px-3 py-1 rounded text-xs font-medium bg-primary/10 text-primary hover:bg-primary/20 border border-primary/30 transition-colors disabled:opacity-50"
      >
        {loading === 'reindex' ? '…' : 'Reindexar'}
      </button>
      <Link
        href={`/dashboard/lessons/${lessonId}/edit`}
        className="px-3 py-1 rounded text-xs font-medium border border-subtle text-foreground hover:border-primary hover:text-primary transition-colors"
      >
        Editar
      </Link>
      {canDelete && (
        <button
          onClick={remove}
          disabled={loading !== null}
          className="px-3 py-1 rounded text-xs font-medium text-danger hover:bg-danger/10 transition-colors disabled:opacity-50"
        >
          {loading === 'remove' ? '…' : 'Remover'}
        </button>
      )}
    </div>
  );
}
