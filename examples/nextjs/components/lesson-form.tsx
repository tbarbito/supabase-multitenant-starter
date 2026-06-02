'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

type LessonInput = {
  id?: string;
  title: string;
  topic: string;
  order_index: number;
  content: string;
};

type Props = {
  companyId: string;
  userId: string;
  initial?: LessonInput;
};

export function LessonForm({ companyId, userId, initial }: Props) {
  const router = useRouter();
  const [title, setTitle] = useState(initial?.title ?? '');
  const [topic, setTopic] = useState(initial?.topic ?? '');
  const [orderIndex, setOrderIndex] = useState(initial?.order_index ?? 0);
  const [content, setContent] = useState(initial?.content ?? '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isEdit = !!initial?.id;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (title.trim().length < 3) {
      setError('Título precisa ter ao menos 3 caracteres.');
      return;
    }
    if (content.trim().length < 50) {
      setError('Conteúdo muito curto (mínimo 50 caracteres).');
      return;
    }

    setLoading(true);
    const supabase = createClient();
    const payload = {
      title: title.trim(),
      topic: topic.trim() || null,
      order_index: orderIndex,
      content: content.trim(),
    };

    let lessonId = initial?.id;
    if (isEdit) {
      const { error: updErr } = await supabase.from('lessons').update(payload).eq('id', initial!.id!);
      if (updErr) {
        setError(updErr.message);
        setLoading(false);
        return;
      }
    } else {
      const { data, error: insErr } = await supabase
        .from('lessons')
        .insert({ ...payload, company_id: companyId, created_by: userId })
        .select('id')
        .single();
      if (insErr || !data) {
        setError(insErr?.message ?? 'Erro ao criar aula');
        setLoading(false);
        return;
      }
      lessonId = data.id;
    }

    // Reindexa automaticamente (gera chunks + embeddings)
    if (lessonId) {
      const res = await fetch(`/api/admin/lessons/${lessonId}/reindex`, { method: 'POST' });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(`Aula salva, mas falhou ao indexar: ${body.detail ?? body.error ?? res.statusText}`);
        setLoading(false);
        return;
      }
    }

    setLoading(false);
    router.push('/dashboard/lessons');
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div>
        <label className="block text-xs font-medium text-muted uppercase tracking-wider mb-2">
          Título
        </label>
        <input
          type="text"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="w-full px-4 py-3 bg-surface border border-subtle rounded-md focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 transition-all"
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-medium text-muted uppercase tracking-wider mb-2">
            Tópico (opcional)
          </label>
          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Ex: contemplação, discernimento…"
            className="w-full px-4 py-3 bg-surface border border-subtle rounded-md focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 transition-all"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-muted uppercase tracking-wider mb-2">
            Ordem
          </label>
          <input
            type="number"
            value={orderIndex}
            onChange={(e) => setOrderIndex(parseInt(e.target.value) || 0)}
            min={0}
            className="w-full px-4 py-3 bg-surface border border-subtle rounded-md focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 transition-all"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-muted uppercase tracking-wider mb-2">
          Conteúdo da aula
        </label>
        <textarea
          required
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={18}
          placeholder="Cole aqui o conteúdo da aula já sanitizado, sem citações de livros/autores/páginas."
          className="w-full px-4 py-3 bg-surface border border-subtle rounded-md focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 transition-all font-serif text-[15px] leading-relaxed"
        />
        <p className="text-xs text-muted mt-2">
          Ao salvar, geramos automaticamente os trechos indexados (chunks + embeddings) que o tutor usa pra responder.
        </p>
      </div>

      <div className="flex items-center justify-between pt-2">
        <button
          type="submit"
          disabled={loading}
          className="px-6 py-3 bg-primary text-background font-semibold rounded-md hover:bg-primary-hover transition-colors text-sm font-medium disabled:opacity-50"
        >
          {loading ? 'Salvando…' : isEdit ? 'Salvar alterações' : 'Criar aula'}
        </button>
        {error && <p className="text-sm text-danger">{error}</p>}
      </div>
    </form>
  );
}
