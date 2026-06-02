'use client';

import { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

type Message = {
  role: 'user' | 'assistant';
  content: string;
  metrics?: { tokens_in: number; tokens_out: number; latency_ms: number };
  matches?: { chunk_index: number; similarity: number }[];
  blocked?: boolean;
  rewritten?: boolean;
  guardCategory?: string;
};

type SSEEvent =
  | { event: 'matches'; data: { matches: { chunk_index: number }[] } }
  | { event: 'delta'; data: { text: string } }
  | {
      event: 'final';
      data: {
        session_id: string;
        answer: string;
        matches: { chunk_index: number; similarity: number }[];
        metrics: { tokens_in: number; tokens_out: number; latency_ms: number };
        blocked?: boolean;
        rewritten?: boolean;
        replaced?: boolean;
        guard?: { side: string; category?: string };
      };
    }
  | { event: 'error'; data: { message: string } };

function parseSSE(buffer: string): { events: SSEEvent[]; rest: string } {
  const events: SSEEvent[] = [];
  const lines = buffer.split(/\n\n/);
  const rest = lines.pop() ?? '';
  for (const block of lines) {
    if (!block.trim()) continue;
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (dataLines.length === 0) continue;
    try {
      const data = JSON.parse(dataLines.join('\n'));
      events.push({ event: eventName as any, data });
    } catch {}
  }
  return { events, rest };
}

export function ChatWindow() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const question = input.trim();
    if (!question || loading) return;

    setError(null);
    setInput('');
    setMessages((prev) => [
      ...prev,
      { role: 'user', content: question },
      { role: 'assistant', content: '' },
    ]);
    setLoading(true);

    try {
      const res = await fetch('/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, session_id: sessionId }),
      });

      if (!res.ok || !res.body) {
        const text = await res.text().catch(() => '');
        throw new Error(text || `falha (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const { events, rest } = parseSSE(buffer);
        buffer = rest;

        for (const ev of events) {
          if (ev.event === 'delta') {
            setMessages((prev) => {
              const last = prev[prev.length - 1];
              if (!last || last.role !== 'assistant') return prev;
              const updated = { ...last, content: last.content + ev.data.text };
              return [...prev.slice(0, -1), updated];
            });
          } else if (ev.event === 'final') {
            setSessionId(ev.data.session_id);
            setMessages((prev) => {
              const last = prev[prev.length - 1];
              if (!last || last.role !== 'assistant') return prev;
              const updated: Message = {
                role: 'assistant',
                content: ev.data.answer,
                metrics: ev.data.metrics,
                matches: ev.data.matches,
                blocked: ev.data.blocked === true,
                rewritten: ev.data.rewritten === true,
                guardCategory: ev.data.guard?.category,
              };
              return [...prev.slice(0, -1), updated];
            });
          } else if (ev.event === 'error') {
            throw new Error(ev.data.message);
          }
        }
      }
    } catch (err: any) {
      setError(err?.message ?? 'Falha ao falar com o tutor.');
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.role === 'assistant' && last.content === '') {
          return prev.slice(0, -1);
        }
        return prev;
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col h-[70vh] max-h-[70vh]">
      <div className="flex-1 overflow-y-auto space-y-6 pb-4">
        {messages.length === 0 && !loading && (
          <div className="text-center py-16">
            <p className="font-serif italic text-muted">
              Faça uma pergunta sobre o que está estudando.
            </p>
          </div>
        )}

        {messages.map((m, i) => {
          const isUser = m.role === 'user';
          const isBlocked = m.blocked === true;
          const isStreaming = !isUser && m.content && !m.metrics && i === messages.length - 1 && loading;
          const bubbleClass = isUser
            ? 'max-w-[80%] bg-primary text-background font-medium rounded-lg px-4 py-3'
            : isBlocked
            ? 'max-w-[85%] bg-warning/8 border border-warning/25 rounded-lg px-5 py-4'
            : 'max-w-[85%] bg-surface border border-subtle rounded-lg px-5 py-4';

          // Skip rendering empty assistant placeholder until first delta
          if (!isUser && m.content === '' && !m.metrics) {
            if (loading && i === messages.length - 1) {
              return (
                <div key={i} className="flex justify-start">
                  <div className="bg-surface border border-subtle rounded-lg px-5 py-4">
                    <p className="text-muted italic font-serif text-[15px]">pensando…</p>
                  </div>
                </div>
              );
            }
            return null;
          }

          return (
            <div key={i} className={isUser ? 'flex justify-end' : 'flex justify-start'}>
              <div className={bubbleClass}>
                {isUser ? (
                  <p className="whitespace-pre-wrap leading-relaxed text-[15px]">{m.content}</p>
                ) : isBlocked ? (
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-warning mb-2">
                      redirecionamento gentil
                    </p>
                    <p className="text-[15px] leading-relaxed text-foreground">{m.content}</p>
                  </div>
                ) : (
                  <div className="prose-tutor text-[15px] leading-relaxed text-foreground">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
                    {isStreaming && (
                      <span className="inline-block w-[2px] h-[1em] bg-primary/60 align-middle ml-0.5 animate-pulse" />
                    )}
                  </div>
                )}
                {!isUser && !isBlocked && m.metrics && (
                  <p className="text-[11px] text-muted mt-3 pt-3 border-t border-subtle flex items-center gap-2 flex-wrap">
                    <span>
                      {m.matches?.length ?? 0} trechos · {m.metrics.tokens_in}+{m.metrics.tokens_out} tok ·{' '}
                      {(m.metrics.latency_ms / 1000).toFixed(1)}s
                    </span>
                    {m.rewritten && (
                      <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/30 text-[10px] uppercase tracking-wider">
                        reformulado
                      </span>
                    )}
                  </p>
                )}
              </div>
            </div>
          );
        })}

        <div ref={scrollRef} />
      </div>

      {error && <p className="text-sm text-danger text-center mb-2">{error}</p>}

      <form onSubmit={onSubmit} className="flex gap-3 pt-4 border-t border-subtle">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={loading}
          placeholder="Sua pergunta…"
          autoFocus
          className="flex-1 px-4 py-3 bg-surface border border-subtle rounded-md focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 transition-all"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="px-6 py-3 bg-primary text-background font-medium rounded-md hover:bg-primary-hover transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Perguntar
        </button>
      </form>
    </div>
  );
}
