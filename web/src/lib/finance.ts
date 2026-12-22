// As regras de negócio (meses em cadeia, saldo anterior, totais) ficam na API:
// api/ApiPortalGastos.Application/Financas/ResolvedorDeMeses.cs
// Aqui ficam só utilitários de data e de cartão usados na interface.

import type { Transaction } from '../types';

export type { Totals, HistoryPoint } from '../types';

export const dayOf = (date: string) => Number(date.slice(8, 10));

/** Data do dia escolhido no mês; dia que não existe nele vira o último, e fora de 1 a 31 vira ''. */
export const dateWithDay = (monthKey: string, day: number) =>
  day >= 1 && day <= 31 ? `${monthKey}-${String(Math.min(day, lastDayOfMonth(monthKey))).padStart(2, '0')}` : '';

/** Cartões usados por um lançamento, sem repetir; undefined = há algo sem cartão. Item sem cartão próprio usa o do grupo. */
export const cardsOf = (t: Pick<Transaction, 'cardId' | 'items'>): (string | undefined)[] =>
  [...new Set(t.items?.length ? t.items.map(i => i.cardId || t.cardId || undefined) : [t.cardId || undefined])];

/** Quanto do lançamento está em um cartão (valor cheio, também nos compartilhados) */
export const valueOnCard = (t: Pick<Transaction, 'cardId' | 'items' | 'value'>, cardId: string) =>
  t.items?.length
    ? t.items.reduce((total, i) => total + ((i.cardId || t.cardId) === cardId ? Math.round(i.value * 100) : 0), 0) / 100
    : t.cardId === cardId ? t.value : 0;

export function monthKeyToDate(monthKey: string) {
  const [year, month] = monthKey.split('-').map(Number);
  return new Date(year, month - 1, 1);
}

export function lastDayOfMonth(monthKey: string) {
  const [year, month] = monthKey.split('-').map(Number);
  return new Date(year, month, 0).getDate();
}
