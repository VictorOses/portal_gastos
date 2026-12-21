/**
 * Contas do Dashboard: só leitura sobre os meses que a API já calculou.
 * Saldo, meses derivados e categorias escondidas continuam sendo regra da API;
 * aqui só se compara o mês exibido com os anteriores para estimar e explicar.
 */
import { addMonths, format } from 'date-fns';
import { MonthView, Tag, Transaction } from '../types';
import { monthKeyToDate } from './finance';
import { isLastInstallment, toForecastMonth } from './forecast';
import { AVAILABLE_HIGH, AVAILABLE_MEDIUM } from './affordability';

export type Band = 'alta' | 'media' | 'baixa';
/** Meses anteriores usados nas médias (só meses que já acabaram) */
export const AVERAGE_MONTHS = 3;
/** Meses no gráfico "Quanto você guardou", contando o exibido */
export const SAVED_MONTHS = 6;
/** Próximos meses estimados em "O que vem por aí" */
export const UPCOMING_MONTHS = 3;
/** Posição do mês exibido em relação a hoje */
export type MonthTime = 'past' | 'current' | 'future';

const cents = (value: number) => Math.round(value * 100) / 100;

export const bandOf = (available: number): Band =>
  available >= AVAILABLE_HIGH ? 'alta' : available >= AVAILABLE_MEDIUM ? 'media' : 'baixa';

export const shiftMonth = (monthKey: string, offset: number) => format(addMonths(monthKeyToDate(monthKey), offset), 'yyyy-MM');

export const daysInMonth = (monthKey: string) => {
  const [year, month] = monthKey.split('-').map(Number);
  return new Date(year, month, 0).getDate();
};

export function monthTime(monthKey: string, today: Date): MonthTime {
  const todayKey = format(today, 'yyyy-MM');
  return monthKey < todayKey ? 'past' : monthKey > todayKey ? 'future' : 'current';
}

/** Base das médias: os últimos meses que já acabaram (um mês em andamento ou futuro puxaria a média para baixo) */
export const averageBase = (previous: MonthView[], today: Date) =>
  previous.filter(m => monthTime(m.monthKey, today) === 'past').slice(-AVERAGE_MONTHS);

/** Mesmo "Disponível para guardar" do cartão de saldo */
export const availableOf = (month: MonthView) => Math.max(0, month.totals.balance - month.targetReserve);

const isInstallment = (t: Transaction) => (t.totalInstallments ?? 1) > 1;
const isCommitted = (t: Transaction) => !!t.recurring || isInstallment(t);
const counts = (t: Transaction, month: MonthView) => t.category !== 'income' && !month.hiddenCategories.includes(t.category);
/** No compartilhado entra só a parte do usuário (mesma conta da API, em centavos) */
const own = (value: number, t: Transaction, month: MonthView) =>
  t.category === 'shared' ? Math.round(value * month.sharedPercent) / 100 : value;
const dayOf = (date: string) => Number(date.slice(8, 10));

/** Gastos que contam no saldo, cada um com o dia e a tag (nos agrupados, item a item) */
interface Spend { day: number; value: number; tagId?: string; committed: boolean }

function spends(month: MonthView): Spend[] {
  const list: Spend[] = [];
  for (const t of month.transactions) {
    if (!counts(t, month)) continue;
    const committed = isCommitted(t);
    if (t.items && t.items.length > 0) {
      for (const item of t.items) list.push({ day: dayOf(item.date), value: own(item.value, t, month), tagId: item.tagId ?? t.tagId, committed });
    } else {
      list.push({ day: dayOf(t.date), value: own(t.value, t, month), tagId: t.tagId, committed });
    }
  }
  return list;
}

const sum = (list: Spend[]) => cents(list.reduce((total, s) => total + s.value, 0));
/** Meses anteriores sem nenhum gasto (antes de começar a usar o app) não entram nas médias */
const withSpending = (months: MonthView[]) => months.filter(m => spends(m).length > 0);

