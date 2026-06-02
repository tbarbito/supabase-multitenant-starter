// Chunker simples por número aproximado de tokens.
// Aproxima 1 token ≈ 4 chars (heurística OpenAI pra português).
// Quebra preferencialmente em parágrafo > frase > palavra.

const CHARS_PER_TOKEN = 4;

export type ChunkOptions = {
  maxTokens?: number;   // ~500 default
  overlapTokens?: number; // ~50 default
};

export function chunkText(text: string, opts: ChunkOptions = {}): string[] {
  const maxChars = (opts.maxTokens ?? 500) * CHARS_PER_TOKEN;
  const overlapChars = (opts.overlapTokens ?? 50) * CHARS_PER_TOKEN;

  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (normalized.length === 0) return [];
  if (normalized.length <= maxChars) return [normalized];

  // Tenta quebrar por parágrafos primeiro
  const paragraphs = normalized.split(/\n\n+/).map((p) => p.trim()).filter(Boolean);

  const chunks: string[] = [];
  let current = '';

  for (const para of paragraphs) {
    if (para.length > maxChars) {
      // Parágrafo gigante: corta por frase
      if (current) {
        chunks.push(current.trim());
        current = '';
      }
      const sentences = para.split(/(?<=[.!?])\s+/).filter(Boolean);
      for (const sentence of sentences) {
        if (sentence.length > maxChars) {
          // Frase enorme — fallback: corte bruto
          for (let i = 0; i < sentence.length; i += maxChars - overlapChars) {
            chunks.push(sentence.slice(i, i + maxChars).trim());
          }
        } else if ((current + ' ' + sentence).length > maxChars) {
          chunks.push(current.trim());
          current = sentence;
        } else {
          current = current ? current + ' ' + sentence : sentence;
        }
      }
    } else if ((current + '\n\n' + para).length > maxChars) {
      chunks.push(current.trim());
      current = para;
    } else {
      current = current ? current + '\n\n' + para : para;
    }
  }

  if (current.trim()) chunks.push(current.trim());

  // Adiciona overlap pegando a tail do chunk anterior
  if (overlapChars > 0 && chunks.length > 1) {
    return chunks.map((chunk, i) => {
      if (i === 0) return chunk;
      const prev = chunks[i - 1];
      const tail = prev.slice(-overlapChars);
      return tail + ' ' + chunk;
    });
  }

  return chunks;
}
