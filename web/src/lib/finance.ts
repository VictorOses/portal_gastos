// As regras de negócio (meses em cadeia, saldo anterior, totais) ficam na API:
// api/ApiPortalGastos.Application/Financas/ResolvedorDeMeses.cs
// Aqui ficam só utilitários de data usados na interface.

export type { Totals, HistoryPoint } from '../types';

export function monthKeyToDate(monthKey: string) {
  const [year, month] = monthKey.split('-').map(Number);
  return new Date(year, month - 1, 1);
}

export function lastDayOfMonth(monthKey: string) {
  const [year, month] = monthKey.split('-').map(Number);
  return new Date(year, month, 0).getDate();
}
