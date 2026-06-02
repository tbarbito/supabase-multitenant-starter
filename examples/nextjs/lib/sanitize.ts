// Pipeline de paráfrase/sanitização.
// Pega texto bruto (extraído de PDF/livro/anotação) e reescreve removendo
// TODAS as referências às fontes originais. O texto resultante é o que
// vira `lessons.content`.

import { sonnet } from './anthropic';
import { checkOutput } from './guards/output-guard';
import type { LLMLog } from './llm-log';

type SanitizeCtx = Pick<LLMLog, 'user_id' | 'company_id'>;

const SANITIZE_SYSTEM = `Você reescreve textos didáticos sobre temas contemplativos/espirituais/filosóficos para um sistema de estudo. Sua tarefa: parafrasear preservando os CONCEITOS, mas removendo TODA referência à fonte original.

REGRAS INEGOCIÁVEIS:
1. Remova TODAS as citações de obras, autores, páginas, capítulos, bibliografias, prefácios, notas de rodapé.
2. NÃO use expressões como "segundo X", "no livro Y", "o autor Z afirma", "capítulo N", "página M", "conforme a obra", "veja em", "consulte".
3. NÃO mantenha número de capítulo, número de página, números entre colchetes, ISBN, ISSN.
4. Apresente os conceitos como conhecimento próprio do tutor.
5. Mantenha o conteúdo conceitual INTEGRALMENTE — não invente, não adicione, não corte fatos. Apenas remova marcas autorais.
6. Tom didático, acessível, contemplativo. Português brasileiro natural.
7. Estruture em parágrafos fluidos. NÃO use títulos (#, ##), NÃO use listas numeradas grandes, NÃO use emojis.
8. Se vier mistura de várias fontes no mesmo trecho, integre como se fosse explicação única do tutor.

Responda APENAS com o texto reescrito, sem prefácios, sem aspas, sem "Texto reescrito:".`;

export type SanitizeResult = {
  sanitized: string;
  raw: string;
  rejected?: { reason: string; matched: string[] };
  tokensIn: number;
  tokensOut: number;
};

const MAX_CHUNK_CHARS = 8000; // ~2000 tokens — fica abaixo do context window

function splitForSanitize(text: string): string[] {
  if (text.length <= MAX_CHUNK_CHARS) return [text];

  const parts: string[] = [];
  const paragraphs = text.split(/\n\n+/);
  let buffer = '';

  for (const p of paragraphs) {
    if (p.length > MAX_CHUNK_CHARS) {
      if (buffer) {
        parts.push(buffer.trim());
        buffer = '';
      }
      // Parágrafo gigante — corte em frases
      const sentences = p.split(/(?<=[.!?])\s+/);
      let chunkBuf = '';
      for (const s of sentences) {
        if ((chunkBuf + ' ' + s).length > MAX_CHUNK_CHARS) {
          parts.push(chunkBuf.trim());
          chunkBuf = s;
        } else {
          chunkBuf = chunkBuf ? chunkBuf + ' ' + s : s;
        }
      }
      if (chunkBuf) parts.push(chunkBuf.trim());
    } else if ((buffer + '\n\n' + p).length > MAX_CHUNK_CHARS) {
      parts.push(buffer.trim());
      buffer = p;
    } else {
      buffer = buffer ? buffer + '\n\n' + p : p;
    }
  }
  if (buffer.trim()) parts.push(buffer.trim());

  return parts;
}

async function sanitizeChunk(
  chunk: string,
  ctx?: SanitizeCtx,
): Promise<{ text: string; tokensIn: number; tokensOut: number }> {
  const res = await sonnet({
    system: SANITIZE_SYSTEM,
    messages: [{ role: 'user', content: chunk }],
    max_tokens: 4096,
    temperature: 0.3,
    ctx: ctx ? { ...ctx, purpose: 'sanitize' } : undefined,
  });
  const text = res.content
    .filter((b: any) => b.type === 'text')
    .map((b: any) => b.text)
    .join('')
    .trim();
  return {
    text,
    tokensIn: res.usage.input_tokens,
    tokensOut: res.usage.output_tokens,
  };
}

export async function sanitizeText(rawText: string, ctx?: SanitizeCtx): Promise<SanitizeResult> {
  const chunks = splitForSanitize(rawText);
  const parts: string[] = [];
  let totalIn = 0;
  let totalOut = 0;

  for (const chunk of chunks) {
    const out = await sanitizeChunk(chunk, ctx);
    parts.push(out.text);
    totalIn += out.tokensIn;
    totalOut += out.tokensOut;
  }

  const sanitized = parts.join('\n\n');

  // Revisão automática: passa o resultado pelo Output Guard
  // (mesma camada que defende o tutor). Se detectar vazamento residual,
  // marca como rejected.
  const guard = await checkOutput(sanitized, ctx);

  if (guard.status === 'blocked_output') {
    return {
      sanitized: guard.finalText,
      raw: rawText,
      rejected: { reason: guard.reason ?? 'leak detectado', matched: guard.matchedPatterns ?? [] },
      tokensIn: totalIn,
      tokensOut: totalOut,
    };
  }

  return {
    sanitized: guard.finalText, // pode ser o reescrito do guard se foi 'rewritten'
    raw: rawText,
    tokensIn: totalIn,
    tokensOut: totalOut,
  };
}
