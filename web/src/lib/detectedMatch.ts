import { Category, CreditCard, DetectedPurchase, InvoiceLink, Tag, Transaction, TransactionDraft, TransactionItem } from '../types';
import { CATEGORIES } from './categories';
import { DESCRIPTION_MAX, merchantKey, sumValues } from './reconcile';
import { suggestTag, TagUse } from './tagSuggestion';
import { friendlyStore } from './utils';

/**
 * Relação entre um aviso de compra e um lançamento que já existe no mês.
 * Nasce de um vínculo (o mesmo da conciliação de fatura: loja -> nome no app).
 * - none: sem vínculo, ou o vínculo não achou um lançamento único; o aviso segue o fluxo normal (Incluir).
 *   `similar` é o nome de um lançamento do mesmo dia e valor: pode ser a mesma compra, lançada à mão
 * - same: o lançamento existe com o mesmo valor; basta conferir
 * - different: existe, mas com outro valor; dá para atualizar o valor
 * - group: o vínculo aponta um lançamento agrupado; a compra entra como mais um item. `similar` = pode já estar lá
 */
export type DetectedMatch =
  | { kind: 'none'; linkName?: string; similar?: string }
  | { kind: 'same' | 'different'; transaction: Transaction; linkName: string }
  | { kind: 'group'; transaction: Transaction; linkName: string; similar?: string };

const cents = (value: number) => Math.round(value * 100);
const normalizeName = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');

/** Vínculo salvo para a loja da compra (o mesmo da conciliação de fatura) */
export const linkOf = (purchase: DetectedPurchase, links: InvoiceLink[]) =>
  links.find(l => !l.ignore && !!l.appName && merchantKey(l.description) === merchantKey(purchase.store));

export const isGroup = (transaction: Transaction) => !!transaction.items?.length;

/** Grupos que podem receber a compra: entradas não são gasto, e numa categoria escondida ela não contaria no mês */
export const groupsFor = (monthTransactions: Transaction[], hidden: Category[]) =>
  monthTransactions.filter(t => isGroup(t) && t.category !== 'income' && !hidden.includes(t.category));

/**
 * Procura no mês da compra o lançamento que o vínculo da loja aponta (pelo nome no app).
 * Um grupo com esse nome recebe a compra como item, a não ser que já exista um lançamento simples do mesmo valor.
 * Receitas e nomes repetidos ficam de fora: não dá para saber qual vale, então o usuário usa Vincular ou Incluir.
 */
export function findMatch(purchase: DetectedPurchase, links: InvoiceLink[], monthTransactions: Transaction[], hidden: Category[] = []): DetectedMatch {
  const link = linkOf(purchase, links);
  if (!link?.appName) return { kind: 'none' };

  const name = normalizeName(link.appName);
  const candidates = monthTransactions.filter(
    t => t.category !== 'income' && !isGroup(t) && normalizeName(t.description) === name,
  );

  const sameValue = candidates.find(t => cents(t.value) === cents(purchase.value));
  if (sameValue) return { kind: 'same', transaction: sameValue, linkName: link.appName };
  const groups = groupsFor(monthTransactions, hidden).filter(t => normalizeName(t.description) === name);
  if (groups.length === 1) return { kind: 'group', transaction: groups[0], linkName: link.appName };
  if (groups.length > 1) return { kind: 'none', linkName: link.appName };
  if (candidates.length === 1) return { kind: 'different', transaction: candidates[0], linkName: link.appName };
  return { kind: 'none', linkName: link.appName };
}

/** Lançamento do mesmo dia e valor (ou grupo com um item assim) */
const findSimilar = (purchase: DetectedPurchase, monthTransactions: Transaction[]) =>
  monthTransactions.find(t => t.category !== 'income' && [t, ...(t.items ?? [])].some(
    x => x.date === purchase.date && cents(x.value) === cents(purchase.value),
  ));

/**
 * A compra pode já estar no grupo (lançada à mão) ou em outro lançamento. Itens que entraram por outro aviso já
 * incluído não contam, senão a segunda corrida do mesmo valor no dia pareceria repetida.
 */
function similarForGroup(purchase: DetectedPurchase, group: Transaction, purchases: DetectedPurchase[], monthTransactions: Transaction[]) {
  const equal = (x: { date: string; value: number }) => x.date === purchase.date && cents(x.value) === cents(purchase.value);
  const inGroup = (group.items ?? []).filter(equal).length;
  const fromOthers = purchases.filter(p => p.id !== purchase.id && p.status === 'included' && equal(p)).length;
  if (inGroup > fromOthers) return group.description;
  return findSimilar(purchase, monthTransactions.filter(t => t.id !== group.id))?.description;
}

/**
 * Compara todos os avisos pendentes com os lançamentos. Cada lançamento vale para uma compra só: o que já responde
 * por outra (incluída ou pendente) sai da disputa, senão a segunda ida à mesma loja pareceria já lançada.
 */
