import { format } from 'date-fns';
import { AppState, Category, CategoriaGasto, CreditCard, HistoryPoint, Insights, InvitePreview, MonthView, ReceivedShared, SearchResult, Session, Sharing, Tag, Transaction, TransactionDraft, TransactionItem } from '../types';
import { plain } from './question';
import { readQuestion } from './questionReader';
import { createMatcher, filterResult } from './search';
import { cardOfIdentifier, identifierError, identifierKey, IDENTIFIERS_PER_CARD, withIdentifier } from './cardIdentity';
import { valueOnCard } from './finance';
import { ApiError, ImportResult } from './apiError';
import type { PortalApi } from './api';

/**
 * Modo offline ("pnpm dev:mock"): simula a API dentro do navegador, sem precisar do .NET nem do MySQL.
 * Segue as mesmas regras da API (api/ApiPortalGastos.Application/Financas/ResolvedorDeMeses.cs) —
 * se mudar uma regra lá, mude aqui também.
 * Os dados ficam no localStorage, numa chave própria (não mexe em "portal_gastos_data").
 */

const STORAGE_KEY = 'portal_gastos_mock';
const DEFAULT_RESERVE = 400;
const DEFAULT_SHARED_PERCENT = 60;
const NOTA_TAMANHO_MAXIMO = 1000;
const MAX_ITEMS = 200;
const TAG_MAX_LENGTH = 30;
const PLACE_MAX_LENGTH = 200;
/** Mesmas sugestões da API (Tag.Sugestoes) */
const SUGGESTED_TAGS = ['Mercado', 'Alimentação', 'Transporte', 'Casa', 'Saúde', 'Lazer', 'Educação', 'Assinaturas'];
const CATEGORIES: Category[] = ['fixed', 'credit', 'pix', 'extra', 'income', 'shared'];
export const MOCK_DEMO_EMAIL = 'demo@portal.com';
export const MOCK_DEMO_PASSWORD = 'demo123';

interface MockUser { id: string; name: string; email: string; password: string }
interface MockCard extends CreditCard { active: boolean; createdAt: number }
interface MockMonth {
  salary: number;
  targetReserve: number;
  sharedPercent?: number;
  transactions: Transaction[];
  /** Quanto sobrou na conta no mês anterior, digitado pelo usuário; substitui o cálculo automático */
  previousBalance?: number;
  /** Anotação livre do mês; não é copiada para o mês seguinte */
  note?: string;
}
/** hiddenCategories: categoria escondida → primeiro mês (yyyy-MM) em que ela deixa de contar */
interface MockUserData {
  cards: MockCard[];
  months: Record<string, MockMonth>;
  hiddenCategories?: Partial<Record<Category, string>>;
  /** Ausente em dados salvos antes das tags */
  tags?: Tag[];
}
/** De quem lança para quem vê. since e until: primeiro mês que vale e primeiro que deixa de valer */
interface MockLink { ownerId: string; guestId: string; since: string; until?: string }
interface MockInvite { code: string; ownerId: string; expiresAt: string }
interface MockDb { users: MockUser[]; data: Record<string, MockUserData>; links: MockLink[]; invites: MockInvite[] }

interface ResolvedMonth {
  monthKey: string;
  saved: boolean;
  salary: number;
  targetReserve: number;
  sharedPercent: number;
  carryOverBalance: number;
  carryOverBalanceInformed: boolean;
  transactions: Transaction[];
  /** Categorias escondidas neste mês: os lançamentos ficam na lista, mas não contam */
  hidden: Category[];
  note?: string;
  received?: ReceivedShared;
  sharedWith?: string;
}

// ---------- Datas ----------

const shiftMonthKey = (monthKey: string, delta: number) => {
  const [year, month] = monthKey.split('-').map(Number);
  return format(new Date(year, month - 1 + delta, 1), 'yyyy-MM');
};

const lastDay = (monthKey: string) => {
  const [year, month] = monthKey.split('-').map(Number);
  return new Date(year, month, 0).getDate();
};

/** Mesmo dia do mês em outra competência, limitado ao último dia (31/out → 30/nov) */
const sameDayIn = (date: string, monthKey: string) =>
  `${monthKey}-${String(Math.min(Number(date.slice(8, 10)) || 1, lastDay(monthKey))).padStart(2, '0')}`;

const validateMonthKey = (monthKey: string) => {
  const year = Number(monthKey.slice(0, 4));
  const month = Number(monthKey.slice(5, 7));
  if (!/^\d{4}-\d{2}$/.test(monthKey) || month < 1 || month > 12) {
    throw new ApiError(400, `Competência inválida: "${monthKey}". Use o formato AAAA-MM.`);
  }
  if (year < 2000 || year > 2100) throw new ApiError(400, 'A competência deve estar entre 2000 e 2100.');
};

// ---------- Armazenamento ----------

const newId = () => crypto.randomUUID();

function loadDb(): MockDb {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    // Dados salvos antes de "Dividir gastos" não têm links nem invites
    if (raw) return { links: [], invites: [], ...JSON.parse(raw) } as MockDb;
  } catch { /* dados corrompidos: recomeça com os dados de exemplo */ }
  const db: MockDb = { users: [], data: {}, links: [], invites: [] };
  seedDemo(db);
  saveDb(db);
  return db;
}

function saveDb(db: MockDb) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch (e) {
    console.error('Não foi possível salvar os dados do modo offline', e);
  }
}

// ---------- Regras (espelho do ResolvedorDeMeses.cs) ----------

const sum = (transactions: Transaction[], filter: (t: Transaction) => boolean) =>
  transactions.filter(filter).reduce((acc, t) => acc + t.value, 0);

const roundCents = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

const counts = (m: ResolvedMonth, category: Category) => !m.hidden.includes(category);
/** Total de uma categoria (zero se ela estiver escondida) */
const totalOf = (m: ResolvedMonth, category: Category) =>
  counts(m, category) ? sum(m.transactions, t => t.category === category) : 0;

const ownIncome = (m: ResolvedMonth) => m.salary + totalOf(m, 'income');
/** Sua parte nos compartilhados, arredondada em centavos */
const sharedMine = (m: ResolvedMonth) => roundCents(totalOf(m, 'shared') * m.sharedPercent / 100);
/** Tudo o que não é entrada, mas dos compartilhados só a sua parte (categorias escondidas não contam) */
const expenses = (m: ResolvedMonth) =>
  sum(m.transactions, t => t.category !== 'income' && t.category !== 'shared' && counts(m, t.category)) + sharedMine(m) + (m.received?.mine ?? 0);

/** Só a reserva (ou o saldo do próprio mês, se for menor) fica para o mês seguinte */
const carryToNext = (m: ResolvedMonth) => Math.min(ownIncome(m) - expenses(m), m.targetReserve);

/** ID determinístico: o mesmo antes e depois de o mês ser salvo */
const derivedId = (monthKey: string, id: string) => `${monthKey}-${id.slice(-36)}`;

const hasNextInstallment = (t: Transaction) =>
  (t.category === 'credit' || t.category === 'shared')
  && !!t.currentInstallment && !!t.totalInstallments && t.currentInstallment < t.totalInstallments;

/**
 * Como o lançamento continua no mês seguinte (mesmo dia do mês, inclusive os itens de grupos): parcela em aberto
 * vira a próxima; fixo ou compartilhado marcado como recorrente é repetido. null = não continua.
 */
function continueIn(t: Transaction, monthKey: string): Transaction | null {
  const next = hasNextInstallment(t);
  if (!next && !((t.category === 'fixed' || t.category === 'shared') && t.recurring)) return null;
  return {
    ...t,
    // O local é o da compra original
    place: undefined,
    id: derivedId(monthKey, t.id),
    date: sameDayIn(t.date, monthKey),
    currentInstallment: next ? t.currentInstallment! + 1 : t.currentInstallment,
    items: t.items?.map(i => ({ ...i, id: derivedId(monthKey, i.id), date: sameDayIn(i.date, monthKey) })),
  };
}

