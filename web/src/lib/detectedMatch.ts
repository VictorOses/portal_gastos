import { Category, CreditCard, DetectedPurchase, InvoiceLink, Tag, Transaction, TransactionDraft } from '../types';
import { CATEGORIES } from './categories';
import { merchantKey } from './reconcile';
import { suggestTag, TagUse } from './tagSuggestion';
import { friendlyStore } from './utils';

/**
 * Relação entre um aviso de compra e um lançamento que já existe no mês.
 * Nasce de um vínculo (o mesmo da conciliação de fatura: loja -> nome no app).
 * - none: sem vínculo, ou o vínculo não achou um lançamento único; o aviso segue o fluxo normal (Incluir).
 *   `similar` é o nome de um lançamento do mesmo dia e valor: pode ser a mesma compra, lançada à mão
 * - same: o lançamento existe com o mesmo valor; basta conferir
 * - different: existe, mas com outro valor; dá para atualizar o valor
 */
export type DetectedMatch =
  | { kind: 'none'; linkName?: string; similar?: string }
  | { kind: 'same' | 'different'; transaction: Transaction; linkName: string };

const cents = (value: number) => Math.round(value * 100);
const normalizeName = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');

/** Vínculo salvo para a loja da compra (o mesmo da conciliação de fatura) */
const linkOf = (purchase: DetectedPurchase, links: InvoiceLink[]) =>
  links.find(l => !l.ignore && !!l.appName && merchantKey(l.description) === merchantKey(purchase.store));

/**
 * Procura no mês da compra o lançamento que o vínculo da loja aponta (pelo nome no app).
 * Lançamentos agrupados (com itens), receitas e nomes repetidos com valores diferentes ficam de fora:
 * nesses casos não dá para saber qual atualizar, então o usuário usa Vincular ou Incluir.
 */
export function findMatch(purchase: DetectedPurchase, links: InvoiceLink[], monthTransactions: Transaction[]): DetectedMatch {
  const link = linkOf(purchase, links);
  if (!link?.appName) return { kind: 'none' };

  const name = normalizeName(link.appName);
  const candidates = monthTransactions.filter(
    t => t.category !== 'income' && !t.items?.length && normalizeName(t.description) === name,
  );

  const sameValue = candidates.find(t => cents(t.value) === cents(purchase.value));
  if (sameValue) return { kind: 'same', transaction: sameValue, linkName: link.appName };
  if (candidates.length === 1) return { kind: 'different', transaction: candidates[0], linkName: link.appName };
  return { kind: 'none', linkName: link.appName };
}

/** Lançamento do mesmo dia e valor (ou grupo com um item assim) */
const findSimilar = (purchase: DetectedPurchase, monthTransactions: Transaction[]) =>
  monthTransactions.find(t => t.category !== 'income' && [t, ...(t.items ?? [])].some(
    x => x.date === purchase.date && cents(x.value) === cents(purchase.value),
  ));

/**
 * Compara todos os avisos pendentes com os lançamentos. Cada lançamento vale para uma compra só: o que já responde
 * por outra (incluída ou pendente) sai da disputa, senão a segunda ida à mesma loja pareceria já lançada.
 */
export function matchAll(purchases: DetectedPurchase[], links: InvoiceLink[], months: Record<string, Transaction[]>) {
  const taken = new Set<string>();
  const free = (p: DetectedPurchase) => (months[p.date.slice(0, 7)] ?? []).filter(t => !taken.has(t.id));

  for (const p of purchases.filter(x => x.status === 'included')) {
    const match = findMatch(p, links, free(p));
    const transaction = match.kind === 'same' ? match.transaction : findSimilar(p, free(p));
    // Um grupo pode responder por várias compras: continua disponível
    if (transaction && !transaction.items?.length) taken.add(transaction.id);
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
    const match = findMatch(p, links, free(p));
    result[p.id] = match.kind === 'none' ? { ...match, similar: findSimilar(p, free(p))?.description } : match;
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
    needsCard: cardRule !== 'none' && cards.length > 0 && !cardId,
    draft: {
      description,
      value: purchase.value,
      date: purchase.date,
      cardId: cardRule === 'none' ? undefined : cardId,
      tagId: linkTag ?? suggestTag(description, tagHistory, tags)?.tagId,
    },
  };
}

/** Pode ser resolvida junto com as outras, sem o usuário olhar uma a uma */
export const isReady = (match?: DetectedMatch, plan?: IncludePlan | null) =>
  match?.kind === 'same' || (match?.kind === 'none' && !match.similar && !!plan && !plan.needsCard);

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
