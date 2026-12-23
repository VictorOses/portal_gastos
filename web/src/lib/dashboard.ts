/**
 * Contas do Dashboard: só leitura sobre os meses que a API já calculou.
 * Saldo, meses derivados e categorias escondidas continuam sendo regra da API;
 * aqui só se compara o mês exibido com os anteriores para estimar e explicar.
 */
import { addMonths, format } from 'date-fns';
import { MonthView, Tag } from '../types';
import { monthKeyToDate } from './finance';
import { isLastInstallment, toForecastMonth } from './forecast';
import { AVAILABLE_HIGH, AVAILABLE_MEDIUM } from './affordability';
import { Estimates, HISTORY_MONTHS, MonthTime, daysInMonth, monthTime, spends, withSpending } from './estimates';

export type Band = 'alta' | 'media' | 'baixa';
/** Meses no gráfico "Quanto você guardou", contando o exibido */
export const SAVED_MONTHS = 6;
/** Próximos meses estimados em "O que vem por aí" */
export const UPCOMING_MONTHS = 3;

const cents = (value: number) => Math.round(value * 100) / 100;

export const bandOf = (available: number): Band =>
  available >= AVAILABLE_HIGH ? 'alta' : available >= AVAILABLE_MEDIUM ? 'media' : 'baixa';

export const shiftMonth = (monthKey: string, offset: number) => format(addMonths(monthKeyToDate(monthKey), offset), 'yyyy-MM');

/** Base das médias: os últimos meses que já acabaram (um mês em andamento ou futuro puxaria a média para baixo) */
export const averageBase = (previous: MonthView[], today: Date) =>
  previous.filter(m => monthTime(m.monthKey, today) === 'past').slice(-HISTORY_MONTHS);

/** Mesmo "Disponível para guardar" do cartão de saldo */
export const availableOf = (month: MonthView) => Math.max(0, month.totals.balance - month.targetReserve);

export interface Closing {
  time: MonthTime;
  /** Disponível para guardar hoje (passado: como fechou) */
  now: number;
  /** Quanto ainda deve sair no dia a dia até o fim do mês (futuro: no mês todo) */
  remaining: number;
  /** Estimativa de fechamento, já sem o mínimo de zero (negativo = vai faltar) */
  estimate: number;
  band: Band;
  daysLeft: number;
  basedOn: number;
}

/** Como o mês exibido vai fechar (passado: o que sobrou de fato). As contas estão em estimates.ts. */
export function closingOf(month: MonthView, estimates: Estimates, today: Date): Closing {
  const time = monthTime(month.monthKey, today);
  const now = availableOf(month);
  const estimated = estimates.months.get(month.monthKey);
  if (time === 'past' || !estimated) return { time, now, remaining: 0, estimate: now, band: bandOf(now), daysLeft: 0, basedOn: 0 };

  const day = time === 'current' ? today.getDate() : 0;
  const { available: estimate, everyday: remaining } = estimated;
  return { time, now, remaining, estimate, band: bandOf(estimate), daysLeft: daysInMonth(month.monthKey) - day, basedOn: estimates.basedOn };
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
    .filter(m => m.salary > 0 || m.transactions.length > 0 || !!m.received?.transactions.length)
    .map(m => {
      const isShown = m.monthKey === last.monthKey && closing.time !== 'past';
      const value = isShown ? Math.max(0, closing.estimate) : availableOf(m);
      return { monthKey: m.monthKey, value, band: bandOf(value), estimate: isShown };
    });
}

export interface UpcomingMonth { monthKey: string; available: number; band: Band; committed: number }
export interface FreedInstallments { monthKey: string; count: number; value: number }

/** Próximos meses: disponível estimado e a próxima leva de parcelas que termina */
export function upcomingOf(month: MonthView, next: MonthView[], estimates: Estimates) {
  const months: UpcomingMonth[] = next.map(m => {
    const available = estimates.months.get(m.monthKey)?.available ?? 0;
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
  return { months, freed, everyday: estimates.everyday, salary: estimates.months.get(month.monthKey)?.salary ?? 0 };
}