function deriveTransactions(monthKey: string, prev: ResolvedMonth | null): Transaction[] {
  if (!prev) return [];
  const copy = (list: Transaction[]) => list.map(t => continueIn(t, monthKey)).filter((t): t is Transaction => t !== null);
  return [
    ...copy(prev.transactions.filter(t => !hasNextInstallment(t))),
    ...copy(prev.transactions.filter(hasNextInstallment)),
  ];
}

// ---------- Dividir gastos (espelho do Compartilhamentos.cs) ----------

/** O que o usuário recebe e para quem mostra em cada mês */
type SharingIn = (monthKey: string) => { received?: ReceivedShared; sharedWith?: string };
/** Do usuário que está usando a API agora (definido em withUser) */
let currentSharing: SharingIn | undefined;

const activeLink = (db: MockDb, monthKey: string, test: (l: MockLink) => boolean) =>
  db.links.find(l => test(l) && monthKey >= l.since && (!l.until || monthKey < l.until));
const firstName = (db: MockDb, id: string) => db.users.find(u => u.id === id)!.name.split(' ')[0];

/** Lê os meses de quem lança, sem nada do que essa pessoa recebe de outros, e tira o que é só dela (cartão, tag, local) */
function readReceived(db: MockDb, ownerId: string, monthKey: string): ReceivedShared {
  const m = createResolver(db.data[ownerId].months, {}, undefined)(monthKey);
  const transactions = m.transactions.filter(t => t.category === 'shared')
    .map(({ id, category, description, value, date, currentInstallment, totalInstallments, recurring, items }): Transaction => ({
      id, category, description, value, date, currentInstallment, totalInstallments, recurring,
      items: items?.map(i => ({ id: i.id, description: i.description, value: i.value, date: i.date })),
    }))
    .sort((a, b) => b.date.localeCompare(a.date));
  const total = roundCents(sum(transactions, () => true));
  // O que sobra da parte de quem lança: as duas sempre somam o total
  return { name: firstName(db, ownerId), percent: roundCents(100 - m.sharedPercent), total, mine: roundCents(total - roundCents(total * m.sharedPercent / 100)), transactions };
}

const sharingFor = (db: MockDb, userId: string): SharingIn => monthKey => {
  const seeing = activeLink(db, monthKey, l => l.guestId === userId);
  const showing = activeLink(db, monthKey, l => l.ownerId === userId);
  return { received: seeing && readReceived(db, seeing.ownerId, monthKey), sharedWith: showing && firstName(db, showing.guestId) };
};

/** Sem "sharing", só o que é do próprio usuário (backup, cópias para os meses seguintes) */
function createResolver(months: Record<string, MockMonth>, hiddenCategories: MockUserData['hiddenCategories'] = {}, sharing?: SharingIn) {
  const earliest = Object.keys(months).sort()[0];
  const cache = new Map<string, ResolvedMonth>();

  // Escondida conta a partir do mês escolhido (meses anteriores não mudam)
  const hiddenIn = (monthKey: string) =>
    CATEGORIES.filter(c => hiddenCategories[c] !== undefined && monthKey >= hiddenCategories[c]!);

  const build = (monthKey: string, prev: ResolvedMonth | null): ResolvedMonth => {
    const carryOverBalanceCalculado = prev ? carryToNext(prev) : 0;
    const hidden = hiddenIn(monthKey);
    const saved = months[monthKey];
    if (saved) {
      // Se o usuário informou quanto sobrou na conta, isso vale no lugar do cálculo automático
      const carryOverBalanceInformed = saved.previousBalance !== undefined;
      return {
        monthKey,
        saved: true,
        salary: saved.salary,
        targetReserve: saved.targetReserve,
        sharedPercent: saved.sharedPercent ?? DEFAULT_SHARED_PERCENT,
        carryOverBalance: saved.previousBalance ?? carryOverBalanceCalculado,
        carryOverBalanceInformed,
        transactions: saved.transactions,
        hidden,
        note: saved.note,
        ...sharing?.(monthKey),
      };
    }
    return {
      monthKey,
      saved: false,
      salary: 0,
      targetReserve: prev?.targetReserve ?? DEFAULT_RESERVE,
      sharedPercent: prev?.sharedPercent ?? DEFAULT_SHARED_PERCENT,
      carryOverBalance: carryOverBalanceCalculado,
      carryOverBalanceInformed: false,
      transactions: deriveTransactions(monthKey, prev),
      hidden,
      ...sharing?.(monthKey),
      // A anotação é específica de cada mês, não é copiada do anterior
    };
  };

  return (monthKey: string): ResolvedMonth => {
    validateMonthKey(monthKey);
    const cached = cache.get(monthKey);
    if (cached) return cached;

    if (earliest === undefined || monthKey <= earliest) {
      const month = build(monthKey, null);
      cache.set(monthKey, month);
      return month;
    }

    // Caminha do primeiro mês salvo até o pedido
    let prev: ResolvedMonth | null = null;
    let current = earliest;
    while (true) {
      let month = cache.get(current);
      if (!month) {
        month = build(current, prev);
        cache.set(current, month);
      }
      if (current === monthKey) return month;
      prev = month;
      current = shiftMonthKey(current, 1);
    }
  };
}

function toMonthView(m: ResolvedMonth, cards: MockCard[]): MonthView {
  const income = ownIncome(m) + m.carryOverBalance;
  const spent = expenses(m);
  return {
    monthKey: m.monthKey,
    saved: m.saved,
    salary: m.salary,
    targetReserve: m.targetReserve,
    sharedPercent: m.sharedPercent,
    carryOverBalance: m.carryOverBalance,
    carryOverBalanceInformed: m.carryOverBalanceInformed,
    note: m.note,
    sharedWith: m.sharedWith,
    received: m.received,
    totals: {
      income,
      fixed: totalOf(m, 'fixed'),
      credit: totalOf(m, 'credit'),
      pix: totalOf(m, 'pix'),
      extra: totalOf(m, 'extra'),
      shared: totalOf(m, 'shared'),
      sharedMine: sharedMine(m),
      expenses: spent,
      balance: income - spent,
    },
    transactions: [...m.transactions].sort((a, b) => b.date.localeCompare(a.date)),
    cardUsage: Object.fromEntries(
      cards.filter(c => c.active).map(c => [c.id, roundCents(m.transactions.reduce((acc, t) => acc + (t.category !== 'income' && counts(m, t.category) ? valueOnCard(t, c.id) : 0), 0))]),
    ),
    hiddenCategories: [...m.hidden],
  };
}

// ---------- Continuação nos meses já salvos (espelho do PropagadorDeLancamentos.cs) ----------

/** Bancos arredondam as parcelas: alguns centavos de diferença ainda são a mesma compra */
const INSTALLMENT_DIFFERENCE = 0.05;

/** Conteúdo sem os IDs, para saber se a cópia foi editada à mão. O local não conta: a cópia pode ter o dela */
const contentOf = (t: Transaction) => JSON.stringify([
  t.category, t.description, t.value, t.date, t.cardId ?? null, t.currentInstallment ?? null, t.totalInstallments ?? null,
  !!t.recurring, t.tagId ?? null,
  (t.items ?? []).map(i => JSON.stringify([i.date, i.description, i.value, i.tagId ?? null, i.cardId ?? null])).sort(),
]);

/**
 * Leva a inclusão (before nulo), a correção ou a exclusão (after nulo) aos meses seguintes já salvos.
 * Cópia que o usuário editou ou apagou à mão não é tocada, e a propagação para ali.
 */
