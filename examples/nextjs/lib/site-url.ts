// Retorna a URL base canônica do site, com prioridade pro NEXT_PUBLIC_SITE_URL
// (configurado no .env). Cai pro location.origin só em dev quando a env não está setada.
// Evita o bug de emails saírem com http://localhost:3000 quando o user faz
// recover/signup acessando via tunnel mas com a aba local aberta.
export function getSiteUrl(): string {
  const fromEnv = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (fromEnv && !fromEnv.includes('localhost')) return fromEnv.replace(/\/$/, '');
  if (typeof window !== 'undefined') return window.location.origin;
  return fromEnv ?? 'http://localhost:3000';
}
