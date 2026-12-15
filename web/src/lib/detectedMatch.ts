import { DetectedPurchase, InvoiceLink, Transaction, TransactionDraft } from '../types';
import { merchantKey } from './reconcile';

/**
 * Relação entre um aviso de compra e um lançamento que já existe no mês.
 * Nasce de um vínculo (o mesmo da conciliação de fatura: loja -> nome no app).
 * - none: sem vínculo, ou o vínculo não achou um lançamento único; o aviso segue o fluxo normal (Incluir)
 * - same: o lançamento existe com o mesmo valor; basta conferir
 * - different: existe, mas com outro valor; dá para atualizar o valor
 */
export type DetectedMatch =
  | { kind: 'none'; linkName?: string }
  | { kind: 'same' | 'different'; transaction: Transaction; linkName: string };

const cents = (value: number) => Math.round(value * 100);
const normalizeName = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Procura no mês da compra o lançamento que o vínculo da loja aponta (pelo nome no app).
 * Lançamentos agrupados (com itens), receitas e nomes repetidos com valores diferentes ficam de fora:
 * nesses casos não dá para saber qual atualizar, então o usuário usa Vincular ou Incluir.
 */
export function findMatch(purchase: DetectedPurchase, links: InvoiceLink[], monthTransactions: Transaction[]): DetectedMatch {
  const storeKey = merchantKey(purchase.store);
  const link = links.find(l => !l.ignore && !!l.appName && merchantKey(l.description) === storeKey);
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
