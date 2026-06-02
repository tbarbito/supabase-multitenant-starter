// Gera tokens API + hash SHA-256.
// Padrão: prefixo `mn_sk_` identificável + 32 bytes (256 bits) hex = 64 chars.
// Total: 70 chars. Mesmo padrão Stripe/OpenAI/Resend.

import { randomBytes, createHash } from 'crypto';

const TOKEN_PREFIX = 'mn_sk_';

export function generateApiToken(): { plain: string; hash: string; prefix: string } {
  const bytes = randomBytes(32);
  const hex = bytes.toString('hex');
  const plain = `${TOKEN_PREFIX}${hex}`;
  return {
    plain,
    hash: hashApiToken(plain),
    // primeiros 12 chars (mn_sk_xxxxxx) — mostrável publicamente como "etiqueta"
    prefix: plain.slice(0, 12),
  };
}

export function hashApiToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function looksLikeApiToken(token: string): boolean {
  return token.startsWith(TOKEN_PREFIX) && token.length === TOKEN_PREFIX.length + 64;
}
