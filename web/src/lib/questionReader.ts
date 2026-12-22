/**
 * Leitor simples do modo offline: reconhece os jeitos mais comuns de perguntar, sem IA.
 * No app publicado, quem transforma a pergunta em filtros é a IA, que entende muito mais jeitos de falar.
 */
import { format, subMonths } from 'date-fns';
import { CategoriaGasto, CreditCard, Tag } from '../types';
import { AskMode, AskQuery, plain } from './question';

const MONTHS = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const NUMBERS: Record<string, number> = { dois: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, doze: 12 };
const CATEGORY_WORDS: Record<string, CategoriaGasto> = {
  pix: 'pix', fixo: 'fixed', fixos: 'fixed', credito: 'credit', compartilhado: 'shared', compartilhados: 'shared', extras: 'extra',
};
/** Jeitos de falar → tag sugerida do app */
const TAG_WORDS: Record<string, string> = { comida: 'alimentacao', comer: 'alimentacao', restaurantes: 'alimentacao', medicos: 'medico', remedio: 'farmacia', remedios: 'farmacia' };
const STOP = new Set(('quanto quanta quantos quantas gastei gasto gastos gastar gastando gastou paguei pago pagar eu voce vc de da do das dos a o as os ao com em no na nos nas '
  + 'num numa e entre ate mes meses ano anos este esse neste nesse esta essa ultimos ultimo ultimas qual quais que foi mais menos meu minha meus minhas primeiro segundo semestre '
  + 'semestres ou ja todo toda tudo por total so apenas dinheiro reais r me diga quero saber sabe pra para pro la ai mesmo hein comparado tive passado passada um uma durante desde '
  + 'dia hoje lancei cartao tag fora agora comigo coisa coisas teve maior alto atual caro cara').split(' '));

export function readQuestion(text: string, previous: AskQuery | undefined, cards: CreditCard[], tags: Tag[], today = new Date()): AskQuery | null {
  const raw = text.toLowerCase().replace(/[?!.,;:()"“”]/g, ' ').split(/\s+/).filter(Boolean);
  const words = raw.map(w => plain(w).replace(/[ºª°]/g, 'o'));
  const all = words.join(' ');
  const follows = words[0] === 'e' && !!previous;

  // Fora do que o app sabe responder
  if (/\b(recebi|ganhei|salario|saldo|sobrou|sobra|guardar|posso|devo|vou|investi\w*|economi\w*|previsao|limite)\b/.test(all)) return null;
  if (!follows && !/gast|pag|quanto|semestre|total|mais/.test(all)) return null;

  let mode: AskMode | undefined;
  if (/(qual|que) (foi o )?mes/.test(all) && /\b(mais|maior|alto)\b/.test(all)) mode = 'topMonth';
  if (/semestre/.test(all) && /\bou\b/.test(all)) mode = 'semesters';

  // ---------- Período ----------
  const current = format(today, 'yyyy-MM');
  const thisYear = today.getFullYear();
  const typedYear = words.map(Number).find(n => n >= 2000 && n <= 2100);
  const saidYear = typedYear ?? (/ano passado/.test(all) ? thisYear - 1 : /\bano\b/.test(all) ? thisYear : undefined);
  const contextYear = follows ? Number(previous.to.slice(0, 4)) : thisYear;
  const year = saidYear ?? contextYear;
  const key = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}`;
  const months = words.flatMap(w => {
    const i = MONTHS.findIndex(m => m === w || (w.length === 3 && m.startsWith(w)));
    return i >= 0 ? [i + 1] : [];
  });
  const lastN = /ultim[oa]s (\w+) mes/.exec(all)?.[1];
  const n = lastN ? Number(lastN) || NUMBERS[lastN] : undefined;

  let from: string | undefined;
  let to: string | undefined;
  if (mode === 'semesters') [from, to] = [key(year, 1), key(year, 12)];
  else if (months.length >= 2) [from, to] = [key(year, months[0]), key(year, months[months.length - 1])];
  else if (months.length === 1) {
    // Mês que ainda não chegou, sem dizer o ano: é o do ano passado
    const y = saidYear === undefined && key(year, months[0]) > current ? year - 1 : year;
    from = key(y, months[0]);
    to = /\bdesde\b/.test(all) ? current : from;
  } else if (/(2o|segundo) semestre/.test(all)) [from, to] = [key(year, 7), key(year, 12)];
  else if (/(1o|primeiro) semestre/.test(all)) [from, to] = [key(year, 1), key(year, 6)];
  else if (n) [from, to] = [format(subMonths(today, Math.min(n, 24) - 1), 'yyyy-MM'), current];
  else if (/mes passado/.test(all)) from = to = format(subMonths(today, 1), 'yyyy-MM');
  else if (/(est|ess|nest|ness)e mes/.test(all)) from = to = current;
  else if (saidYear !== undefined) [from, to] = [key(year, 1), year === thisYear ? current : key(year, 12)];
  if (from && to && from > to) [from, to] = [to, from];

  // ---------- Assunto ----------
  const card = cards.find(c => words.includes(plain(c.name)));
  const category = words.map(w => CATEGORY_WORDS[w]).find(Boolean) ?? (!card && words.includes('cartao') ? 'credit' : undefined);
  const subject = words.flatMap((w, i) => {
    const isPeriod = MONTHS.some(m => m === w || (w.length === 3 && m.startsWith(w))) || /^\d+o?$/.test(w) || w in NUMBERS;
    if (isPeriod || STOP.has(w) || w in CATEGORY_WORDS || (card && w === plain(card.name))) return [];
    if (TAG_WORDS[w]) return [tags.find(t => plain(t.name) === TAG_WORDS[w])?.name ?? TAG_WORDS[w]];
    // "mercados" → "mercado", a não ser que seja o nome da tag
    return [w.length > 4 && w.endsWith('s') && !tags.some(t => plain(t.name) === w) ? raw[i].slice(0, -1) : raw[i]];
  });
  const term = [...new Set(subject)].join(' ').slice(0, 60);

  // ---------- Continuação ("E só no 2º semestre?") ----------
  const sameSubject = follows && !term && !card && !category;
  const samePeriod = follows && !from;
  const defaultPeriod = !from && !samePeriod;
  if (!mode) mode = follows && !(previous.mode === 'semesters' && from) && from !== to ? previous.mode : 'total';
  if (follows && samePeriod && previous.from !== previous.to) mode = mode === 'total' ? previous.mode : mode;
  return {
    mode,
    from: from ?? (samePeriod ? previous.from : key(thisYear, 1)),
    to: to ?? (samePeriod ? previous.to : current),
    term: sameSubject ? previous.term : term,
    category: sameSubject ? previous.category : category,
    cardId: sameSubject ? previous.cardId : card?.id,
    continued: sameSubject || samePeriod || undefined,
    defaultPeriod: defaultPeriod || undefined,
  };
}
