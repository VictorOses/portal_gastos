import type { Category, Transaction } from '../types';

/** Uma linha da lista por dia: um lançamento simples ou um item de grupo, no dia dele */
export interface DayEntry {
  key: string;
  transactionId: string;
  itemId?: string;
  /** Nome do grupo de onde veio o item */
  group?: string;
  category: Category;
  date: string;
  description: string;
  value: number;
  /** Quanto conta para o usuário: nos compartilhados, só a parte dele */
  mine: number;
  cardId?: string;
  tagId?: string;
  installment?: string;
  recurring?: boolean;
  /** Quem lançou, quando não foi você */
  from?: string;
}

export interface DayGroup {
  date: string;
  entries: DayEntry[];
  /** Gasto do dia em reais (entradas não contam) */
  spent: number;
}

const cents = (value: number) => Math.round(value * 100);

/** Separa os grupos em itens. Com cartão informado, fica só o que está nele, pelo valor cheio (como na fatura). */
export function dayEntries(transactions: Transaction[], sharedPercent: number, cardId?: string): DayEntry[] {
  return transactions.flatMap((t): DayEntry[] => {
    const mineOf = (value: number) => (t.category === 'shared' && !cardId ? Math.round(value * sharedPercent) / 100 : value);
    const base = { transactionId: t.id, category: t.category };
    if (!t.items?.length) {
      return [{
        ...base, key: t.id, date: t.date, description: t.description, value: t.value, mine: mineOf(t.value),
        cardId: t.cardId || undefined, tagId: t.tagId, recurring: t.recurring,
        installment: t.totalInstallments ? `${t.currentInstallment}/${t.totalInstallments}` : undefined,
      }];
    }
    return t.items.map(i => ({
      ...base, key: `${t.id}:${i.id}`, itemId: i.id, group: t.description, date: i.date, description: i.description, value: i.value,
      mine: mineOf(i.value), cardId: i.cardId || t.cardId || undefined, tagId: i.tagId || t.tagId, recurring: t.recurring,
    }));
  }).filter(e => !cardId || e.cardId === cardId);
}

/** Junta por dia, do mais recente para o mais antigo */
export function groupByDay(entries: DayEntry[]): DayGroup[] {
  const byDate = new Map<string, DayEntry[]>();
  // Do último lançado para o primeiro, dentro do mesmo dia
  for (const entry of [...entries].reverse()) byDate.set(entry.date, [...(byDate.get(entry.date) ?? []), entry]);
  return [...byDate]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, list]) => ({
      date,
      entries: list,
      spent: list.reduce((sum, e) => sum + (e.category === 'income' ? 0 : cents(e.mine)), 0) / 100,
    }));
}
