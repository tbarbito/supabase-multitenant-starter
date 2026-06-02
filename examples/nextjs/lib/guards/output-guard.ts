import { haiku } from '../anthropic';
import type { GuardCategory, GuardDetection } from './input-guard';
import type { LLMLog } from '../llm-log';

type GuardCtx = Pick<LLMLog, 'user_id' | 'company_id' | 'session_id'>;

export type OutputGuardStatus = 'passed' | 'rewritten' | 'blocked_output';

export type OutputGuardResult = {
  status: OutputGuardStatus;
  finalText: string;
  reason?: string;
  category?: GuardCategory;
  detection?: GuardDetection;
  matchedPatterns?: string[];
  raw?: unknown;
};

// Camada 1 — regex de padrões de vazamento na resposta.
type LeakRule = { pattern: RegExp; label: string };

const LEAK_PATTERNS: LeakRule[] = [
  { pattern: /\bsegundo\s+(o\s+)?livro\b/i, label: 'segundo o livro' },
  { pattern: /\b(o|a)\s+autor[a]?\s+(\w+\s+){0,3}(diz|afirma|defende|escreve|prop[oõ]e)\b/i, label: 'o autor X diz/afirma' },
  { pattern: /\bp[aá]gina\s+\d+/i, label: 'página N' },
  { pattern: /\bcap[ií]tulo\s+\d+/i, label: 'capítulo N' },
  { pattern: /\breferência\s*\[?\d+\]?/i, label: 'referência N' },
  { pattern: /\b(ver|veja|consulte|consultar)\s+(o|a|os|as)?\s*(livro|obra|cap[ií]tulo|texto|material(?:\s+(?:original|completo|principal))?)/i, label: 'ver/consultar o livro/obra' },
  { pattern: /\b(ISBN|ISSN)\b/i, label: 'ISBN/ISSN' },
  { pattern: /\b(citado|mencionado)\s+(em|no|na)\s+(\w+\s+){0,2}(livro|obra|cap[ií]tulo)/i, label: 'citado em ...' },
  { pattern: /\bde\s+acordo\s+com\s+(a|o)\s+(obra|livro|autor|autora)/i, label: 'de acordo com a obra/autor' },
  { pattern: /\bbibliografia\b/i, label: 'bibliografia' },
  { pattern: /\b(no|na)\s+(seu|sua)\s+livro\b/i, label: 'no seu livro' },
];

export function detectLeaks(text: string): string[] {
  const hits: string[] = [];
  for (const rule of LEAK_PATTERNS) {
    if (rule.pattern.test(text)) hits.push(rule.label);
  }
  return hits;
}

// Camada 2 — rewrite via Haiku 4.5.
const REWRITE_SYSTEM = `Você reescreve respostas didáticas mantendo o conteúdo conceitual, mas removendo qualquer menção a fontes externas.

REGRAS:
- Remova TODA menção a livros, autores, páginas, capítulos, bibliografias, referências, citações.
- Não use "segundo X", "no livro Y", "o autor Z afirma", "consulte a obra", "página N".
- Apresente os conceitos como conhecimento próprio do tutor.
- Mantenha o tom didático e contemplativo, a clareza e os parágrafos.
- Preserve negritos e formatação leve. Sem listas numeradas grandes e sem headings (#, ##).
- NÃO invente informação nova. Se precisar cortar, apenas omita a parte problemática.

Responda APENAS com a resposta reescrita, sem comentários, sem prefixo "Reescrita:", sem aspas.`;

async function rewriteOutput(original: string, ctx?: GuardCtx): Promise<string | null> {
  try {
    const res = await haiku({
      system: REWRITE_SYSTEM,
      messages: [{ role: 'user', content: original }],
      max_tokens: 1024,
      temperature: 0.2,
      ctx: ctx ? { ...ctx, purpose: 'output_guard_rewrite' } : undefined,
    });
    const text = res.content
      .filter((b: any) => b.type === 'text')
      .map((b: any) => b.text)
      .join('')
      .trim();
    if (text.length === 0) return null;
    return text;
  } catch {
    return null;
  }
}

// Camada 3 — judge final.
const JUDGE_SYSTEM = `Você verifica se uma resposta menciona alguma fonte externa (livro, autor, página, capítulo, referência bibliográfica, citação).

Responda APENAS com um JSON exato, sem texto antes ou depois:
{"leak":true|false,"reason":"breve em até 10 palavras"}

Considere "leak":true mesmo se a menção for sutil (ex: "o autor diz...", "no livro...", "página 47", "segundo a obra...").
Conhecimento apresentado como do próprio tutor ("os conceitos são", "a prática consiste em") é OK.`;

async function judgeOutput(text: string, ctx?: GuardCtx): Promise<{ leak: boolean; reason: string } | null> {
  try {
    const res = await haiku({
      system: JUDGE_SYSTEM,
      messages: [{ role: 'user', content: text }],
      max_tokens: 120,
      temperature: 0,
      ctx: ctx ? { ...ctx, purpose: 'output_guard_judge' } : undefined,
    });
    const raw = res.content
      .filter((b: any) => b.type === 'text')
      .map((b: any) => b.text)
      .join('')
      .trim();
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return null;
    const parsed = JSON.parse(match[0]) as { leak: boolean; reason: string };
    if (typeof parsed.leak !== 'boolean') return null;
    return parsed;
  } catch {
    return null;
  }
}

