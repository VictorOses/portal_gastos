/**
 * "Pergunte ao app": a pergunta vira filtros (quem lê é a IA; no modo offline, questionReader.ts) e o app faz as contas.
 * Aqui fica o que é só da tela: juntar com a pergunta anterior, tirar nomes da conta e montar a frase.
 */
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { CategoriaGasto, CreditCard, SearchHit, SearchResult, Tag } from '../types';
import { CATEGORIES } from './categories';
import { monthKeyToDate } from './finance';

export type AskMode = 'total' | 'topMonth' | 'semesters';

/** Filtros entendidos na pergunta */
export interface AskQuery {
  mode: AskMode;
  from: string; // yyyy-MM
  to: string;
  /** Vazio = todos os gastos */
  term: string;
  category?: CategoriaGasto;
  cardId?: string;
  /** Aproveitou algo da pergunta anterior */
  continued?: boolean;
  /** A pergunta não dizia o período: valeu este ano */
  defaultPeriod?: boolean;
}

export type AskAnswer = { kind: 'answer'; query: AskQuery; result: SearchResult } | { kind: 'unknown' };

/** Perguntas feitas hoje, somando todas as contas do app */
export interface AskUsage { used: number; limit: number }
export interface AskStatus { available: boolean; usage: AskUsage }

/** A partir de 80% da cota, todas as contas veem quanto resta */
export const usageLevel = ({ used, limit }: AskUsage) => (used >= limit ? 'over' : used >= limit * 0.8 ? 'near' : 'normal');

export const STARTERS = [
  'Quanto gastei com uber este ano?',
  'Quanto gastei em médico em março?',
  'Qual mês gastei mais com mercado?',
  'Gastei mais com saúde no 1º ou no 2º semestre?',
];

export const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const cents = (value: number) => Math.round(value * 100);
const sum = (values: number[]) => values.reduce((total, v) => total + cents(v), 0) / 100;
const month = (key: string, pattern: string) => format(monthKeyToDate(key), pattern, { locale: ptBR }).replace('.', '');

/** Nomes encontrados, do que mais aparece para o que menos aparece */
export function foundNames(hits: SearchHit[]) {
  const names = new Map<string, number>();
  hits.forEach(h => names.set(h.description, (names.get(h.description) ?? 0) + 1));
  return [...names].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
}

const CATEGORY_TEXT: Record<CategoriaGasto, string> = {
  fixed: 'em gastos fixos', credit: 'no cartão de crédito', pix: 'no PIX', shared: 'em compartilhados', extra: 'em gastos do dia a dia',
};

