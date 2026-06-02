import { type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import { askTutorStream, type StreamEvent, type TutorMatch } from '@/lib/tutor';
import { checkInput, BLOCK_MESSAGES } from '@/lib/guards/input-guard';
import { checkOutput } from '@/lib/guards/output-guard';
import { checkRateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';

type SSEEvent =
  | { event: 'matches'; matches: TutorMatch[] }
  | { event: 'delta'; text: string }
  | {
      event: 'final';
      session_id: string;
      answer: string;
      matches: { chunk_index: number; similarity: number }[];
      metrics: { tokens_in: number; tokens_out: number; latency_ms: number };
      blocked?: boolean;
      rewritten?: boolean;
      replaced?: boolean;
      guard?: { side: 'input' | 'output'; category?: string; detection?: string };
    }
  | { event: 'error'; message: string };

function encodeSSE(payload: SSEEvent): string {
  const { event, ...data } = payload;
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new Response('unauthorized', { status: 401 });

  // Rate limit: 20 perguntas por 5 min por usuário
  const rl = checkRateLimit(`ask:${user.id}`, 20, 5 * 60 * 1000);
  if (!rl.ok) {
    return new Response(
      JSON.stringify({
        error: 'rate_limited',
        detail: `Espere ${Math.ceil(rl.resetMs / 1000)}s antes da próxima pergunta.`,
      }),
      { status: 429, headers: { 'Content-Type': 'application/json' } },
    );
  }

  const body = await request.json().catch(() => null);
  const question: string | undefined = body?.question?.trim();
  let sessionId: string | undefined = body?.session_id;

  if (!question) return new Response('missing_question', { status: 400 });
  if (question.length > 2000) return new Response('question_too_long', { status: 400 });

  const appMeta = (user.app_metadata ?? {}) as {
    active_company_id?: string;
    memberships?: { company_id: string; role: string }[];
  };
  let companyId: string | undefined = appMeta.active_company_id ?? appMeta.memberships?.[0]?.company_id;

  if (!companyId) {
    const { data: m } = await supabase
      .from('memberships')
      .select('company_id')
      .eq('user_id', user.id)
      .limit(1)
      .maybeSingle();
    companyId = m?.company_id;
  }
  if (!companyId) return new Response('no_active_company', { status: 400 });

  const service = createServiceClient();

  if (!sessionId) {
    const { data: newSession, error } = await supabase
      .from('chat_sessions')
      .insert({ user_id: user.id, company_id: companyId })
      .select('id')
      .single();
    if (error || !newSession) return new Response('session_create_failed', { status: 500 });
    sessionId = newSession.id;
  }

  // Input Guard antes de qualquer LLM call
  const inGuard = await checkInput(question, {
    user_id: user.id,
    company_id: companyId,
    session_id: sessionId,
  });

  await service.from('chat_messages').insert({
    session_id: sessionId,
    role: 'user',
    content: question,
    guard_status: inGuard.allowed ? 'passed' : 'blocked_input',
    guard_reason: inGuard.allowed ? null : inGuard.reason,
  });

  const encoder = new TextEncoder();

  if (!inGuard.allowed) {
    await service.from('guard_incidents').insert({
      user_id: user.id,
      session_id: sessionId,
      company_id: companyId,
      guard_side: 'input',
      detection: inGuard.detection,
      category: inGuard.category,
      input_text: question,
      details: { reason: inGuard.reason, raw: inGuard.raw ?? null },
    });

    const blockMessage = BLOCK_MESSAGES[inGuard.category];

    await service.from('chat_messages').insert({
      session_id: sessionId,
      role: 'assistant',
      content: blockMessage,
      guard_status: 'blocked_input',
      guard_reason: inGuard.reason,
    });

    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            encodeSSE({
              event: 'final',
              session_id: sessionId!,
              answer: blockMessage,
              matches: [],
              metrics: { tokens_in: 0, tokens_out: 0, latency_ms: 0 },
              blocked: true,
              guard: { side: 'input', category: inGuard.category },
            }),
          ),
        );
        controller.close();
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      },
    });
  }

  // Streaming real do tutor + Output Guard buffered no final
  const stream = new ReadableStream({
    async start(controller) {
      let bufferedAnswer = '';
      let matchesPayload: TutorMatch[] = [];
      let metrics = { tokens_in: 0, tokens_out: 0, latency_ms: 0 };

      const tutorCtx = {
        user_id: user.id,
        company_id: companyId!,
        session_id: sessionId!,
      };
      try {
        for await (const ev of askTutorStream(supabase, question, companyId!, tutorCtx)) {
          if (ev.type === 'matches') {
            matchesPayload = ev.matches;
            controller.enqueue(encoder.encode(encodeSSE({ event: 'matches', matches: ev.matches })));
          } else if (ev.type === 'delta') {
            bufferedAnswer += ev.text;
            controller.enqueue(encoder.encode(encodeSSE({ event: 'delta', text: ev.text })));
          } else if (ev.type === 'final') {
            metrics = ev.metrics;
          }
        }

        const outGuard = await checkOutput(bufferedAnswer, tutorCtx);

        if (outGuard.status !== 'passed') {
          await service.from('guard_incidents').insert({
            user_id: user.id,
            session_id: sessionId!,
            company_id: companyId!,
            guard_side: 'output',
            detection: outGuard.detection ?? 'llm_judge',
            category: outGuard.category ?? 'leak_reference',
            input_text: question,
            output_text: bufferedAnswer,
            details: {
              reason: outGuard.reason,
              matched: outGuard.matchedPatterns ?? [],
              status: outGuard.status,
              raw: outGuard.raw ?? null,
            },
          });
        }

        await service.from('chat_messages').insert({
          session_id: sessionId!,
          role: 'assistant',
          content: outGuard.finalText,
          guard_status: outGuard.status,
          guard_reason: outGuard.reason ?? null,
          tokens_in: metrics.tokens_in,
          tokens_out: metrics.tokens_out,
          latency_ms: metrics.latency_ms,
        });

        controller.enqueue(
          encoder.encode(
            encodeSSE({
              event: 'final',
              session_id: sessionId!,
              answer: outGuard.finalText,
              matches: matchesPayload.map((m) => ({
                chunk_index: m.chunk_index,
                similarity: Number(m.similarity.toFixed(4)),
              })),
              metrics,
              blocked: outGuard.status === 'blocked_output',
              rewritten: outGuard.status === 'rewritten',
              replaced: outGuard.status !== 'passed',
              guard:
                outGuard.status !== 'passed'
                  ? { side: 'output', category: outGuard.category, detection: outGuard.detection }
                  : undefined,
            }),
          ),
        );
      } catch (err: any) {
        await service.from('chat_messages').insert({
          session_id: sessionId!,
          role: 'assistant',
          content: '[erro interno]',
          guard_status: 'blocked_output',
          guard_reason: err?.message?.slice(0, 200),
        });
        controller.enqueue(
          encoder.encode(
            encodeSSE({ event: 'error', message: err?.message ?? 'Falha no tutor.' }),
          ),
        );
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
