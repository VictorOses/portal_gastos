/**
 * Estimativas usadas pelo Dashboard e pelo "Posso comprar?": quanto deve sobrar para guardar em cada mês.
 * Só leitura sobre os meses que a API já calculou; nada é salvo.
 */
import { format } from 'date-fns';
import { MonthView, Transaction } from '../types';
import { MonthRoom } from './affordability';
import { sumCents, toForecastMonth } from './forecast';

/** Meses anteriores usados como referência (só meses que já acabaram) */
export const HISTORY_MONTHS = 3;
/** Posição de um mês em relação a hoje */
export type MonthTime = 'past' | 'current' | 'future';

const cents = (value: number) => Math.round(value * 100) / 100;

export const daysInMonth = (monthKey: string) => {
  const [year, month] = monthKey.split('-').map(Number);
  return new Date(year, month, 0).getDate();
};

export function monthTime(monthKey: string, today: Date): MonthTime {
  const todayKey = format(today, 'yyyy-MM');
  return monthKey < todayKey ? 'past' : monthKey > todayKey ? 'future' : 'current';
}

const counts = (t: Transaction, month: MonthView) => t.category !== 'income' && !month.hiddenCategories.includes(t.category);
/** No compartilhado entra só a parte do usuário (mesma conta da API, em centavos) */
const own = (value: number, t: Transaction, month: MonthView) =>
  t.category === 'shared' ? Math.round(value * month.sharedPercent) / 100 : value;
const dayOf = (date: string) => Number(date.slice(8, 10));

/** Recorrente ou parcela: já se sabe que vem, não é gasto do dia a dia */
const isCommitted = (t: Transaction) => !!t.recurring || (t.totalInstallments ?? 1) > 1;
const recurringKey = (t: Transaction) => `${t.category}|${t.description.trim().toLowerCase()}`;
const receivedKey = (t: Transaction) => `recebido|${recurringKey(t)}`;

/** Gastos que contam no saldo, cada um com o dia e a tag (nos agrupados, item a item) */
export interface Spend { day: number; value: number; tagId?: string; committed: boolean }

/** @param recurring gastos que hoje se repetem: nos meses antigos podem não ter a marcação, mas já eram fixos */
export function spends(month: MonthView, recurring?: Set<string>): Spend[] {
  const list: Spend[] = [];
  for (const t of month.transactions) {
    if (!counts(t, month)) continue;
    const committed = isCommitted(t) || !!recurring?.has(recurringKey(t));
    if (t.items && t.items.length > 0) {
      for (const item of t.items) list.push({ day: dayOf(item.date), value: own(item.value, t, month), tagId: item.tagId ?? t.tagId, committed });
    } else {
      list.push({ day: dayOf(t.date), value: own(t.value, t, month), tagId: t.tagId, committed });
    }
  }
  // O que outra pessoa divide com o usuário: só a parte dele, e sem tag (as tags são de quem lançou)
  const { received } = month;
  for (const t of received?.transactions ?? []) {
    const committed = isCommitted(t) || !!recurring?.has(receivedKey(t));
    for (const part of t.items?.length ? t.items : [t]) {
      list.push({ day: dayOf(part.date), value: Math.round(part.value * received!.percent) / 100, committed });
    }
  }
  return list;
}

/** Meses anteriores sem nenhum gasto (antes de começar a usar o app) não servem de referência */
export const withSpending = (months: MonthView[]) => months.filter(m => spends(m).length > 0);

/** Valor do meio: uma compra grande e única não puxa o resultado, como puxaria a média */
function median(values: number[]) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return cents(sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2);
}

export interface MonthEstimate extends MonthRoom {
  /** Salário do mês ou, se ainda não informado, o último conhecido */
  salary: number;
}

export interface Estimates {
  /** Gasto típico do dia a dia em um mês inteiro, fora de recorrentes e parcelas */
  everyday: number;
  /** Quantos meses anteriores serviram de referência (0 = sem histórico) */
  basedOn: number;
  months: Map<string, MonthEstimate>;
}

/**
 * Percorre os meses em ordem, passando de um para o outro o que fica na conta (mesma regra da API: a reserva,
 * ou o saldo do próprio mês se for menor). Passado: o que sobrou de fato. Atual: o disponível de hoje menos o que
 * costuma sair nos dias que faltam. Futuro: entradas menos reserva, compromissos e dia a dia.
 * @param timeline meses seguidos, do mais antigo ao mais novo
 * @param currentWhenNoHistory sem meses anteriores, usa o que já foi gasto no mês atual como dia a dia
 */
export function estimateMonths(timeline: MonthView[], today: Date, { currentWhenNoHistory = false } = {}): Estimates {
  const isPast = (m: MonthView) => monthTime(m.monthKey, today) === 'past';
  const recurring = new Set(timeline.filter(m => !isPast(m)).flatMap(m => [
    ...m.transactions.filter(t => t.recurring).map(recurringKey),
    ...(m.received?.transactions ?? []).filter(t => t.recurring).map(receivedKey),
  ]));
  const everydayOf = (m: MonthView, afterDay = 0, days = 31) => cents(spends(m, recurring)
    // Dia 31 em um mês de 30 dias equivale ao último dia
    .filter(s => !s.committed && Math.min(s.day, days) > afterDay)
    .reduce((total, s) => total + s.value, 0));

  const history = withSpending(timeline.filter(isPast).slice(-HISTORY_MONTHS));
  const current = timeline.find(m => monthTime(m.monthKey, today) === 'current');
  const everyday = history.length === 0 && currentWhenNoHistory && current ? everydayOf(current) : median(history.map(m => everydayOf(m)));

  const months = new Map<string, MonthEstimate>();
  let salary = 0;
  let carry: number | null = null;
  for (const m of timeline) {
    const time = monthTime(m.monthKey, today);
    const reserve = m.targetReserve;
    const forecast = toForecastMonth(m);
    const committed = forecast.total;
    if (m.salary > 0) salary = m.salary;

    // Entradas e gastos do próprio mês, sem o que veio do anterior
    let income = cents(m.totals.income - m.carryOverBalance);
    let spent = m.totals.expenses;
    let carryOver = m.carryOverBalance;
    let monthEveryday = 0;
    if (time === 'current') {
      const day = today.getDate();
      const days = daysInMonth(m.monthKey);
      // O que já está lançado para os próximos dias faz parte desse gasto típico: não desconta duas vezes
      monthEveryday = Math.max(0, cents(median(history.map(h => everydayOf(h, day, days))) - everydayOf(m, day, days)));
      spent += monthEveryday;
    } else if (time === 'future') {
      if (m.salary <= 0) income += salary;
      monthEveryday = Math.max(everyday, everydayOf(m));
      spent = committed + monthEveryday;
      if (!m.carryOverBalanceInformed) carryOver = carry ?? Math.min(income - spent, reserve);
    }

    months.set(m.monthKey, {
      monthKey: m.monthKey, salary: m.salary > 0 ? m.salary : salary, income: cents(income), carryOver: cents(carryOver), reserve, committed,
      installments: sumCents(forecast.installments.map(i => i.value)),
      everyday: monthEveryday, available: cents(income + carryOver - spent - reserve),
    });
    carry = Math.min(cents(income - spent), reserve);
  }
  return { everyday, basedOn: history.length, months };
}
