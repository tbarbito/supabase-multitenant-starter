'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function IngestForm() {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('');
  const [orderIndex, setOrderIndex] = useState(0);
  const [mode, setMode] = useState<'file' | 'paste'>('file');
  const [file, setFile] = useState<File | null>(null);
  const [pastedText, setPastedText] = useState('');
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResult(null);

    if (title.trim().length < 3) {
      setError('Título precisa ter ao menos 3 caracteres.');
      return;
    }
    if (mode === 'file' && !file) {
      setError('Selecione um arquivo PDF ou .txt.');
      return;
    }
    if (mode === 'paste' && pastedText.trim().length < 200) {
      setError('Cole pelo menos 200 caracteres de texto.');
      return;
    }

    setLoading(true);
    setProgress('Lendo conteúdo…');

    const fd = new FormData();
    fd.append('title', title.trim());
    if (topic.trim()) fd.append('topic', topic.trim());
    fd.append('order_index', String(orderIndex));
    if (mode === 'file' && file) fd.append('file', file);
    if (mode === 'paste') fd.append('text', pastedText.trim());

    setProgress('Sanitizando o conteúdo (paráfrase + remoção de referências)…');

    try {
      const res = await fetch('/api/admin/ingest', { method: 'POST', body: fd });
      const body = await res.json().catch(() => ({}));
      setLoading(false);
      setProgress(null);

      if (!res.ok) {
        if (res.status === 422 && body.detail?.matched) {
          setError(
            `O conteúdo ainda apresentou referências após a sanitização: ${body.detail.matched.join(', ')}. Tente revisar o material antes de subir.`,
          );
        } else {
          setError(body.detail ?? body.error ?? `Falha (${res.status})`);
        }
        return;
      }

      setResult(body);
      setTimeout(() => {
        router.push('/dashboard/lessons');
        router.refresh();
      }, 2500);
    } catch (err: any) {
      setLoading(false);
      setProgress(null);
      setError(err?.message ?? 'Falha desconhecida.');
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div className="bg-warning/8 border border-warning/25 rounded-lg px-5 py-4 text-sm text-warning">
        <p className="font-medium mb-1">⚖️ Como funciona</p>
        <p className="leading-relaxed">
          O conteúdo original é lido em memória, parafraseado pelo tutor (remove autores, livros, páginas, referências) e
          descartado em seguida. <strong>Nada do PDF original é persistido</strong> — só o texto sanitizado vira aula.
        </p>
      </div>

      <div>
        <label className="block text-xs font-medium text-muted uppercase tracking-wider mb-2">
          Título da aula
        </label>
        <input
          type="text"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Ex: A natureza do silêncio interior"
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
            placeholder="contemplação, discernimento…"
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
        <div className="flex gap-2 mb-3">
          <button
            type="button"
            onClick={() => setMode('file')}
            className={`px-4 py-2 rounded-md text-xs font-medium transition-colors ${
              mode === 'file'
                ? 'bg-primary text-background font-semibold'
                : 'bg-surface border border-subtle text-foreground hover:border-primary'
            }`}
          >
            📄 Arquivo (PDF ou texto)
          </button>
          <button
            type="button"
            onClick={() => setMode('paste')}
            className={`px-4 py-2 rounded-md text-xs font-medium transition-colors ${
              mode === 'paste'
                ? 'bg-primary text-background font-semibold'
                : 'bg-surface border border-subtle text-foreground hover:border-primary'
            }`}
          >
            ✏️ Colar texto
          </button>
        </div>

        {mode === 'file' ? (
          <input
            type="file"
            accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block w-full text-sm text-muted file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-medium file:bg-primary file:text-background file:font-semibold hover:file:bg-primary-hover file:cursor-pointer cursor-pointer"
          />
        ) : (
          <textarea
            value={pastedText}
            onChange={(e) => setPastedText(e.target.value)}
            rows={18}
            placeholder="Cole aqui o texto bruto do livro/anotação/material original. Pode ter citações de autores e páginas — o pipeline remove tudo isso na sanitização."
            className="w-full px-4 py-3 bg-surface border border-subtle rounded-md focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 transition-all font-serif text-[15px] leading-relaxed"
          />
        )}
        <p className="text-xs text-muted mt-2">
          Aceita PDF, .txt ou .md (até 25 MB). Texto colado: mínimo 200 caracteres.
        </p>
      </div>

      <div className="flex items-center gap-4 pt-2">
        <button
          type="submit"
          disabled={loading}
          className="px-6 py-3 bg-primary text-background font-semibold rounded-md hover:bg-primary-hover transition-colors text-sm font-medium disabled:opacity-50"
        >
          {loading ? 'Processando…' : 'Sanitizar e criar aula'}
        </button>
        {progress && <p className="text-sm text-muted italic">{progress}</p>}
        {error && <p className="text-sm text-danger">{error}</p>}
      </div>

      {result && (
        <div className="bg-success/10 border border-success/30 rounded-lg px-5 py-4 text-sm text-success">
          <p className="font-medium mb-1">✓ Aula criada!</p>
          <p className="leading-relaxed">
            {result.chunks} trechos indexados · {result.raw_chars.toLocaleString()} chars brutos → {result.sanitized_chars.toLocaleString()} chars sanitizados ·{' '}
            {result.tokens.in + result.tokens.out} tokens. Redirecionando…
          </p>
        </div>
      )}
    </form>
  );
}
