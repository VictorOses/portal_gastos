import { MonthView, Transaction } from '../types';

/** Um valor já comprometido num mês (no compartilhado, só a parte do usuário) */
export interface CommittedItem {
  id: string;
  description: string;
  value: number;
  /** Preenchidos só em parcelamentos */
  installment?: number;
  totalInstallments?: number;
}

export interface ForecastMonth {
  monthKey: string;
  recurring: CommittedItem[];
  installments: CommittedItem[];
  total: number;
  /** Salário do mês (referência visual na barra; não entra no cálculo do forecast) */
  salary: number;
}

const isInstallment = (t: Transaction) => (t.totalInstallments ?? 1) > 1;

export const sumCents = (values: number[]) => values.reduce((total, v) => total + Math.round(v * 100), 0) / 100;

/**
 * Só o que já está certo no mês: parcelas e lançamentos recorrentes.
 * Gastos avulsos, entradas e seções escondidas ficam de fora. Conta também a parte do usuário no que outra pessoa divide com ele.
 */
export function toForecastMonth(month: MonthView): ForecastMonth {
  const isCommitted = (t: Transaction) => !!t.recurring || isInstallment(t);
  const committed = month.transactions.filter(t => t.category !== 'income' && !month.hiddenCategories.includes(t.category) && isCommitted(t));

  const toItem = (t: Transaction, percent: number): CommittedItem => ({
    id: t.id,
    description: t.description,
    value: t.category === 'shared' ? Math.round(t.value * percent) / 100 : t.value,
    installment: isInstallment(t) ? t.currentInstallment ?? 1 : undefined,
    totalInstallments: isInstallment(t) ? t.totalInstallments : undefined,
  });

  const { received } = month;
  const itemsOf = (test: (t: Transaction) => boolean) => [
    ...committed.filter(test).map(t => toItem(t, month.sharedPercent)),
    ...(received?.transactions ?? []).filter(t => isCommitted(t) && test(t)).map(t => toItem(t, received!.percent)),
  ];
  const installments = itemsOf(isInstallment);
  const recurring = itemsOf(t => !isInstallment(t));

  return {
    monthKey: month.monthKey,
    recurring,
    installments,
    total: sumCents([...recurring, ...installments].map(i => i.value)),
    salary: month.salary,
  };
}

export const isLastInstallment = (item: CommittedItem) => !!item.totalInstallments && item.installment === item.totalInstallments;