/** Média do gasto do dia a dia (fora de recorrentes e parcelas) depois de um dia do mês */
export function everydayAfterDay(previous: MonthView[], day: number) {
  const used = withSpending(previous);
  if (used.length === 0) return { value: 0, months: 0 };
  const total = used.reduce((acc, m) => acc + sum(spends(m).filter(s => !s.committed && s.day > day)), 0);
  return { value: cents(total / used.length), months: used.length };
}

export interface Closing {
  time: MonthTime;
  /** Disponível para guardar hoje (passado: como fechou) */
  now: number;
  /** Quanto ainda deve sair no dia a dia até o fim do mês (só no mês atual) */
  remaining: number;
  /** Estimativa de fechamento, já sem o mínimo de zero (negativo = vai faltar) */
  estimate: number;
  band: Band;
  daysLeft: number;
  basedOn: number;
}

/**
 * Como o mês exibido vai fechar.
 * Atual: disponível de hoje menos o que costuma sair no dia a dia nos dias que faltam.
 * Futuro: salário (o do mês ou o último conhecido) menos reserva, compromissos e dia a dia médio.
 * Passado: o que sobrou de fato.
 */
export function closingOf(month: MonthView, previous: MonthView[], today: Date): Closing {
  const time = monthTime(month.monthKey, today);
  const now = availableOf(month);
  if (time === 'past') return { time, now, remaining: 0, estimate: now, band: bandOf(now), daysLeft: 0, basedOn: 0 };

  if (time === 'current') {
    const day = today.getDate();
    const remaining = everydayAfterDay(previous, day);
    const estimate = cents(month.totals.balance - month.targetReserve - remaining.value);
    return { time, now, remaining: remaining.value, estimate, band: bandOf(estimate), daysLeft: daysInMonth(month.monthKey) - day, basedOn: remaining.months };
  }

  const everyday = everydayAfterDay(previous, 0);
  const estimate = futureAvailable(month, referenceSalary([month, ...[...previous].reverse()]), everyday.value);
  return { time, now, remaining: everyday.value, estimate, band: bandOf(estimate), daysLeft: daysInMonth(month.monthKey), basedOn: everyday.months };
}

/** Salário do mês, ou o do mês mais recente que tem salário */
export function referenceSalary(newestFirst: MonthView[]) {
  return newestFirst.find(m => m.salary > 0)?.salary ?? 0;
}

/** Estimativa do disponível de um mês ainda não vivido (mesma conta do "Posso comprar?") */
export function futureAvailable(month: MonthView, salary: number, everyday: number) {
  const committed = toForecastMonth(month).total;
  const income = month.salary > 0 ? month.salary : salary;
  return cents(income - month.targetReserve - committed - everyday);
}

export interface PacePoint { day: number; current?: number; usual?: number }

/** Gasto acumulado dia a dia; meses mais curtos repetem o último valor */
function cumulative(month: MonthView, days: number) {
  const perDay = new Array(days + 1).fill(0);
  for (const s of spends(month)) perDay[Math.min(Math.max(s.day, 1), days)] += s.value;
  const result: number[] = [];
  let acc = 0;
  for (let d = 1; d <= days; d++) {
    acc += perDay[d];
    result.push(cents(acc));
  }
  return result;
}

export interface Pace {
  points: PacePoint[];
  /** Último dia com dado do mês exibido (hoje no mês atual, o último dia no passado) */
  untilDay: number;
  current: number;
  usual: number;
  difference: number;
  basedOn: number;
}