function propagate(months: Record<string, MockMonth>, monthKey: string, before: Transaction | null, after: Transaction | null) {
  const lastSaved = Object.keys(months).sort().pop();
  const resolve = createResolver(months);
  while (lastSaved && monthKey < lastSaved) {
    const previousKey = monthKey;
    monthKey = shiftMonthKey(monthKey, 1);
    before = before && continueIn(before, monthKey);
    after = after && continueIn(after, monthKey);
    const id = (after ?? before)?.id;
    if (!id) return;

    const month = months[monthKey];
    if (!month) continue;
    const copy = month.transactions.find(t => t.id === id);
    if (!copy) {
      // Já deveria estar aqui e não está: o usuário apagou
      if (before || !after) return;
      const added = after;
      // O usuário pode já ter lançado por conta própria (cópias de outros lançamentos não valem)
      const copiesOfOthers = new Set(resolve(previousKey).transactions.map(t => derivedId(monthKey, t.id)));
      const alreadyThere = month.transactions.some(t => !copiesOfOthers.has(t.id)
        && t.category === added.category
        && t.description.toLowerCase() === added.description.toLowerCase()
        && t.currentInstallment === added.currentInstallment
        && t.totalInstallments === added.totalInstallments
        && (!added.currentInstallment
          || (t.cardId === added.cardId && roundCents(Math.abs(t.value - added.value)) <= INSTALLMENT_DIFFERENCE)));
      if (alreadyThere) return;
      month.transactions = [...month.transactions, added];
    } else {
      if (!before || contentOf(copy) !== contentOf(before)) return;
      const updated = after && { ...after, place: copy.place };
      month.transactions = updated
        ? month.transactions.map(t => (t.id === id ? updated : t))
        : month.transactions.filter(t => t.id !== id);
    }
  }
}

// ---------- Insights (espelho do InsightsService.cs) ----------

const INSIGHTS_CATEGORIES: CategoriaGasto[] = ['fixed', 'credit', 'pix', 'extra', 'shared'];
const MESES_COMPARACAO = 3;
const MESES_GRAFICO = 6;

const round1 = (value: number) => Math.round(value * 10) / 10;

/** Valor de uma categoria que entra no total de gastos do usuário (compartilhado só a parte dele) */
const categoriaGastoValor = (m: ResolvedMonth, categoria: CategoriaGasto) =>
  categoria === 'shared' ? sharedMine(m) + (m.received?.mine ?? 0) : totalOf(m, categoria);

function calculateInsights(data: MockUserData, monthKey: string): Insights {
  const resolve = createResolver(data.months, data.hiddenCategories, currentSharing);
  const atual = resolve(monthKey);

  // Só entram na média meses dentro do histórico real (nada antes do primeiro mês salvo)
  const primeiraCompetencia = Object.keys(data.months).sort()[0];
  const anteriores = primeiraCompetencia === undefined ? [] : Array.from({ length: MESES_COMPARACAO }, (_, i) => shiftMonthKey(monthKey, -(i + 1)))
    .filter(c => c >= primeiraCompetencia)
    .map(resolve);

  const tendencia: Insights['tendencia'] = anteriores.length === 0 ? null : (() => {
    const media = anteriores.reduce((acc, m) => acc + expenses(m), 0) / anteriores.length;
    const gastosAtual = expenses(atual);
    const percentualVariacao = media > 0 ? round1(((gastosAtual - media) / media) * 100) : null;
    const direcao = percentualVariacao === null || Math.abs(percentualVariacao) < 5
      ? 'estavel' : percentualVariacao > 0 ? 'alta' : 'baixa';
    return { gastosAtual, mediaAnterior: roundCents(media), percentualVariacao, direcao };
  })();

  const categoriasVariacao: Insights['categoriasVariacao'] = anteriores.length === 0 ? [] : INSIGHTS_CATEGORIES
    .map(categoria => {
      const valorAtual = categoriaGastoValor(atual, categoria);
      const media = anteriores.reduce((acc, m) => acc + categoriaGastoValor(m, categoria), 0) / anteriores.length;
      const percentualVariacao = media > 0 ? round1(((valorAtual - media) / media) * 100) : null;
      return { categoria, valorAtual, mediaAnterior: roundCents(media), percentualVariacao };
    })
    .sort((a, b) => Math.abs(b.valorAtual - b.mediaAnterior) - Math.abs(a.valorAtual - a.mediaAnterior));

  const tagNomes = new Map((data.tags ?? []).map(t => [t.id, t.name]));
  const porTag = new Map<string | undefined, number>();
  for (const t of atual.transactions) {
    if (t.category === 'income' || !counts(atual, t.category)) continue;
    const fator = t.category === 'shared' ? atual.sharedPercent / 100 : 1;
    const linhas = t.items?.length ? t.items.map(i => ({ tagId: i.tagId ?? t.tagId, value: i.value })) : [{ tagId: t.tagId, value: t.value }];
    for (const l of linhas) porTag.set(l.tagId, (porTag.get(l.tagId) ?? 0) + roundCents(l.value * fator));
  }
  // As tags são de quem lançou: o que vem de outra conta entra sem tag
  if (atual.received && atual.received.mine > 0) porTag.set(undefined, (porTag.get(undefined) ?? 0) + atual.received.mine);
  const totalTags = [...porTag.values()].reduce((a, b) => a + b, 0);
  const gastosPorTag: Insights['gastosPorTag'] = totalTags <= 0 ? [] : [...porTag.entries()]
    .map(([tagId, valor]) => ({
      tagId,
      tagNome: tagId ? (tagNomes.get(tagId) ?? 'Tag removida') : 'Sem tag',
      valor,
      percentual: round1((valor / totalTags) * 100),
    }))
    .sort((a, b) => b.valor - a.valor);

  const maioresGastos: Insights['maioresGastos'] = atual.transactions
    .filter(t => t.category !== 'income' && counts(atual, t.category))
    .concat(atual.received?.transactions ?? [])
    .sort((a, b) => b.value - a.value)
    .slice(0, 5)
    .map(t => ({ descricao: t.description, categoria: t.category as CategoriaGasto, valor: t.value, data: t.date }));

  const hoje = new Date();
  const hojeStr = format(hoje, 'yyyy-MM-dd');
  const projecao: Insights['projecao'] = format(hoje, 'yyyy-MM') !== monthKey ? null : (() => {
    const diasNoMes = lastDay(monthKey);
    const diasPassados = Math.min(hoje.getDate(), diasNoMes);
    if (diasPassados <= 0) return null;
    const meuValor = (t: Transaction) => (t.category === 'shared' ? roundCents(t.value * atual.sharedPercent / 100) : t.value);
    const gastosAteAgora = atual.transactions
      .filter(t => t.category !== 'income' && counts(atual, t.category) && t.date <= hojeStr)
      .reduce((acc, t) => acc + meuValor(t), 0)
      + (atual.received?.transactions ?? []).filter(t => t.date <= hojeStr).reduce((acc, t) => acc + roundCents(t.value * atual.received!.percent / 100), 0);
    const gastosPorDia = gastosAteAgora / diasPassados;
    const gastosProjetados = roundCents(gastosPorDia * diasNoMes);
    const saldoProjetado = ownIncome(atual) + atual.carryOverBalance - gastosProjetados;
    return { diasPassados, diasNoMes, gastosAteAgora, gastosProjetados, saldoProjetado };
  })();

  const evolucaoPorCategoria: Insights['evolucaoPorCategoria'] = Array.from({ length: MESES_GRAFICO }, (_, i) => {
    const m = resolve(shiftMonthKey(monthKey, i - MESES_GRAFICO + 1));
    return {
      monthKey: m.monthKey,
      fixed: totalOf(m, 'fixed'),
      credit: totalOf(m, 'credit'),
      pix: totalOf(m, 'pix'),
      extra: totalOf(m, 'extra'),
      shared: categoriaGastoValor(m, 'shared'),
    };
  });

  return { mesesComparados: anteriores.length, tendencia, categoriasVariacao, gastosPorTag, maioresGastos, projecao, evolucaoPorCategoria };
}

/**
 * Valida e monta o lançamento com as mesmas regras do domínio da API (Lancamento.cs / ItemLancamento.cs).
 * Agrupado (com itens): o valor é a soma dos itens.
 */
/** Espelho do LocalDaCompra.cs: sem o CEP e o país; nunca gera erro */
function cleanPlace(place?: string | null) {
  const lines = (place ?? '').split(/[\r\n\u2028]+/)
    .map(line => line.replace(/\s*\b\d{5}-?\d{3}\b/g, '').replace(/^[\s,]+|[\s,]+$/g, ''))
    .filter(line => line && !/^bra[sz]il$/i.test(line));
  return lines.join('\n').slice(0, PLACE_MAX_LENGTH).trimEnd() || undefined;
}