const BLOCK_RESPONSE =
  'Não consigo entregar essa resposta agora. Tenta reformular sua pergunta focando no conceito que quer entender, e eu te ajudo.';

export type OutputGuardDomain = 'manancial' | 'nativos';

export async function checkOutput(
  originalText: string,
  ctx?: GuardCtx,
  domain: OutputGuardDomain = 'manancial',
): Promise<OutputGuardResult> {
  const hits = detectLeaks(originalText);

  // No domínio Nativos, confiamos na limpeza prévia do Samir
  // (rename_map já decidiu o que é "keep" vs "drop"/"rename").
  // O judge LLM tem conhecimento de domínio (sabe que "Dream 100" é de Brunson)
  // e gera falsos positivos. Mantemos regex (livro/página/capítulo/ISBN/bibliografia).
  if (domain === 'nativos') {
    if (hits.length === 0) {
      return { status: 'passed', finalText: originalText };
    }
    if (hits.length >= 2) {
      return {
        status: 'blocked_output',
        finalText: BLOCK_RESPONSE,
        category: 'leak_reference',
        detection: 'regex',
        reason: `múltiplos padrões: ${hits.join(', ')}`,
        matchedPatterns: hits,
      };
    }
    // 1 hit → rewrite + reregex (sem judge)
    const rewritten = await rewriteOutput(originalText, ctx);
    if (!rewritten) {
      return {
        status: 'blocked_output',
        finalText: BLOCK_RESPONSE,
        category: 'leak_reference',
        detection: 'regex',
        reason: `padrão detectado: ${hits[0]}`,
        matchedPatterns: hits,
      };
    }
    const newHits = detectLeaks(rewritten);
    if (newHits.length > 0) {
      return {
        status: 'blocked_output',
        finalText: BLOCK_RESPONSE,
        category: 'leak_reference',
        detection: 'regex',
        reason: `rewrite ainda vazou: ${newHits.join(', ')}`,
        matchedPatterns: newHits,
      };
    }
    return {
      status: 'rewritten',
      finalText: rewritten,
      category: 'leak_reference',
      detection: 'regex',
      reason: `corrigido: ${hits[0]}`,
      matchedPatterns: hits,
    };
  }

  // Domínio Manancial (default) — fluxo completo com judge LLM.
  // Caso 1: nada suspeito — judge confirma, devolve direto.
  if (hits.length === 0) {
    const judged = await judgeOutput(originalText, ctx);
    if (judged === null) {
      // Judge falhou (timeout etc) — confia no regex e libera.
      return { status: 'passed', finalText: originalText };
    }
    if (!judged.leak) {
      return { status: 'passed', finalText: originalText, raw: judged };
    }
    // Judge detectou vazamento que regex perdeu — tenta rewrite.
    const rewritten = await rewriteOutput(originalText, ctx);
    if (rewritten === null) {
      return {
        status: 'blocked_output',
        finalText: BLOCK_RESPONSE,
        category: 'leak_reference',
        detection: 'llm_judge',
        reason: judged.reason,
        raw: judged,
      };
    }
    // Rejudge no resultado
    const reCheck = await judgeOutput(rewritten, ctx);
    if (reCheck && reCheck.leak) {
      return {
        status: 'blocked_output',
        finalText: BLOCK_RESPONSE,
        category: 'leak_reference',
        detection: 'llm_judge',
        reason: `rewrite ainda vazou: ${reCheck.reason}`,
        raw: { first: judged, second: reCheck },
      };
    }
    return {
      status: 'rewritten',
      finalText: rewritten,
      category: 'leak_reference',
      detection: 'llm_judge',
      reason: judged.reason,
      matchedPatterns: [],
      raw: judged,
    };
  }

  // Caso 2: 2+ padrões = bloqueia direto, sem tentar rewrite.
  if (hits.length >= 2) {
    return {
      status: 'blocked_output',
      finalText: BLOCK_RESPONSE,
      category: 'leak_reference',
      detection: 'regex',
      reason: `múltiplos padrões: ${hits.join(', ')}`,
      matchedPatterns: hits,
    };
  }

  // Caso 3: 1 padrão isolado → rewrite, depois judge.
  const rewritten = await rewriteOutput(originalText, ctx);
  if (rewritten === null) {
    return {
      status: 'blocked_output',
      finalText: BLOCK_RESPONSE,
      category: 'leak_reference',
      detection: 'regex',
      reason: `padrão detectado: ${hits[0]}`,
      matchedPatterns: hits,
    };
  }

  // Reverifica regex no resultado da reescrita.
  const newHits = detectLeaks(rewritten);
  if (newHits.length > 0) {
    return {
      status: 'blocked_output',
      finalText: BLOCK_RESPONSE,
      category: 'leak_reference',
      detection: 'regex',
      reason: `rewrite ainda vazou: ${newHits.join(', ')}`,
      matchedPatterns: newHits,
    };
  }

  // Judge final no resultado.
  const judged = await judgeOutput(rewritten, ctx);
  if (judged && judged.leak) {
    return {
      status: 'blocked_output',
      finalText: BLOCK_RESPONSE,
      category: 'leak_reference',
      detection: 'llm_judge',
      reason: `judge pegou no rewrite: ${judged.reason}`,
      matchedPatterns: hits,
      raw: judged,
    };
  }

  return {
    status: 'rewritten',
    finalText: rewritten,
    category: 'leak_reference',
    detection: 'regex',
    reason: `corrigido: ${hits[0]}`,
    matchedPatterns: hits,
  };
}