/** Ritmo do mês exibido contra a média dos meses anteriores, até o mesmo dia. Futuro não tem ritmo. */
export function paceOf(month: MonthView, previous: MonthView[], today: Date): Pace | null {
  const time = monthTime(month.monthKey, today);
  if (time === 'future') return null;
  const days = daysInMonth(month.monthKey);
  const untilDay = time === 'current' ? today.getDate() : days;
  const current = cumulative(month, days);
  const used = withSpending(previous);
  const usual = used.length === 0 ? null : (() => {
    const curves = used.map(m => cumulative(m, days));
    return current.map((_, i) => cents(curves.reduce((acc, c) => acc + c[i], 0) / curves.length));
  })();

  const points = current.map((value, i) => ({
    day: i + 1,
    current: i + 1 <= untilDay ? value : undefined,
    usual: usual ? usual[i] : undefined,
  }));
  const currentValue = current[untilDay - 1];
  const usualValue = usual ? usual[untilDay - 1] : 0;
  return { points, untilDay, current: currentValue, usual: usualValue, difference: cents(currentValue - usualValue), basedOn: used.length };
}

export interface TagDeviation { tagId: string | null; name: string; current: number; usual: number; difference: number }

/** Tags que mais se afastaram da média dos meses anteriores, até o mesmo dia do mês */
export function tagDeviations(month: MonthView, previous: MonthView[], tags: Tag[], untilDay: number, limit = 3): TagDeviation[] {
  const byTag = (m: MonthView) => {
    const map = new Map<string | null, number>();
    for (const s of spends(m)) if (s.day <= untilDay) map.set(s.tagId ?? null, (map.get(s.tagId ?? null) ?? 0) + s.value);
    return map;
  };
  const used = withSpending(previous);
  if (used.length === 0) return [];
  const current = byTag(month);
  const others = used.map(byTag);
  const keys = new Set<string | null>([...current.keys(), ...others.flatMap(m => [...m.keys()])]);
  const name = (id: string | null) => (id === null ? 'Sem tag' : tags.find(t => t.id === id)?.name ?? 'Tag excluída');

  return [...keys]
    .map(tagId => {
      const now = cents(current.get(tagId) ?? 0);
      const usual = cents(others.reduce((acc, m) => acc + (m.get(tagId) ?? 0), 0) / others.length);
      return { tagId, name: name(tagId), current: now, usual, difference: cents(now - usual) };
    })
    .filter(d => Math.abs(d.difference) >= 1)
    .sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference))
    .slice(0, limit);
}

export interface SavedMonth { monthKey: string; value: number; band: Band; estimate: boolean }

/**
 * Quanto sobrou para guardar em cada mês, terminando no exibido.
 * O mês exibido, se ainda não acabou, entra com a estimativa de fechamento.
 * Meses antes de começar a usar o app (sem salário nem lançamentos) ficam de fora.
 */
export function savedByMonth(months: MonthView[], closing: Closing): SavedMonth[] {
  const last = months[months.length - 1];
  return months
    .filter(m => m.salary > 0 || m.transactions.length > 0)
    .map(m => {
      const isShown = m.monthKey === last.monthKey && closing.time !== 'past';
      const value = isShown ? Math.max(0, closing.estimate) : availableOf(m);
      return { monthKey: m.monthKey, value, band: bandOf(value), estimate: isShown };
    });
}

export interface UpcomingMonth { monthKey: string; available: number; band: Band; committed: number }
export interface FreedInstallments { monthKey: string; count: number; value: number }

/** Próximos meses: disponível estimado e a próxima leva de parcelas que termina (base = meses da média) */
export function upcomingOf(month: MonthView, next: MonthView[], base: MonthView[]) {
  const salary = referenceSalary([month, ...[...base].reverse()]);
  const everyday = everydayAfterDay(base, 0).value;
  const months: UpcomingMonth[] = next.map(m => {
    const available = futureAvailable(m, salary, everyday);
    return { monthKey: m.monthKey, available, band: bandOf(available), committed: toForecastMonth(m).total };
  });

  let freed: FreedInstallments | null = null;
  for (const m of [month, ...next]) {
    const ending = toForecastMonth(m).installments.filter(isLastInstallment);
    if (ending.length > 0) {
      freed = { monthKey: m.monthKey, count: ending.length, value: cents(ending.reduce((acc, i) => acc + i.value, 0)) };
      break;
    }
  }
  return { months, freed, everyday, salary };
}
