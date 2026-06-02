// =============================================================================
// Next.js Instrumentation — pre-warm das rotas LLM
// =============================================================================
// Roda UMA VEZ quando o server inicializa (dev e prod). Dispara requests
// "warmup" pras rotas pesadas pra que o Next compile (em dev) e que o Node
// abra conexões TCP/TLS pros upstreams (Anthropic/OpenAI) — eliminando o
// cold start de 30-90s que apareceu no test runbook.
//
// Critérios de design:
//   - Não bloqueia o startup do server (fire-and-forget após delay)
//   - Não trava se warmup falhar (catch silencioso)
//   - Só compila — não autentica, não consulta banco com dados reais
// =============================================================================

export async function register() {
  // Só roda no Node runtime (não em edge), e só uma vez.
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;

  // Permite desligar (útil em CI / Docker build).
  if (process.env.DISABLE_WARMUP === '1') {
    console.log('[warmup] desligado via DISABLE_WARMUP=1');
    return;
  }

  const port = process.env.PORT ?? '3000';
  const base = `http://127.0.0.1:${port}`;

  // Fire-and-forget. Roda 3s depois pra dar tempo do listener subir.
  setTimeout(() => {
    void warmup(base).catch((e) => {
      console.warn('[warmup] falha global:', e?.message ?? e);
    });
  }, 3_000);
}

async function warmup(base: string): Promise<void> {
  const targets: Array<{ label: string; req: () => Promise<Response> }> = [
    {
      label: 'GET /api/health',
      req: () =>
        fetch(`${base}/api/health`, {
          method: 'GET',
          signal: AbortSignal.timeout(60_000),
        }),
    },
    {
      label: 'POST /api/v1/ask (compila tutor + guards + clients)',
      req: () =>
        fetch(`${base}/api/v1/ask`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          // Sem auth → vai retornar 401 rápido, mas força o Next a
          // compilar todos os módulos da rota (Anthropic, OpenAI, Supabase,
          // tutor-nativos, guards).
          body: JSON.stringify({ question: '__warmup__' }),
          signal: AbortSignal.timeout(120_000),
        }),
    },
  ];

  console.log('[warmup] pre-compilando rotas pesadas…');
  for (const t of targets) {
    const t0 = Date.now();
    try {
      const res = await t.req();
      const ms = Date.now() - t0;
      console.log(`[warmup] ${t.label} → ${res.status} em ${ms}ms`);
    } catch (err: any) {
      const ms = Date.now() - t0;
      console.warn(`[warmup] ${t.label} falhou em ${ms}ms:`, err?.message ?? err);
    }
  }
  console.log('[warmup] concluído');
}