function buildTransaction(id: string, category: Category, draft: TransactionDraft, monthKey: string): Transaction {
  const description = draft.description.trim();
  if (!description) throw new ApiError(400, 'Informe uma descrição.');
  if (description.length > 120) throw new ApiError(400, 'A descrição deve ter até 120 caracteres.');
  if (!draft.date.startsWith(monthKey)) throw new ApiError(400, 'A data precisa estar dentro do mês selecionado.');
  if (category === 'credit' && !draft.cardId) throw new ApiError(400, 'Escolha um cartão para lançar gastos no crédito.');
  if (category === 'income' && (draft.cardId || draft.items?.some(i => i.cardId))) throw new ApiError(400, 'Entradas não podem ser vinculadas a um cartão.');
  const { currentInstallment: current, totalInstallments: total } = draft;
  if (!!current !== !!total) throw new ApiError(400, 'Preencha a parcela atual e o total de parcelas.');
  if (current && total) {
    if (category !== 'credit' && category !== 'shared') {
      throw new ApiError(400, 'Só compras no cartão de crédito ou gastos compartilhados podem ser parcelados.');
    }
    if (!draft.cardId) throw new ApiError(400, 'Escolha um cartão para parcelar esse gasto.');
    if (current < 1 || current > total) throw new ApiError(400, 'A parcela atual deve estar entre 1 e o total.');
  }
  if (draft.recurring && category !== 'shared' && category !== 'fixed') {
    throw new ApiError(400, 'Só gastos fixos ou compartilhados podem ser marcados para repetir nos próximos meses.');
  }

  const draftItems = draft.items ?? [];
  if (draftItems.length > MAX_ITEMS) throw new ApiError(400, `Um grupo pode ter até ${MAX_ITEMS} itens.`);
  if (draftItems.length > 0 && current) throw new ApiError(400, 'Lançamentos agrupados não podem ser parcelados.');
  const items: TransactionItem[] = draftItems.map(i => {
    const itemDescription = i.description.trim();
    if (!itemDescription) throw new ApiError(400, 'Informe a descrição de cada item do grupo.');
    if (itemDescription.length > 120) throw new ApiError(400, 'A descrição de cada item deve ter até 120 caracteres.');
    if (!(i.value > 0)) throw new ApiError(400, `O item "${itemDescription}" precisa ter valor maior que zero.`);
    if (!i.date.startsWith(monthKey)) throw new ApiError(400, `A data do item "${itemDescription}" precisa estar dentro do mês selecionado.`);
    return { id: newId(), description: itemDescription, value: i.value, date: i.date, tagId: i.tagId || undefined, cardId: i.cardId || undefined };
  });
  const value = items.length > 0 ? roundCents(items.reduce((acc, i) => acc + i.value, 0)) : draft.value;
  if (!(value > 0)) throw new ApiError(400, 'Informe um valor maior que zero.');

  return {
    id,
    category,
    description,
    value,
    date: draft.date,
    cardId: draft.cardId,
    currentInstallment: current,
    totalInstallments: total,
    items: items.length > 0 ? [...items].sort((a, b) => a.date.localeCompare(b.date)) : undefined,
    recurring: draft.recurring || undefined,
    tagId: draft.tagId || undefined,
    place: cleanPlace(draft.place),
  };
}

function validateTagName(name: string) {
  const trimmed = name.trim();
  if (!trimmed) throw new ApiError(400, 'Informe o nome da tag.');
  if (trimmed.length > TAG_MAX_LENGTH) throw new ApiError(400, `O nome da tag deve ter até ${TAG_MAX_LENGTH} caracteres.`);
  return trimmed;
}

const suggestedTags = (): Tag[] => SUGGESTED_TAGS.map(name => ({ id: newId(), name, active: true }));

function validateCard(card: Omit<CreditCard, 'id'>) {
  const name = card.name.trim();
  if (!name) throw new ApiError(400, 'Informe o nome do cartão.');
  if (name.length > 60) throw new ApiError(400, 'O nome do cartão deve ter até 60 caracteres.');
  if (!(card.limit >= 0)) throw new ApiError(400, 'O limite não pode ser negativo.');
  if (!(card.closingDay >= 1 && card.closingDay <= 31)) throw new ApiError(400, 'O dia de fechamento deve estar entre 1 e 31.');
}

function validIdentifiers(texts: string[]) {
  const problem = texts.map(identifierError).find(Boolean);
  if (problem) throw new ApiError(400, problem);
  const list = texts.reduce(withIdentifier, []);
  if (list.length > IDENTIFIERS_PER_CARD) throw new ApiError(400, `Cada cartão pode ter até ${IDENTIFIERS_PER_CARD} identificações.`);
  return list;
}

/** Cada identificação aponta para um cartão só: sai dos outros */
function takeIdentifiers(cards: MockCard[], owner: MockCard, identifiers: string[]) {
  const keys = new Set(identifiers.map(identifierKey));
  cards.filter(c => c !== owner).forEach(c => {
    c.identifiers = c.identifiers?.filter(i => !keys.has(identifierKey(i)));
  });
  owner.identifiers = identifiers;
}

function ensureFreeIdentifiers(cards: MockCard[], identifiers: string[], ownId?: string) {
  for (const identifier of identifiers) {
    const owner = cardOfIdentifier(cards.filter(c => c.active && c.id !== ownId), identifier);
    if (owner) throw new ApiError(400, `“${identifier}” já identifica o cartão ${owner.name}.`);
  }
}

/** Termo vazio = todos os gastos do período */
function findExpenses(data: MockUserData, term: string, from: string, to: string): SearchResult {
  const text = term.trim();
  if (from > to) throw new ApiError(400, 'O mês inicial da busca deve vir antes do mês final.');
  const keys: string[] = [];
  for (let key = from; key <= to; key = shiftMonthKey(key, 1)) {
    keys.push(key);
    if (keys.length > 24) throw new ApiError(400, 'Busque em no máximo 24 meses de uma vez.');
  }
  const match = createMatcher(text, new Map((data.tags ?? []).map(t => [t.id, t.name])));
  const resolve = createResolver(data.months, data.hiddenCategories, currentSharing);
  const hits: SearchResult['hits'] = [];
  const byMonth = keys.map(monthKey => {
    const view = toMonthView(resolve(monthKey), data.cards);
    let total = 0;
    const own = view.transactions.filter(t => t.category !== 'income' && !view.hiddenCategories.includes(t.category));
    const candidates = [
      ...own.map(t => ({ t, percent: view.sharedPercent, from: undefined })),
      ...(view.received?.transactions ?? []).map(t => ({ t, percent: view.received!.percent, from: view.received!.name })),
    ];
    for (const { t, percent, from } of candidates) {
      const found = match(t, percent);
      if (!found) continue;
      const mine = (full: number) => (t.category === 'shared' ? Math.round(full * percent) / 100 : full);
      const value = mine(found.value);
      const byCard = found.byCard.map(c => ({ ...c, value: mine(c.value) }));
      total += value;
      hits.push({ id: t.id, monthKey, date: t.date, description: t.description, category: t.category as CategoriaGasto, value, byCard, tagId: t.tagId, items: found.items, from });
    }
    return { monthKey, total };
  });
  hits.sort((a, b) => b.date.localeCompare(a.date) || a.description.localeCompare(b.description));
  return { term: text, from, to, total: byMonth.reduce((sum, m) => sum + m.total, 0), count: hits.length, byMonth, hits };
}

// ---------- Dados de exemplo (mesmos do modo demo da API) ----------

