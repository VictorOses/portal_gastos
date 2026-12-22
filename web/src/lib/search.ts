/**
 * Busca de gastos (lupa). As regras de quais lançamentos entram são da API (BuscaService); aqui ficam a mesma regra
 * para o modo offline e o que é só da tela: períodos, destaque, filtros e ordem.
 */
import { format, subMonths } from 'date-fns';
import { cardsOf, valueOnCard } from './finance';
import { CardMatch, CategoriaGasto, SearchHit, SearchResult, Transaction } from '../types';

export type PeriodId = 'month' | '3' | '6' | '12' | 'year' | 'lastYear' | '24';
export const PERIODS: { id: PeriodId; label: string; long: string }[] = [
  { id: 'month', label: 'Este mês', long: 'este mês' },
  { id: '3', label: '3 meses', long: 'últimos 3 meses' },
  { id: '6', label: '6 meses', long: 'últimos 6 meses' },
  { id: '12', label: '12 meses', long: 'últimos 12 meses' },
  { id: 'year', label: 'Este ano', long: 'este ano' },
  { id: 'lastYear', label: 'Ano passado', long: 'ano passado' },
  // Máximo aceito pela API
  { id: '24', label: '24 meses', long: 'últimos 24 meses' },
];

export function periodRange(id: PeriodId, today = new Date()) {
  const to = format(today, 'yyyy-MM');
  const year = today.getFullYear();
  if (id === 'month') return { from: to, to };
  if (id === 'year') return { from: `${year}-01`, to };
  if (id === 'lastYear') return { from: `${year - 1}-01`, to: `${year - 1}-12` };
  return { from: format(subMonths(today, Number(id) - 1), 'yyyy-MM'), to };
}

const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ');

const CONNECTIVES = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);
/** Palavras procuradas, sem "de", "da"… (a não ser que só haja elas) */
function wordsOf(term: string) {
  const words = normalize(term).split(' ').filter(Boolean);
  const relevant = words.filter(w => !CONNECTIVES.has(w));
  return relevant.length > 0 ? relevant : words;
}

/** "89,90" e "R$ 1.234,56" procuram o valor exato; "89", qualquer valor de 89,00 a 89,99. Null = não é valor. */
function valueTest(term: string): ((value: number) => boolean) | null {
  const match = /^(?:r\$ ?)?(\d{1,3}(?:\.\d{3})+|\d+)(?:[.,](\d{1,2}))?$/.exec(normalize(term).trim());
  if (!match) return null;
  const whole = Number(match[1].replace(/\./g, ''));
  if (match[2] === undefined) return value => Math.floor(value) === whole;
  const cents = whole * 100 + Number(match[2].padEnd(2, '0'));
  return value => Math.round(value * 100) === cents;
}

/** Separa o que foi encontrado por cartão; o que está sem cartão fica de fora */
const splitByCard = (t: Transaction, items: string[]): CardMatch[] =>
  cardsOf(t).filter((id): id is string => !!id).map(cardId => {
    const own = (t.items ?? []).filter(i => (i.cardId || t.cardId) === cardId);
    return { cardId, value: valueOnCard(t, cardId), items: own.length === (t.items?.length ?? 0) ? items : own.map(i => i.description) };
  });

/**
 * Mesma regra de BuscaService na API: todas as palavras precisam bater, em qualquer ordem, na descrição ou na tag;
 * ou então o valor. Num grupo, conta só os itens que bateram, a menos que a descrição do grupo já baste.
 */
export function createMatcher(term: string, tagNames: Map<string, string>) {
  const words = wordsOf(term);
  const isValue = valueTest(term);
  const tagWords = new Map([...tagNames].map(([id, name]) => [id, new Set(normalize(name).split(' '))]));
  const inTag = (id: string | undefined, word: string) => !!id && !!tagWords.get(id)?.has(word);

  return (t: Transaction, sharedPercent: number): { value: number; items: string[]; byCard: CardMatch[] } | null => {
    const description = normalize(t.description);
    const all = { value: t.value, items: [], byCard: splitByCard(t, []) };
    const ownValue = t.category === 'shared' ? Math.round(t.value * sharedPercent) / 100 : t.value;
    if (isValue && (isValue(t.value) || isValue(ownValue))) return all;
    if (words.every(w => description.includes(w))) return all;
    if (!t.items?.length) return words.every(w => description.includes(w) || inTag(t.tagId, w)) ? all : null;

    // Item sem tag própria usa a do grupo
    const found = t.items.filter(i => isValue?.(i.value)
      || words.every(w => description.includes(w) || normalize(i.description).includes(w) || inTag(i.tagId ?? t.tagId, w)));
    if (found.length === 0) return null;
    const byGroupOnly = found.length === t.items.length
      && !found.some(i => isValue?.(i.value) || words.some(w => normalize(i.description).includes(w)));
    const items = byGroupOnly ? [] : found.map(i => i.description);
    return {
      value: found.reduce((sum, i) => sum + Math.round(i.value * 100), 0) / 100,
      items,
      byCard: splitByCard({ ...t, items: found }, items),
    };
  };
}

/** Trechos a destacar [início, fim), sem sobreposição. O texto mostrado continua o original, com acentos. */
export function highlightRanges(text: string, term: string): [number, number][] {
  const plain = normalize(text);
  // Só destaca quando a normalização não mudou o tamanho do texto (posições batem)
  if (plain.length !== text.length) return [];
  const ranges: [number, number][] = [];
  for (const word of wordsOf(term)) {
    const index = plain.indexOf(word);
    if (index >= 0) ranges.push([index, index + word.length]);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  return ranges.reduce<[number, number][]>((merged, range) => {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push(range);
    return merged;
  }, []);
}

export interface SearchFilter { category?: CategoriaGasto; cardId?: string }

/** De um grupo com itens em vários cartões, fica só a parte do cartão filtrado */
const onlyCard = (hit: SearchHit, cardId: string): SearchHit[] =>
  hit.byCard.filter(c => c.cardId === cardId).map(c => ({ ...hit, value: c.value, items: c.items, byCard: [c] }));

/** Recalcula totais só com o que passa no filtro; os meses continuam todos (os vazios ficam zerados) */
export function filterResult(result: SearchResult, { category, cardId }: SearchFilter): SearchResult {
  if (!category && !cardId) return result;
  const hits = result.hits
    .filter(h => !category || h.category === category)
    .flatMap(h => (cardId ? onlyCard(h, cardId) : [h]));
  const sum = (list: SearchHit[]) => list.reduce((total, h) => total + Math.round(h.value * 100), 0) / 100;
  return {
    ...result,
    hits,
    count: hits.length,
    total: sum(hits),
    byMonth: result.byMonth.map(m => ({ monthKey: m.monthKey, total: sum(hits.filter(h => h.monthKey === m.monthKey)) })),
  };
}

export type SortId = 'recent' | 'value';
/** A API já devolve do mais recente para o mais antigo */
export const sortHits = (hits: SearchHit[], sort: SortId) => (sort === 'value' ? [...hits].sort((a, b) => b.value - a.value) : hits);
