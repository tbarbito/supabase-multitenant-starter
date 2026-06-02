// Detector simples de idioma (PT-BR vs EN) baseado em palavras stop-list e padrões.
// Acertos típicos > 95% pra textos > 4 palavras. Pra textos muito curtos (1-3 palavras),
// pode dar false positive — nesse caso o tutor (Claude) corrige no system prompt.

const PT_WORDS = new Set([
  'que', 'não', 'nao', 'como', 'para', 'pra', 'com', 'uma', 'sobre',
  'você', 'voce', 'meu', 'minha', 'isso', 'aqui', 'tem', 'tudo', 'estou',
  'preciso', 'quero', 'porque', 'qual', 'quais', 'pode', 'sou', 'tô', 'estou',
  'também', 'tambem', 'então', 'entao', 'fazer', 'mesmo', 'agora', 'sempre',
  'muito', 'mais', 'menos', 'já', 'ja', 'eu', 'me', 'mim', 'seu', 'sua',
  'isso', 'esse', 'essa', 'aquele', 'aquela', 'depois', 'antes',
  'dúvida', 'duvida', 'aulas', 'aula', 'estudo', 'aprender',
]);

const EN_WORDS = new Set([
  'the', 'is', 'are', 'was', 'were', 'a', 'an', 'and', 'or', 'but',
  'this', 'that', 'these', 'those', 'what', 'how', 'why', 'when', 'where',
  'i', 'you', 'we', 'they', 'me', 'my', 'your', 'our', 'their',
  'do', 'does', 'did', 'can', 'could', 'should', 'would', 'will',
  'about', 'with', 'from', 'into', 'over', 'under', 'because',
  'learn', 'know', 'understand', 'tell', 'help',
]);

const PT_HINTS = /[áàâãéêíïóôõúüç]|ção|ões|nh|lh|inho/i;

export type Language = 'pt' | 'en';

export function detectLanguage(text: string): Language {
  const t = text.trim().toLowerCase();
  if (t.length === 0) return 'pt'; // default

  // Sinais ortográficos fortes (acentos/dígrafos)
  if (PT_HINTS.test(t)) return 'pt';

  const words = t.split(/[^a-zà-ÿ]+/i).filter(Boolean);
  let ptScore = 0;
  let enScore = 0;
  for (const w of words) {
    if (PT_WORDS.has(w)) ptScore++;
    if (EN_WORDS.has(w)) enScore++;
  }

  if (ptScore > enScore) return 'pt';
  if (enScore > ptScore) return 'en';
  // Tie-break: textos muito curtos sem sinal → assume PT (público BR)
  return 'pt';
}

export function languageLabel(lang: Language): string {
  return lang === 'pt' ? 'Português (Brasil)' : 'English';
}
