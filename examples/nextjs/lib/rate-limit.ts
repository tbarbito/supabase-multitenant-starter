// Rate limit simples em memória (process-local).
// Suficiente pra MVP single-instance. Em produção multi-instance, migrar pra Redis.
//
// Janela deslizante: contabiliza requests nos últimos `windowMs`.

type Window = { ts: number; count: number };
const buckets = new Map<string, Window[]>();

export type RateLimitResult = {
  ok: boolean;
  remaining: number;
  resetMs: number;
};

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): RateLimitResult {
  const now = Date.now();
  const list = buckets.get(key) ?? [];
  const fresh = list.filter((w) => now - w.ts < windowMs);
  const total = fresh.reduce((acc, w) => acc + w.count, 0);

  if (total >= limit) {
    const oldest = fresh[0]?.ts ?? now;
    return { ok: false, remaining: 0, resetMs: windowMs - (now - oldest) };
  }

  // Agrupa por segundo pra reduzir crescimento da lista
  const last = fresh[fresh.length - 1];
  if (last && now - last.ts < 1000) {
    last.count++;
  } else {
    fresh.push({ ts: now, count: 1 });
  }
  buckets.set(key, fresh);

  return { ok: true, remaining: limit - total - 1, resetMs: 0 };
}

// Limpeza periódica (não-bloqueante)
if (typeof setInterval !== 'undefined') {
  setInterval(() => {
    const now = Date.now();
    for (const [key, list] of buckets.entries()) {
      const fresh = list.filter((w) => now - w.ts < 60 * 60 * 1000);
      if (fresh.length === 0) buckets.delete(key);
      else buckets.set(key, fresh);
    }
  }, 10 * 60 * 1000).unref?.();
}