/** Resposta pronta para a tela, sem os nomes que a pessoa tirou da conta */
export function buildAnswer(query: AskQuery, result: SearchResult, excluded: string[], tags: Tag[], cards: CreditCard[], money: (value: number) => string) {
  const hits = result.hits.filter(h => !excluded.includes(h.description));
  const byMonth = result.byMonth.map(m => ({ monthKey: m.monthKey, total: sum(hits.filter(h => h.monthKey === m.monthKey).map(h => h.value)) }));
  const total = sum(byMonth.map(m => m.total));
  const max = Math.max(0, ...byMonth.map(m => m.total));
  const top = max > 0 ? byMonth.find(m => m.total === max)! : undefined;
  const monthsWithSpending = byMonth.filter(m => m.total > 0).length;

  // Nome como a pessoa usa: o da tag, o do lançamento ("Uber", "médico") ou o que ela digitou
  const tag = tags.find(t => plain(t.name) === plain(query.term));
  const label = tag ? tag.name : result.hits.reduce<string | undefined>((found, h) => {
    if (found) return found;
    const at = plain(h.description).indexOf(plain(query.term));
    return at >= 0 && plain(h.description).length === h.description.length ? h.description.slice(at, at + query.term.length) : undefined;
  }, undefined) ?? query.term;
  const card = cards.find(c => c.id === query.cardId)?.name;

  const subject = [
    query.term && `com ${tag ? label.toLowerCase() : label}`,
    query.category && CATEGORY_TEXT[query.category],
    card && `no ${card}`,
  ].filter(Boolean).join(' ');
  const single = query.from === query.to;
  const sameYear = query.from.slice(0, 4) === query.to.slice(0, 4);
  const periodText = single
    ? `em ${month(query.from, "MMMM 'de' yyyy")}`
    : `de ${month(query.from, sameYear ? 'MMMM' : "MMMM 'de' yyyy")} a ${month(query.to, "MMMM 'de' yyyy")}`;
  const periodShort = single
    ? month(query.from, 'MMM yyyy')
    : `${month(query.from, sameYear ? 'MMM' : 'MMM yyyy')} a ${month(query.to, 'MMM yyyy')}`;
  const about = subject ? ` ${subject}` : ' no total';

  const inHalf = (second: boolean) => sum(byMonth.filter(m => (Number(m.monthKey.slice(5)) > 6) === second).map(m => m.total));
  const semesters = query.mode === 'semesters' ? { first: inHalf(false), second: inHalf(true) } : undefined;

  /** O valor vai em destaque entre as duas partes */
  let sentence: { before: string; amount?: string; after: string };
  if (result.count === 0) sentence = { before: `Não encontrei gastos${subject ? ` ${subject}` : ''} ${periodText}.`, after: '' };
  else if (semesters) {
    const { first, second } = semesters;
    if (first === second) sentence = { before: `Você gastou o mesmo${about} nos dois semestres: `, amount: money(first), after: ' em cada.' };
    else {
      const [bigger, smaller, base] = second > first ? ['2º', '1º', first] : ['1º', '2º', second];
      const percent = base > 0 ? ` (+${Math.round((Math.abs(second - first) / base) * 100)}%)` : '';
      sentence = { before: `No ${bigger} semestre você gastou `, amount: money(Math.abs(cents(second) - cents(first)) / 100), after: ` a mais${about} do que no ${smaller}${percent}.` };
    }
  } else if (query.mode === 'topMonth' && !single && top) {
    sentence = { before: `O mês em que você mais gastou${about} foi ${month(top.monthKey, sameYear ? 'MMMM' : "MMMM 'de' yyyy")}: `, amount: money(top.total), after: '.' };
  } else sentence = { before: 'Você gastou ', amount: money(total), after: `${about} ${periodText}.` };

  const chips = [
    query.term ? (tag ? `Tag ou nome: ${label}` : `Busca: “${label}”`) : !query.category && !card && 'Todos os gastos',
    query.category && CATEGORIES[query.category].label,
    card && `Cartão: ${card}`,
    `Período: ${periodShort}${query.defaultPeriod ? ' (usei este ano)' : ''}`,
    query.mode === 'topMonth' && 'Mês mais alto',
    semesters && '1º × 2º semestre',
    query.continued && 'Continuando a conversa',
  ].filter(Boolean) as string[];

  // Continuações escritas do jeito que a pessoa perguntaria
  const ask = subject ? ` ${query.term ? subject.replace(label, label.toLowerCase()) : subject}` : '';
  const followUps = result.count === 0
    ? [STARTERS[0], STARTERS[2]]
    : query.mode === 'topMonth'
      ? [top && !single && `Quanto gastei${ask} em ${month(top.monthKey, "MMMM 'de' yyyy")}?`, `Gastei mais${ask} no 1º ou no 2º semestre?`]
      : semesters
        ? [`Qual mês gastei mais${ask}?`, 'E só no 2º semestre?']
        : [`Qual mês gastei mais${ask}?`, single ? 'E no ano todo?' : 'E só no 2º semestre?', 'E no ano passado?'];

  return {
    sentence, chips, hits, byMonth, total, max, top, semesters, monthsWithSpending, single,
    title: [label || (!query.category && !card && 'Todos os gastos'), query.category && CATEGORIES[query.category].label, card, periodShort].filter(Boolean).join(' · '),
    names: query.term ? foundNames(result.hits) : [],
    followUps: followUps.filter((f): f is string => !!f),
  };
}
