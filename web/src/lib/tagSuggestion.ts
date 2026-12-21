import { Tag } from '../types';

/** Uma descrição já usada e a tag que ela recebeu */
export interface TagUse {
  description: string;
  tagId: string;
}

export interface TagSuggestion {
  tagId: string;
  /** Explica o palpite na tela */
  reason: string;
}

/** Para o que o usuário ainda nunca lançou: vale se ele tiver uma tag ativa com esse nome */
const KEYWORDS: Record<string, string[]> = {
  transporte: ['uber', '99', 'taxi', 'onibus', 'metro', 'gasolina', 'posto', 'estacionamento', 'pedagio'],
  saude: ['farmacia', 'drogaria', 'consulta', 'dentista', 'exame', 'academia'],
  mercado: ['mercado', 'supermercado', 'acougue', 'hortifruti', 'padaria'],
  alimentacao: ['restaurante', 'lanche', 'ifood', 'pizza', 'almoco', 'jantar', 'lanchonete'],
  assinaturas: ['netflix', 'spotify', 'assinatura', 'prime'],
  lazer: ['cinema', 'show', 'parque'],
  casa: ['aluguel', 'luz', 'agua', 'internet', 'condominio', 'gas'],
  educacao: ['curso', 'escola', 'livro', 'faculdade'],
};

const IGNORED_WORDS = new Set(['de', 'da', 'do', 'das', 'dos', 'em', 'no', 'na', 'para', 'com', 'sao', 'conta', 'compra']);

const normalize = (text: string) =>
  text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[*#]/g, ' ').replace(/\s+/g, ' ').trim();

const words = (text: string) => normalize(text).split(' ').filter(w => w.length > 1 && !IGNORED_WORDS.has(w));

/**
 * Palpite de tag, nesta ordem: a mesma descrição já usada, uma descrição com palavras em comum, uma palavra
 * conhecida. Sem palpite, devolve null. O histórico vem do uso mais antigo para o mais recente.
 */
export function suggestTag(description: string, history: TagUse[], tags: Tag[]): TagSuggestion | null {
  const name = normalize(description);
  if (name.length < 2) return null;

  const active = new Set(tags.filter(t => t.active).map(t => t.id));
  const uses = history.filter(u => active.has(u.tagId)).reverse();

  const same = uses.find(u => normalize(u.description) === name);
  if (same) return { tagId: same.tagId, reason: `Você já usou essa tag em “${same.description}”.` };

  const typed = words(description);
  let best: TagUse | undefined;
  let bestScore = 0;
  for (const use of uses) {
    const score = words(use.description).filter(w => w.length > 2 && typed.includes(w)).length;
    if (score > bestScore) {
      best = use;
      bestScore = score;
    }
  }
  if (best) return { tagId: best.tagId, reason: `Parecido com “${best.description}”.` };

  for (const [tagName, list] of Object.entries(KEYWORDS)) {
    const word = list.find(k => typed.includes(k));
    const tag = word && tags.find(t => t.active && normalize(t.name) === tagName);
    if (tag) return { tagId: tag.id, reason: `Pela palavra “${word}”.` };
  }
  return null;
}