export function matchAll(
  purchases: DetectedPurchase[], links: InvoiceLink[], months: Record<string, Transaction[]>, hidden: Record<string, Category[]> = {},
) {
  const taken = new Set<string>();
  const free = (p: DetectedPurchase) => (months[p.date.slice(0, 7)] ?? []).filter(t => !taken.has(t.id));

  for (const p of purchases.filter(x => x.status === 'included')) {
    const match = findMatch(p, links, free(p));
    const transaction = match.kind === 'same' ? match.transaction : findSimilar(p, free(p));
    // Um grupo pode responder por várias compras: continua disponível
    if (transaction && !isGroup(transaction)) taken.add(transaction.id);
  }

  const result: Record<string, DetectedMatch> = {};
  const pending = purchases.filter(p => p.status === 'pending');
  for (const p of pending) {
    const match = findMatch(p, links, free(p));
    if (match.kind !== 'same') continue;
    taken.add(match.transaction.id);
    result[p.id] = match;
  }
  for (const p of pending) {
    if (result[p.id]) continue;
    const match = findMatch(p, links, free(p), hidden[p.date.slice(0, 7)]);
    result[p.id] = match.kind === 'none' ? { ...match, similar: findSimilar(p, free(p))?.description }
      : match.kind === 'group' ? { ...match, similar: similarForGroup(p, match.transaction, purchases, free(p)) }
      : match;
  }
  return result;
}

/** Como a compra entraria no mês com um toque */
export interface IncludePlan {
  category: Category;
  draft: TransactionDraft;
  /** Falta saber o cartão: a tela pergunta antes de incluir */
  needsCard: boolean;
}

/** A categoria usa cartão e ainda não se sabe qual foi: a tela pergunta antes */
export const needsCard = (category: Category, cards: CreditCard[], cardId?: string) =>
  CATEGORIES[category].card !== 'none' && cards.length > 0 && !cardId;

/**
 * Monta o lançamento da compra: nome, categoria e tag do vínculo da loja ou, sem vínculo, Cartão de Crédito com a
 * tag de costume. Devolve null quando só o formulário resolve (categoria escondida ou nenhum cartão cadastrado).
 */
export function planInclude(purchase: DetectedPurchase, { links, tagHistory, tags, cards, cardId, categories }: {
  links: InvoiceLink[];
  tagHistory: TagUse[];
  tags: Tag[];
  cards: CreditCard[];
  cardId?: string;
  /** Categorias visíveis no mês */
  categories: Category[];
}): IncludePlan | null {
  const link = linkOf(purchase, links);
  const category = link?.category ?? 'credit';
  const cardRule = CATEGORIES[category].card;
  if (category === 'income' || !categories.includes(category)) return null;
  if (cardRule === 'required' && cards.length === 0) return null;

  const description = (link?.appName ?? friendlyStore(purchase.store)).trim();
  const linkTag = tags.find(t => t.active && t.id === link?.tagId)?.id;
  return {
    category,
    needsCard: needsCard(category, cards, cardId),
    draft: {
      description,
      value: purchase.value,
      date: purchase.date,
      cardId: cardRule === 'none' ? undefined : cardId,
      tagId: linkTag ?? suggestTag(description, tagHistory, tags)?.tagId,
    },
  };
}

/**
 * Pode ser resolvida junto com as outras, sem o usuário olhar uma a uma. Grupo que se repete fica de fora:
 * o item também iria para os próximos meses, e isso o usuário confirma.
 */
export const isReady = (match?: DetectedMatch, plan?: IncludePlan | null, groupNeedsCard = false) =>
  match?.kind === 'same' || (match?.kind === 'group' && !match.transaction.recurring && !match.similar && !groupNeedsCard) || (match?.kind === 'none' && !match.similar && !!plan && !plan.needsCard);

/** Os mesmos dados do lançamento, só com o valor novo (é o que a rota de atualizar recebe) */
export const draftWithValue = (transaction: Transaction, value: number): TransactionDraft => ({
  description: transaction.description,
  value,
  date: transaction.date,
  cardId: transaction.cardId,
  totalInstallments: transaction.totalInstallments,
  currentInstallment: transaction.currentInstallment,
  recurring: transaction.recurring,
  tagId: transaction.tagId,
});

export type GroupItem = Omit<TransactionItem, 'id'>;

/** A compra como item do grupo. A tag é a do grupo; o cartão só vai quando é diferente do dele */
export const itemFor = (purchase: DetectedPurchase, group: Transaction, cardId?: string): GroupItem => ({
  description: friendlyStore(purchase.store).trim().slice(0, DESCRIPTION_MAX),
  value: purchase.value,
  date: purchase.date,
  cardId: CATEGORIES[group.category].card === 'none' || cardId === group.cardId ? undefined : cardId,
});

const draftWithItems = (group: Transaction, items: GroupItem[]): TransactionDraft => ({
  ...draftWithValue(group, sumValues(items.map(i => i.value))),
  items,
});

const itemsOf = (group: Transaction): GroupItem[] => (group.items ?? []).map(({ id: _id, ...item }) => item);

export const draftWithItem = (group: Transaction, item: GroupItem) => draftWithItems(group, [...itemsOf(group), item]);

/**
 * Tira do grupo o item que a compra virou, mantendo o que mudou nele depois. Os itens ganham IDs novos a cada gravação,
 * por isso a busca é pelo conteúdo. null = o item não está mais lá, ou é o único (um grupo não fica vazio).
 */
export function draftWithoutItem(group: Transaction, item: GroupItem): TransactionDraft | null {
  const items = itemsOf(group);
  const index = items.map(i => i.description === item.description && i.date === item.date && cents(i.value) === cents(item.value)).lastIndexOf(true);
  if (index < 0 || items.length === 1) return null;
  return draftWithItems(group, items.filter((_, i) => i !== index));
}