function seedDemo(db: MockDb) {
  const user: MockUser = { id: newId(), name: 'Usuário Demo', email: MOCK_DEMO_EMAIL, password: MOCK_DEMO_PASSWORD };
  const now = Date.now();
  const nubank: MockCard = { id: newId(), name: 'Nubank', limit: 5000, closingDay: 5, active: true, createdAt: now };
  const inter: MockCard = { id: newId(), name: 'Inter', limit: 3000, closingDay: 15, active: true, createdAt: now + 1 };

  const tags = suggestedTags();
  const T = (name: string) => tags.find(t => t.name === name)!.id;

  const current = format(new Date(), 'yyyy-MM');
  const previous = shiftMonthKey(current, -1);
  const beforePrevious = shiftMonthKey(current, -2);

  const tx = (monthKey: string, category: Category, description: string, value: number, day: number,
    cardId?: string, installment?: [number, number]): Transaction => ({
    id: newId(),
    category,
    description,
    value,
    date: sameDayIn(`2000-01-${String(day).padStart(2, '0')}`, monthKey),
    cardId,
    currentInstallment: installment?.[0],
    totalInstallments: installment?.[1],
  });

  const group = (monthKey: string, category: Category, description: string, day: number, tagId: string,
    items: [string, number, number, string?][]): Transaction =>
    buildTransaction(newId(), category, {
      description,
      value: 0,
      date: sameDayIn(`2000-01-${String(day).padStart(2, '0')}`, monthKey),
      tagId,
      items: items.map(([itemDescription, value, itemDay, itemTag]) => ({
        description: itemDescription,
        value,
        date: sameDayIn(`2000-01-${String(itemDay).padStart(2, '0')}`, monthKey),
        tagId: itemTag,
      })),
    }, monthKey);

  db.users.push(user);
  db.data[user.id] = {
    cards: [nubank, inter],
    tags,
    months: {
      [beforePrevious]: {
        salary: 5000,
        targetReserve: 400,
        transactions: [
          { ...tx(beforePrevious, 'fixed', 'Aluguel', 1500, 5), tagId: T('Casa') },
          tx(beforePrevious, 'fixed', 'Internet', 120, 10),
          tx(beforePrevious, 'credit', 'Notebook', 450, 18, nubank.id, [1, 4]),
          { ...tx(beforePrevious, 'pix', 'Academia', 99.9, 3), tagId: T('Saúde') },
          { ...tx(beforePrevious, 'extra', 'Mercado', 620.35, 12), tagId: T('Mercado') },
          { ...tx(beforePrevious, 'extra', 'Restaurante', 85, 22, inter.id), tagId: T('Alimentação') },
        ],
      },
      [previous]: {
        salary: 5000,
        targetReserve: 500,
        transactions: [
          { ...tx(previous, 'fixed', 'Aluguel', 1500, 5), tagId: T('Casa') },
          tx(previous, 'fixed', 'Internet', 120, 10),
          tx(previous, 'credit', 'Notebook', 450, 18, nubank.id, [2, 4]),
          tx(previous, 'credit', 'Tênis', 300, 9, inter.id, [1, 2]),
          { ...tx(previous, 'pix', 'Academia', 99.9, 3), tagId: T('Saúde') },
          { ...tx(previous, 'extra', 'Mercado', 710.8, 14), tagId: T('Mercado') },
          { ...tx(previous, 'extra', 'Farmácia', 64.5, 20), tagId: T('Saúde') },
          tx(previous, 'income', 'Freela', 800, 25),
          // Lançamento agrupado: várias corridas somadas numa linha só ("Show" tem tag própria)
          group(previous, 'extra', 'Uber', 2, T('Transporte'), [
            ['Casa → trabalho', 18.9, 2],
            ['Trabalho → casa', 21.4, 2],
            ['Aeroporto', 54.75, 16],
            ['Show', 32.1, 23, T('Lazer')],
          ]),
          // Compartilhados: no saldo entram só os 60% do usuário. Os recorrentes vão para o mês seguinte.
          { ...tx(previous, 'shared', 'Mercado do mês', 900, 6), recurring: true, tagId: T('Mercado') },
          { ...tx(previous, 'shared', 'Condomínio', 650, 10), recurring: true },
          { ...tx(previous, 'shared', 'Jantar fora', 240, 21, nubank.id), tagId: T('Alimentação') },
        ],
      },
    },
  };
}

// ---------- Importação (formato do backup .json) ----------

/** Aceita "yyyy-MM-dd" e ISO completo (formato antigo); datas fora do mês vêm para dentro dele */
const normalizeDate = (value: string, monthKey: string) => {
  let date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '';
  if (!date) {
    const parsed = new Date(value);
    date = isNaN(parsed.getTime()) ? `${monthKey}-01` : format(parsed, 'yyyy-MM-dd');
  }
  return date.startsWith(monthKey) ? date : sameDayIn(date, monthKey);
};

function importState(state: AppState): { data: Omit<MockUserData, 'hiddenCategories'>; hidden?: MockUserData['hiddenCategories']; result: ImportResult } {
  const now = Date.now();
  const cards: MockCard[] = state.cards.map((c, i) => {
    const card = { name: c.name, limit: c.limit, closingDay: Math.min(Math.max(c.closingDay || 1, 1), 31) };
    try {
      validateCard(card);
    } catch (e) {
      throw new ApiError(400, `Cartão "${c.name}": ${(e as Error).message}`);
    }
    return { ...card, id: c.id, active: c.active !== false, createdAt: now + i };
  });
  // Repetida em dois cartões: fica com o primeiro ativo
  const seen = new Set<string>();
  [...state.cards].sort((a, b) => Number(a.active === false) - Number(b.active === false)).forEach(c => {
    const own = (c.identifiers ?? []).filter(i => !identifierError(i) && !seen.has(identifierKey(i))).reduce(withIdentifier, []);
    own.forEach(i => seen.add(identifierKey(i)));
    const card = cards.find(x => x.id === c.id);
    if (card) card.identifiers = own;
  });

  const ignored: string[] = [];
  const months: Record<string, MockMonth> = {};
  let transactionCount = 0;

  for (const [monthKey, m] of Object.entries(state.monthlyData).sort(([a], [b]) => a.localeCompare(b))) {
    validateMonthKey(monthKey);
    const transactions: Transaction[] = [];
    for (const t of m.transactions) {
      try {
        const cardOf = (id?: string) => {
          if (!id || t.category === 'income') return undefined;
          // Cartão que não veio no arquivo (backups antigos não traziam os removidos): vira "Cartão removido" (inativo)
          if (!cards.some(c => c.id === id)) {
            cards.push({ id, name: 'Cartão removido', limit: 0, closingDay: 1, active: false, createdAt: now + cards.length });
          }
          return id;
        };
        const draft: TransactionDraft = {
          description: t.description ?? '',
          value: t.value,
          date: normalizeDate(t.date, monthKey),
          cardId: cardOf(t.cardId),
          currentInstallment: t.currentInstallment,
          totalInstallments: t.totalInstallments,
          items: t.items?.map(i => ({ description: i.description, value: i.value, date: normalizeDate(i.date, monthKey), tagId: i.tagId, cardId: cardOf(i.cardId) })),
          recurring: (t.category === 'shared' || t.category === 'fixed') && t.recurring === true ? true : undefined,
          tagId: t.tagId,
          place: t.place,
        };
        if (!CATEGORIES.includes(t.category)) throw new ApiError(400, `categoria desconhecida "${t.category}".`);
        transactions.push(buildTransaction(newId(), t.category, draft, monthKey));
      } catch (e) {
        ignored.push(`${monthKey} • "${t.description}": ${(e as Error).message}`);
      }
    }
    const note = m.note?.trim() || undefined;
    if (note && note.length > NOTA_TAMANHO_MAXIMO) {
      throw new ApiError(400, `Mês ${monthKey}: A anotação pode ter no máximo ${NOTA_TAMANHO_MAXIMO} caracteres.`);
    }
    months[monthKey] = {
      salary: Math.max(m.salary, 0),
      targetReserve: Math.max(m.targetReserve ?? DEFAULT_RESERVE, 0),
      sharedPercent: Math.min(Math.max(m.sharedPercent ?? DEFAULT_SHARED_PERCENT, 0), 100),
      transactions,
      previousBalance: m.previousBalance ?? undefined,
      note,
    };
    transactionCount += transactions.length;
  }

  // Backup sem tags (versões antigas): quem chama mantém as tags da conta
  const tags = state.tags?.map(t => ({ id: t.id, name: validateTagName(t.name), active: t.active !== false }));
  const tagIds = new Set(tags?.map(t => t.id) ?? []);
  // Tag que não está no backup é descartada (o lançamento fica sem tag)
  for (const m of Object.values(months)) {
    for (const t of m.transactions) {
      if (t.tagId && !tagIds.has(t.tagId)) t.tagId = undefined;
      t.items?.forEach(i => { if (i.tagId && !tagIds.has(i.tagId)) i.tagId = undefined; });
    }
  }

  // Backup antigo não traz as categorias escondidas: quem chama mantém as da conta
  let hidden: MockUserData['hiddenCategories'];
  if (state.hiddenCategories) {
    hidden = {};
    for (const [category, from] of Object.entries(state.hiddenCategories)) {
      try {
        if (!CATEGORIES.includes(category as Category)) throw new ApiError(400, `categoria desconhecida "${category}".`);
        validateMonthKey(from);
        hidden[category as Category] = from;
      } catch (e) {
        ignored.push(`Categoria escondida "${category}": ${(e as Error).message}`);
      }
    }
  }

  return {
    data: { cards, months, tags },
    hidden,
    result: { meses: Object.keys(months).length, lancamentos: transactionCount, cartoes: cards.filter(c => c.active).length, ignorados: ignored },
  };
}

