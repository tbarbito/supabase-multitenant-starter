// Endpoint público autenticado por API token: POST /api/v1/ask
//
// Headers:
//   Authorization: Bearer nat_live_xxx
//   Content-Type: application/json
//
// Body:
//   { "question": "...", "conversation_id": "uuid (optional)" }
//
// Response (200): { answer, conversation_id, language, matches, tokens, latency_ms }
// Errors:
//   401 missing_authorization | malformed_token | invalid_token
//   403 token_revoked
//   409 token_in_use_elsewhere
//   422 invalid_question
//   429 rate_limited | quota_exceeded
//   451 blocked_by_guard
//   500 internal

import { NextResponse, type NextRequest } from 'next/server';
import { randomUUID } from 'node:crypto';
import {
  validateAndLockToken,
  httpStatusForError,
  fingerprintOf,
} from '@/lib/api-tokens';
import { askNativosTutor } from '@/lib/tutor-nativos';
import { checkInput, BLOCK_MESSAGES } from '@/lib/guards/input-guard';
import { checkOutput } from '@/lib/guards/output-guard';
import { createServiceClient } from '@/lib/supabase/service';

export const runtime = 'nodejs';
export const maxDuration = 60;

// Timeout duro do handler, independente do que o SDK upstream esteja fazendo.
// Garante 504 explícito em vez de hang/timeout do edge proxy.
// IMPORTANTE: em `next dev` a 1ª request pra esse arquivo dispara compilação
// dos módulos (Anthropic SDK + OpenAI + Supabase + tutor) que pode levar
// 30-90s ANTES do handler começar. Esse timeout NÃO cobre o compile dev —
// pra produção, sempre use `next build && next start` (não `next dev`).
const HANDLER_TIMEOUT_MS = 28_000;

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(Object.assign(new Error(label), { name: 'AbortError' })), ms),
    ),
  ]);
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
};

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

function jsonResponse(data: unknown, status: number) {
  return NextResponse.json(data, { status, headers: CORS_HEADERS });
}

function getClientIp(req: NextRequest): string | null {
  const xff = req.headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0].trim();
  return req.headers.get('x-real-ip');
}

export async function POST(request: NextRequest) {
  const clientIp = getClientIp(request);
  const userAgent = request.headers.get('user-agent');
  const fingerprint = fingerprintOf(clientIp, userAgent);

  const validation = await validateAndLockToken(
    request.headers.get('authorization'),
    fingerprint,
  );
  if (!validation.ok) {
    return jsonResponse(
      { error: validation.error, detail: validation.detail },
      httpStatusForError(validation.error),
    );
  }
  const token = validation.token;

  let body: any = null;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'invalid_json' }, 422);
  }
  const question: string | undefined = body?.question?.trim();
  const conversation_id: string = body?.conversation_id ?? randomUUID();

  if (!question) {
    return jsonResponse({ error: 'missing_question' }, 422);
  }
  if (question.length < 2 || question.length > 2000) {
    return jsonResponse({ error: 'invalid_question_length', detail: 'Entre 2 e 2000 caracteres.' }, 422);
  }

  const service = createServiceClient();

  async function logCall(payload: Record<string, unknown>) {
    await service.from('api_calls').insert({
      token_id: token.id,
      company_id: token.company_id,
      conversation_id,
      question,
      client_ip: clientIp,
      client_ua: userAgent?.slice(0, 500),
      ...payload,
    });
  }

  // Input Guard (domínio Nativos — mais permissivo pra business/inner work)
  const inGuard = await checkInput(
    question,
    { company_id: token.company_id },
    'nativos',
  );
  if (!inGuard.allowed) {
    const message = BLOCK_MESSAGES[inGuard.category];
    await logCall({
      answer: message,
      guard_status: 'blocked_input',
      guard_reason: inGuard.reason,
      error_code: 'blocked_by_guard',
    });
    return jsonResponse(
      {
        error: 'blocked_by_guard',
        guard: { side: 'input', category: inGuard.category },
        answer: message,
        conversation_id,
      },
      451,
    );
  }

  // Tutor + RAG no corpus Nativos — envolto em Promise.race pra garantir
  // 504 explícito mesmo se Anthropic/OpenAI/Supabase hangar internamente.
  let tutorResult;
  try {
    tutorResult = await withTimeout(
      askNativosTutor(question),
      HANDLER_TIMEOUT_MS,
      'handler_timeout',
    );
  } catch (err: any) {
    const msg: string = err?.message ?? '';
    // Detecta timeout dos SDKs (Anthropic/OpenAI usam AbortError ou "timeout" no message)
    // ou o nosso Promise.race no handler (label 'handler_timeout').
    const isTimeout =
      err?.name === 'AbortError' ||
      err?.status === 408 ||
      msg === 'handler_timeout' ||
      /timed?\s?out|timeout|ETIMEDOUT/i.test(msg);
    const code = isTimeout ? 'timeout' : 'tutor_failed';
    await logCall({
      error_code: code,
      guard_reason: msg.slice(0, 500),
    });
    if (isTimeout) {
      return jsonResponse(
        { error: 'timeout', detail: 'Upstream LLM demorou demais. Tenta de novo.' },
        504,
      );
    }
    return jsonResponse({ error: 'internal', detail: msg }, 500);
  }

  // Output Guard (domínio Nativos — confia no cleaning do Samir, sem judge LLM)
  const outGuard = await checkOutput(
    tutorResult.answer,
    { company_id: token.company_id },
    'nativos',
  );

  const finalAnswer = outGuard.finalText;
  const guardStatus = outGuard.status;

  await logCall({
    answer: finalAnswer,
    language: tutorResult.language,
    guard_status: guardStatus,
    guard_reason: outGuard.reason ?? null,
    matches_count: tutorResult.matches.length,
    tokens_in: tutorResult.metrics.tokens_in,
    tokens_out: tutorResult.metrics.tokens_out,
    latency_ms: tutorResult.metrics.latency_ms,
  });

  if (guardStatus === 'blocked_output') {
    return jsonResponse(
      {
        error: 'blocked_by_guard',
        guard: { side: 'output', category: outGuard.category },
        answer: finalAnswer,
        conversation_id,
      },
      451,
    );
  }

  return jsonResponse(
    {
      answer: finalAnswer,
      conversation_id,
      language: tutorResult.language,
      matches: tutorResult.matches.map((m) => ({
        similarity: Number(m.similarity.toFixed(4)),
      })),
      tokens: {
        in: tutorResult.metrics.tokens_in,
        out: tutorResult.metrics.tokens_out,
      },
      latency_ms: tutorResult.metrics.latency_ms,
      rewritten: guardStatus === 'rewritten',
      quota: token.monthly_quota
        ? { used: token.monthly_usage, limit: token.monthly_quota }
        : undefined,
    },
    200,
  );
}