// ---------- API simulada ----------

/** Perguntas feitas desde que a página abriu (na API, a contagem é do dia) */
let asked = 0;

export function createMockApi(getToken: () => string | null, onUnauthorized: () => void): PortalApi {
  // Pequeno atraso para a interface mostrar os estados de "salvando" como na API real
  const delay = () => new Promise(resolve => setTimeout(resolve, 150));

  const toSession = (user: MockUser): Session => ({
    token: `mock-${user.id}`,
    expiresAt: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString(),
    user: { id: user.id, name: user.name, email: user.email },
  });

  /** Executa uma operação autenticada sobre os dados do usuário e salva */
  const withUser = async <T,>(action: (data: MockUserData, db: MockDb) => T): Promise<T> => {
    await delay();
    const db = loadDb();
    const userId = getToken()?.replace(/^mock-/, '');
    const data = userId ? db.data[userId] : undefined;
    if (!data) {
      onUnauthorized();
      throw new ApiError(401, 'Sessão inválida. Entre novamente.');
    }
    currentSharing = sharingFor(db, userId!);
    const result = action(data, db);
    saveDb(db);
    return result;
  };

  const viewMonth = (data: MockUserData, monthKey: string) =>
    toMonthView(createResolver(data.months, data.hiddenCategories, currentSharing)(monthKey), data.cards);

  const thisMonth = () => format(new Date(), 'yyyy-MM');
  const me = () => getToken()!.replace(/^mock-/, '');
  const sharingOf = (db: MockDb): Sharing => {
    const showing = db.links.find(l => l.ownerId === me() && !l.until);
    const seeing = db.links.find(l => l.guestId === me() && !l.until);
    const invite = db.invites.find(i => i.ownerId === me() && i.expiresAt > new Date().toISOString());
    return {
      invite: invite && { code: invite.code, expiresAt: invite.expiresAt },
      showingTo: showing && { name: firstName(db, showing.guestId), since: showing.since },
      seeing: seeing && { name: firstName(db, seeing.ownerId), since: seeing.since },
    };
  };
  const findInvite = (db: MockDb, code: string) => {
    const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const invite = db.invites.find(i => i.code === clean && i.expiresAt > new Date().toISOString());
    if (!invite) throw new ApiError(400, 'Código não encontrado. Confira as letras ou peça um novo.');
    if (invite.ownerId === me()) throw new ApiError(400, 'Este código é seu. Quem digita é a outra pessoa.');
    if (db.links.some(l => l.guestId === me() && !l.until)) {
      throw new ApiError(400, 'Você já vê os compartilhados de outra pessoa. Pare de ver antes de usar outro código.');
    }
    return invite;
  };

  /** Mês não salvo é gravado na primeira alteração, com os mesmos IDs derivados */
  const materialize = (data: MockUserData, monthKey: string): MockMonth => {
    validateMonthKey(monthKey);
    if (!data.months[monthKey]) {
      const derived = createResolver(data.months)(monthKey);
      data.months[monthKey] = {
        salary: derived.salary,
        targetReserve: derived.targetReserve,
        sharedPercent: derived.sharedPercent,
        transactions: [...derived.transactions],
      };
    }
    return data.months[monthKey];
  };

  /** Cartões novos precisam ser ativos do usuário; manter os que o lançamento já tinha é permitido */
  const ensureCards = (data: MockUserData, draft: TransactionDraft, current?: Transaction) => {
    const currentIds = [current?.cardId, ...(current?.items ?? []).map(i => i.cardId)];
    const ids = [draft.cardId, ...(draft.items ?? []).map(i => i.cardId)]
      .filter((id): id is string => !!id && !currentIds.includes(id));
    if (ids.some(id => !data.cards.some(c => c.id === id && c.active))) throw new ApiError(400, 'Cartão não encontrado.');
  };

  const findCard = (data: MockUserData, id: string) => {
    const card = data.cards.find(c => c.id === id);
    if (!card) throw new ApiError(404, 'Cartão não encontrado.');
    return card;
  };

  const publicCard = ({ id, name, limit, closingDay, identifiers }: MockCard): CreditCard => ({ id, name, limit, closingDay, identifiers: identifiers ?? [] });

  // Dados salvos antes das tags ganham as sugestões, como uma conta nova
  const userTags = (data: MockUserData) => (data.tags ??= suggestedTags());

  const findTag = (data: MockUserData, id: string) => {
    const tag = userTags(data).find(t => t.id === id);
    if (!tag) throw new ApiError(404, 'Tag não encontrada.');
    return tag;
  };

  /** Duas tags ativas não podem ter o mesmo nome (ignorando maiúsculas) */
  const ensureTagNameFree = (data: MockUserData, name: string, currentId?: string) => {
    const lower = name.toLocaleLowerCase('pt-BR');
    if (userTags(data).some(t => t.active && t.id !== currentId && t.name.toLocaleLowerCase('pt-BR') === lower)) {
      throw new ApiError(409, `Já existe uma tag chamada "${name}".`);
    }
  };

  /** Tags novas precisam ser ativas do usuário; manter as que o lançamento já tinha é permitido */
  const ensureTags = (data: MockUserData, draft: TransactionDraft, current?: Transaction) => {
    const currentIds = [current?.tagId, ...(current?.items ?? []).map(i => i.tagId)];
    const ids = [draft.tagId, ...(draft.items ?? []).map(i => i.tagId)]
      .filter((id): id is string => !!id && !currentIds.includes(id));
    if (ids.some(id => !userTags(data).some(t => t.id === id && t.active))) throw new ApiError(400, 'Tag não encontrada.');
  };

  const sortedTags = (data: MockUserData) =>
    [...userTags(data)].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }));

  return {
    getDemoCredentials: async () => ({ email: MOCK_DEMO_EMAIL, password: MOCK_DEMO_PASSWORD }),

    login: async (email, senha) => {
      await delay();
      const user = loadDb().users.find(u => u.email === email.trim().toLowerCase());
      if (!user || user.password !== senha) throw new ApiError(401, 'E-mail ou senha incorretos.');
      return toSession(user);
    },

    register: async (nome, email, senha) => {
      await delay();
      const db = loadDb();
      const normalized = email.trim().toLowerCase();
      if (!nome.trim()) throw new ApiError(400, 'Informe seu nome.');
      if (!normalized.includes('@')) throw new ApiError(400, 'Informe um e-mail válido.');
      if (senha.length < 6) throw new ApiError(400, 'A senha deve ter entre 6 e 100 caracteres.');
      if (db.users.some(u => u.email === normalized)) throw new ApiError(409, 'Já existe uma conta com este e-mail.');
      const user: MockUser = { id: newId(), name: nome.trim(), email: normalized, password: senha };
      db.users.push(user);
      db.data[user.id] = { cards: [], months: {}, tags: suggestedTags() };
      saveDb(db);
      return { id: user.id, name: user.name, email: user.email, isAdmin: false, createdAt: new Date().toISOString() };
    },

    // A tela Usuários (administração) depende da API: no modo offline o item nem aparece no menu
    listUsers: async () => [],
    resetUserPassword: async (): Promise<never> => {
      throw new ApiError(400, 'A administração de usuários não funciona no modo offline: é preciso a API.');
    },
    deleteUser: async (): Promise<never> => {
      throw new ApiError(400, 'A administração de usuários não funciona no modo offline: é preciso a API.');
    },

    /** No modo mock não há cookie de verdade; o front descarta a sessão guardada localmente. */
    logout: async () => {
      await delay();
    },

    /** Mesmas regras de PATCH /api/auth/senha (ver AlterarSenhaTests no backend) */
    alterarSenha: async (senhaAtual, novaSenha) => {
      await delay();
      const db = loadDb();
      const userId = getToken()?.replace(/^mock-/, '');
      const user = userId ? db.users.find(u => u.id === userId) : undefined;
      if (!user) {
        onUnauthorized();
        throw new ApiError(401, 'Sessão inválida. Entre novamente.');
      }
      if (user.password !== senhaAtual) throw new ApiError(400, 'A senha atual está incorreta.');
      if (novaSenha.length < 8) throw new ApiError(400, 'A nova senha deve ter pelo menos 8 caracteres.');
      if (novaSenha === senhaAtual) throw new ApiError(400, 'A nova senha deve ser diferente da atual.');
      user.password = novaSenha;
      saveDb(db);
    },

    /** A conferência não é reimplementada no modo offline: exige a API ("pnpm dev" ou "pnpm dev:demo") */
    analyzeInvoice: async () => {
      await delay();
      throw new ApiError(400, 'A conferência de fatura não funciona no modo offline: é preciso a API.');
    },

    /** Os vínculos só servem à conferência: no modo offline não existem */
    getInvoiceLinks: async () => [],
    saveInvoiceLink: async (): Promise<never> => {
      throw new ApiError(400, 'Os vínculos não funcionam no modo offline: é preciso a API.');
    },
    deleteInvoiceLink: async () => {},

    /** As compras detectadas dependem do atalho do iPhone chamando a API: no modo offline não existem */
    getDetectedPurchases: async () => [],
    setDetectedStatus: async (): Promise<never> => {
      throw new ApiError(400, 'As compras detectadas não funcionam no modo offline: é preciso a API.');
    },
    setDetectedPlace: async (): Promise<never> => {
      throw new ApiError(400, 'As compras detectadas não funcionam no modo offline: é preciso a API.');
    },
    // Entrar sem senha: quem confere a assinatura do aparelho é a API; no modo offline a opção nem aparece
    getAccessKeys: async () => [],
    prepareAccessKey: async (): Promise<never> => {
      throw new ApiError(400, 'Entrar sem senha não funciona no modo offline: é preciso a API.');
    },
    createAccessKey: async (): Promise<never> => {
      throw new ApiError(400, 'Entrar sem senha não funciona no modo offline: é preciso a API.');
    },
    removeAccessKey: async () => {},
    prepareAccessKeyLogin: async (): Promise<never> => {
      throw new ApiError(400, 'Entrar sem senha não funciona no modo offline: é preciso a API.');
    },
    loginWithAccessKey: async (): Promise<never> => {
      throw new ApiError(400, 'Entrar sem senha não funciona no modo offline: é preciso a API.');
    },

    getCaptureKey: async () => ({ active: false }),
    createCaptureKey: async (): Promise<never> => {
      throw new ApiError(400, 'A chave do atalho não funciona no modo offline: é preciso a API.');
    },
    revokeCaptureKey: async () => {},

    // Web Push depende do servidor de verdade: no modo offline ele aparece como "indisponível"
    getPushPublicKey: async () => ({ chavePublica: null }),
    subscribePush: async () => {},
    unsubscribePush: async () => {},

    getCards: () => withUser(data =>
      data.cards.filter(c => c.active).sort((a, b) => a.createdAt - b.createdAt).map(publicCard)),

    createCard: card => withUser(data => {
      validateCard(card);
      const identifiers = validIdentifiers(card.identifiers ?? []);
      ensureFreeIdentifiers(data.cards, identifiers);
      const created: MockCard = { ...card, name: card.name.trim(), id: newId(), active: true, createdAt: Date.now() };
      data.cards.push(created);
      takeIdentifiers(data.cards, created, identifiers);
      return publicCard(created);
    }),

    updateCard: (id, card) => withUser(data => {
      const current = findCard(data, id);
      validateCard(card);
      const identifiers = card.identifiers && validIdentifiers(card.identifiers);
      if (identifiers) ensureFreeIdentifiers(data.cards, identifiers, id);
      Object.assign(current, { name: card.name.trim(), limit: card.limit, closingDay: card.closingDay });
      if (identifiers) takeIdentifiers(data.cards, current, identifiers);
      return publicCard(current);
    }),

    identifyCard: (id, identifier) => withUser(data => {
      const card = findCard(data, id);
      if (!card.active) throw new ApiError(404, 'Cartão não encontrado.');
      takeIdentifiers(data.cards, card, validIdentifiers([...(card.identifiers ?? []), identifier]));
      return data.cards.filter(c => c.active).sort((a, b) => a.createdAt - b.createdAt).map(publicCard);
    }),

    deleteCard: id => withUser(data => {
      findCard(data, id).active = false;
    }),

    restoreCard: id => withUser(data => {
      const card = findCard(data, id);
      card.active = true;
      return publicCard(card);
    }),

    getTags: () => withUser(data => sortedTags(data)),

    // Mesma regra da API: uma por descrição (vale o uso mais recente), só tags ativas, últimos 12 meses salvos
    getTagHistory: () => withUser(data => {
      const active = new Set(userTags(data).filter(t => t.active).map(t => t.id));
      const uses = new Map<string, { description: string; tagId: string }>();
      for (const key of Object.keys(data.months).sort().slice(-12)) {
        for (const t of [...data.months[key].transactions].sort((a, b) => a.date.localeCompare(b.date))) {
          const entries = [t, ...(t.items ?? []).map(i => ({ description: i.description, tagId: i.tagId ?? t.tagId }))];
          for (const { description, tagId } of entries) {
            if (!tagId || !active.has(tagId)) continue;
            const id = description.toLocaleLowerCase('pt-BR');
            uses.delete(id);
            uses.set(id, { description, tagId });
          }
        }
      }
      return [...uses.values()];
    }),

    createTag: name => withUser(data => {
      const tag: Tag = { id: newId(), name: validateTagName(name), active: true };
      ensureTagNameFree(data, tag.name);
      userTags(data).push(tag);
      return { ...tag };
    }),

    renameTag: (id, name) => withUser(data => {
      const tag = findTag(data, id);
      const trimmed = validateTagName(name);
      ensureTagNameFree(data, trimmed, id);
      tag.name = trimmed;
      return { ...tag };
    }),

    deleteTag: id => withUser(data => {
      findTag(data, id).active = false;
    }),

    restoreTag: id => withUser(data => {
      const tag = findTag(data, id);
      ensureTagNameFree(data, tag.name, id);
      tag.active = true;
      return { ...tag };
    }),

    getSharing: () => withUser((_, db) => sharingOf(db)),
    createInvite: () => withUser((_, db) => {
      if (db.links.some(l => l.ownerId === me() && !l.until)) throw new ApiError(400, 'Pare de mostrar para a pessoa atual antes de gerar outro código.');
      // Sem 0/O, 1/I/L: ninguém erra ao copiar de outro celular
      const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
      const code = Array.from(crypto.getRandomValues(new Uint8Array(8)), n => letters[n % letters.length]).join('');
      db.invites = [...db.invites.filter(i => i.ownerId !== me()), { code, ownerId: me(), expiresAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString() }];
      return sharingOf(db);
    }),
    cancelInvite: () => withUser((_, db) => {
      db.invites = db.invites.filter(i => i.ownerId !== me());
      return sharingOf(db);
    }),
    previewInvite: code => withUser((data, db): InvitePreview => {
      const invite = findInvite(db, code);
      const monthKey = thisMonth();
      const { name, percent, total, mine, transactions } = readReceived(db, invite.ownerId, monthKey);
      const names = new Set(transactions.map(t => plain(t.description)));
      const similar = createResolver(data.months)(monthKey).transactions
        .filter(t => t.category !== 'income' && names.has(plain(t.description)))
        .map(t => ({ description: t.description, value: t.value }));
      return { name, monthKey, percent, total, mine, similar };
    }),
    acceptInvite: code => withUser((_, db) => {
      const invite = findInvite(db, code);
      db.links.push({ ownerId: invite.ownerId, guestId: me(), since: thisMonth() });
      db.invites = db.invites.filter(i => i !== invite);
      return sharingOf(db);
    }),
    stopSharing: side => withUser((_, db) => {
      const link = db.links.find(l => (side === 'showing' ? l.ownerId : l.guestId) === me() && !l.until);
      if (link) link.until = thisMonth();
      // Começou e terminou no mesmo mês: não valeu em mês nenhum
      db.links = db.links.filter(l => l.until !== l.since);
      return sharingOf(db);
    }),

    getMonth: monthKey => withUser(data => viewMonth(data, monthKey)),

    updateMonth: (monthKey, changes) => withUser(data => {
      if (changes.salary !== undefined && !(changes.salary >= 0)) throw new ApiError(400, 'O salário não pode ser negativo.');
      if (changes.targetReserve !== undefined && !(changes.targetReserve >= 0)) throw new ApiError(400, 'A reserva não pode ser negativa.');
      if (changes.sharedPercent !== undefined && !(changes.sharedPercent >= 0 && changes.sharedPercent <= 100)) {
        throw new ApiError(400, 'A sua parte nos gastos compartilhados deve estar entre 0% e 100%.');
      }
      const month = materialize(data, monthKey);
      if (changes.sharedPercent !== undefined) month.sharedPercent = changes.sharedPercent;
      if (changes.salary !== undefined) month.salary = changes.salary;
      if (changes.targetReserve !== undefined) month.targetReserve = changes.targetReserve;
      if (changes.previousBalance !== undefined) month.previousBalance = changes.previousBalance;
      if (changes.note !== undefined) {
        const nota = changes.note.trim();
        if (nota.length > NOTA_TAMANHO_MAXIMO) throw new ApiError(400, `A anotação pode ter no máximo ${NOTA_TAMANHO_MAXIMO} caracteres.`);
        month.note = nota === '' ? undefined : nota;
      }
      return viewMonth(data, monthKey);
    }),

    addTransaction: (monthKey, category, draft) => withUser(data => {
      const transaction = buildTransaction(newId(), category, draft, monthKey);
      ensureCards(data, draft);
      ensureTags(data, draft);
      materialize(data, monthKey).transactions.push(transaction);
      propagate(data.months, monthKey, null, transaction);
      return viewMonth(data, monthKey);
    }),

    updateTransaction: (monthKey, id, draft, category) => withUser(data => {
      const month = materialize(data, monthKey);
      const index = month.transactions.findIndex(t => t.id === id);
      if (index === -1) throw new ApiError(404, 'Lançamento não encontrado neste mês.');
      const current = month.transactions[index];
      const updated = buildTransaction(current.id, category ?? current.category, { ...draft, place: draft.place === undefined ? current.place : draft.place }, monthKey);
      ensureCards(data, draft, current);
      ensureTags(data, draft, current);
      month.transactions[index] = updated;
      propagate(data.months, monthKey, current, updated);
      return viewMonth(data, monthKey);
    }),

    deleteTransaction: (monthKey, id) => withUser(data => {
      const month = materialize(data, monthKey);
      const removed = month.transactions.find(t => t.id === id);
      if (!removed) throw new ApiError(404, 'Lançamento não encontrado neste mês.');
      month.transactions = month.transactions.filter(t => t.id !== id);
      propagate(data.months, monthKey, removed, null);
      return viewMonth(data, monthKey);
    }),

    hideCategory: (monthKey, category) => withUser(data => {
      validateMonthKey(monthKey);
      if (!CATEGORIES.includes(category)) throw new ApiError(400, 'Categoria inválida.');
      data.hiddenCategories = { ...data.hiddenCategories, [category]: monthKey };
      return viewMonth(data, monthKey);
    }),

    showCategory: (monthKey, category) => withUser(data => {
      validateMonthKey(monthKey);
      const { [category]: _removed, ...rest } = data.hiddenCategories ?? {};
      data.hiddenCategories = rest;
      return viewMonth(data, monthKey);
    }),

    /** Apaga o que foi salvo no mês: ele volta a ser derivado automaticamente do mês anterior */
    resetMonth: (monthKey) => withUser(data => {
      validateMonthKey(monthKey);
      const { [monthKey]: _removed, ...rest } = data.months;
      data.months = rest;
      return viewMonth(data, monthKey);
    }),

    getInsights: (monthKey) => withUser(data => calculateInsights(data, monthKey)),

    getHistory: (untilMonthKey, count = 6) => withUser(data => {
      const resolve = createResolver(data.months, data.hiddenCategories, currentSharing);
      const points: HistoryPoint[] = Array.from({ length: count }, (_, i) => {
        const m = resolve(shiftMonthKey(untilMonthKey, i - count + 1));
        const view = toMonthView(m, data.cards);
        return { monthKey: m.monthKey, income: ownIncome(m), expenses: view.totals.expenses, balance: view.totals.balance };
      });
      const firstActive = points.findIndex(p => p.income !== 0 || p.expenses !== 0);
      return firstActive === -1 ? [] : points.slice(firstActive);
    }),

    // Mesma regra de BuscaService na API (createMatcher)
    searchExpenses: (term, from, to) => withUser(data => {
      const { length } = term.trim();
      if (length < 2 || length > 60) throw new ApiError(400, 'Digite de 2 a 60 caracteres para buscar.');
      return findExpenses(data, term, from, to);
    }),

    getAskStatus: async () => ({ available: true, usage: { used: asked, limit: 500 } }),

    // Sem IA no modo offline: questionReader.ts entende os jeitos mais comuns de perguntar
    ask: (question, previous) => withUser(data => {
      asked += 1;
      const query = readQuestion(question, previous, data.cards, userTags(data));
      if (!query) return { kind: 'unknown' as const };
      return { kind: 'answer' as const, query, result: filterResult(findExpenses(data, query.term, query.from, query.to), query) };
    }),

    exportBackup: () => withUser(data => {
      const resolve = createResolver(data.months, data.hiddenCategories);
      return {
        app: 'portal-de-gastos',
        version: 1,
        exportedAt: new Date().toISOString(),
        data: {
          cards: data.cards.map(c => ({ ...publicCard(c), active: c.active ? undefined : false })),
          tags: userTags(data).map(t => ({ id: t.id, name: t.name, active: t.active ? undefined : false })),
          hiddenCategories: { ...data.hiddenCategories },
          // storeAliases: os nomes da conciliação só existem na API
          monthlyData: Object.fromEntries(Object.entries(data.months).sort(([a], [b]) => a.localeCompare(b)).map(([monthKey, m]) => [
            monthKey,
            {
              month: monthKey,
              salary: m.salary,
              carryOverBalance: resolve(monthKey).carryOverBalance,
              previousBalance: m.previousBalance,
              note: m.note,
              targetReserve: m.targetReserve,
              sharedPercent: m.sharedPercent ?? DEFAULT_SHARED_PERCENT,
              transactions: m.transactions,
            },
          ])),
        },
      };
    }),

    importBackup: (state, replace) => withUser((data, db) => {
      const hasData = Object.keys(data.months).length > 0 || data.cards.length > 0;
      if (hasData && !replace) {
        throw new ApiError(409, 'Sua conta já tem dados. Confirme a substituição para importar este backup.');
      }
      const { data: imported, hidden, result } = importState(state);
      const userId = getToken()!.replace(/^mock-/, '');
      // Como na API, o que o backup não traz (versões antigas) continua como está na conta
      db.data[userId] = { ...imported, hiddenCategories: hidden ?? data.hiddenCategories, tags: imported.tags ?? data.tags };
      return result;
    }),
  };
}
