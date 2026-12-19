import { useEffect, useState } from 'react';
import { CalendarRange, ChevronRight } from 'lucide-react';
import { addMonths, format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { api } from '../lib/api';
import { monthKeyToDate } from '../lib/finance';
import { ForecastMonth, isLastInstallment, sumCents, toForecastMonth } from '../lib/forecast';
import { cn, formatCurrency } from '../lib/utils';
import { MonthView } from '../types';

const HORIZON = 12;
const INSTALLMENT_OPTIONS = [2, 3, 4, 5, 6, 8, 10, 12];
/** Listras, para a simulação não depender só da cor */
const SIMULATION_FILL = 'repeating-linear-gradient(45deg, #f59e0b 0 4px, #b45309 4px 6px)';

const inputClass = "w-full min-h-[44px] bg-canvas border border-line rounded-xl px-3 placeholder:text-gray-400 focus:outline-none focus:border-accent transition-colors";
const focusClass = "focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70";

const monthName = (key: string, pattern: string) => format(monthKeyToDate(key), pattern, { locale: ptBR });

function Line({ title, detail, value, valueClass, last }: {
  title: string;
  detail?: string;
  value: string;
  valueClass?: string;
  last?: boolean;
}) {
  return (
    <div className="flex justify-between gap-3 py-2 border-t border-line text-sm">
      <span className="min-w-0">
        {title}
        {last && <span className="ml-1.5 text-xs font-bold text-emerald-300">última</span>}
        {detail && <span className="block text-xs text-gray-400">{detail}</span>}
      </span>
      <span className={cn("font-bold tabular-nums whitespace-nowrap", valueClass)}>{value}</span>
    </div>
  );
}

/** Quanto dos próximos meses já está comprometido em parcelas e recorrentes, contando a partir do mês exibido. */
export function ForecastPanel({ month }: { month: MonthView }) {
  const [months, setMonths] = useState<ForecastMonth[] | null>(null);
  const [error, setError] = useState(false);
  const [range, setRange] = useState(6);
  const [selected, setSelected] = useState(0);
  const [amount, setAmount] = useState('');
  const [times, setTimes] = useState(6);

  // Recarrega quando o mês exibido muda ou é editado
  useEffect(() => {
    let cancelled = false;
    setError(false);
    const start = monthKeyToDate(month.monthKey);
    const keys = Array.from({ length: HORIZON }, (_, i) => format(addMonths(start, i + 1), 'yyyy-MM'));
    Promise.all(keys.map(key => api.getMonth(key)))
      .then(list => !cancelled && setMonths(list.map(toForecastMonth)))
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, [month]);

  const simulated = Math.max(0, Number(amount.replace(',', '.')) || 0);
  const extraOf = (index: number) => (simulated > 0 && index < times ? Math.round((simulated / times) * 100) / 100 : 0);

  const visible = (months ?? []).slice(0, range);
  const current = visible[Math.min(selected, visible.length - 1)];
  const currentIndex = current ? visible.indexOf(current) : 0;
  const max = Math.max(1, ...visible.map((m, i) => m.total + extraOf(i)), ...visible.map(m => m.salary));
  const isEmpty = visible.every((m, i) => m.total + extraOf(i) === 0);

  // Parcelamentos que acabam no período (inclui os que terminam no próprio mês exibido)
  const endings = months
    ? [toForecastMonth(month), ...visible.slice(0, -1)].flatMap(m =>
      m.installments.filter(isLastInstallment).map(item => ({ monthKey: m.monthKey, item })))
    : [];

  const total = current ? sumCents([current.total, extraOf(currentIndex)]) : 0;
  const leftover = sumCents([month.salary, -total]);

  return (
    <section className="card-elevated bg-surface border border-line rounded-3xl p-5 md:p-6" aria-labelledby="forecast-title">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-accent/15 text-accent-soft flex items-center justify-center shrink-0">
            <CalendarRange className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 id="forecast-title" className="text-sm font-bold font-display text-gray-100">Próximos meses</h3>
            <p className="text-xs text-gray-400 mt-0.5">Já comprometido em parcelas e recorrentes</p>
          </div>
        </div>
        <div className="flex gap-1 bg-canvas border border-line rounded-xl p-1 shrink-0" role="group" aria-label="Quantidade de meses">
          {[6, 12].map(n => (
            <button
              key={n}
              type="button"
              aria-pressed={range === n}
              onClick={() => setRange(n)}
              className={cn(
                "min-w-[44px] min-h-[44px] rounded-lg text-sm font-bold transition-colors",
                focusClass,
                range === n ? "bg-accent-solid text-white" : "text-gray-400 hover:text-white",
              )}
            >
              {n}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <p className="text-sm text-rose-400 py-8 text-center">Não foi possível carregar os próximos meses.</p>
      ) : !current ? (
        <p className="text-sm text-gray-400 py-8 text-center" role="status">Carregando…</p>
      ) : (
        <>
          {isEmpty && (
            <p className="text-sm text-gray-400 pb-3">
              Nada comprometido por enquanto. Parcelas e lançamentos marcados como recorrentes aparecem aqui.
            </p>
          )}

          <p className="flex flex-wrap gap-x-4 gap-y-1 pb-2 text-xs text-gray-400">
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-accent-solid" aria-hidden="true" />Recorrente</span>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-accent" aria-hidden="true" />Parcelas</span>
            <span className="flex items-center gap-1.5"><span className="w-3 border-t-2 border-dashed border-orange-400" aria-hidden="true" />Salário (referência)</span>
            {simulated > 0 && (
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: SIMULATION_FILL }} aria-hidden="true" />Simulação</span>
            )}
          </p>

          <ul>
            {visible.map((m, i) => {
              const extra = extraOf(i);
              const recurringCents = sumCents(m.recurring.map(item => item.value));
              const installmentsCents = sumCents(m.installments.map(item => item.value));
              return (
                <li key={m.monthKey}>
                  <button
                    type="button"
                    onClick={() => setSelected(i)}
                    aria-pressed={i === currentIndex}
                    aria-label={`${monthName(m.monthKey, 'MMMM yyyy')}: ${formatCurrency(sumCents([m.total, extra]))}`}
                    className={cn(
                      "w-full min-h-[44px] flex items-center gap-2 pr-2 border-l-2 rounded-xl text-left transition-colors",
                      focusClass,
                      i === currentIndex ? "bg-raised border-accent pl-2" : "border-transparent pl-2 hover:bg-white/5",
                    )}
                  >
                    <span className="w-12 shrink-0 text-xs font-semibold text-gray-300 capitalize">{monthName(m.monthKey, 'MMM/yy')}</span>
                    <span className="relative flex-1 min-w-0 flex h-4 rounded overflow-hidden bg-canvas" aria-hidden="true">
                      <span className="h-full bg-accent-solid" style={{ width: `${(recurringCents / max) * 100}%` }} />
                      <span className="h-full bg-accent" style={{ width: `${(installmentsCents / max) * 100}%` }} />
                      {extra > 0 && <span className="h-full" style={{ width: `${(extra / max) * 100}%`, background: SIMULATION_FILL }} />}
                      {m.salary > 0 && (
                        <span
                          className="absolute top-0 bottom-0 w-0 border-l-2 border-dashed border-orange-400 -translate-x-px"
                          style={{ left: `${(m.salary / max) * 100}%` }}
                        />
                      )}
                    </span>
                    <span className="shrink-0 text-xs font-bold tabular-nums">{formatCurrency(sumCents([m.total, extra]))}</span>
                    <ChevronRight
                      className={cn("w-3.5 h-3.5 shrink-0 text-accent-soft transition-opacity", i === currentIndex ? "opacity-100" : "opacity-0")}
                      aria-hidden="true"
                    />
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="mt-4" aria-live="polite">
            <h4 className="text-sm font-bold font-display mb-1 first-letter:uppercase">
              {monthName(current.monthKey, 'MMMM yyyy')} · {formatCurrency(total)}
            </h4>
            {current.recurring.length > 0 && (
              <Line
                title="Recorrentes"
                detail={current.recurring.map(item => item.description).join(', ')}
                value={formatCurrency(sumCents(current.recurring.map(item => item.value)))}
              />
            )}
            {current.installments.map(item => (
              <div key={item.id}>
                <Line
                  title={item.description}
                  detail={`parcela ${item.installment} de ${item.totalInstallments}`}
                  value={formatCurrency(item.value)}
                  last={isLastInstallment(item)}
                />
              </div>
            ))}
            {extraOf(currentIndex) > 0 && (
              <Line title="Simulação" detail={`parcela ${currentIndex + 1} de ${times}`} value={formatCurrency(extraOf(currentIndex))} />
            )}
            {month.salary > 0 && (
              <Line
                title="Estimativa de sobra"
                detail={`Com o salário de ${monthName(month.monthKey, 'MMMM')} (${formatCurrency(month.salary)}), sem os gastos do dia a dia`}
                value={formatCurrency(leftover)}
                valueClass={leftover < 0 ? "text-rose-300" : "text-emerald-300"}
              />
            )}
          </div>

          {endings.length > 0 && (
            <div className="mt-4">
              <h4 className="text-sm font-bold font-display mb-1">Parcelas que terminam</h4>
              {endings.map(({ monthKey, item }) => (
                <div key={`${monthKey}-${item.id}`}>
                  <Line
                    title={`${monthName(monthKey, 'MMM/yy')} · ${item.description}`}
                    detail={`a partir de ${format(addMonths(monthKeyToDate(monthKey), 1), 'MMMM', { locale: ptBR })}`}
                    value={`libera ${formatCurrency(item.value)}`}
                    valueClass="text-emerald-300"
                  />
                </div>
              ))}
            </div>
          )}

          <details className="mt-4 border-t border-line">
            <summary className={cn("flex items-center min-h-[44px] text-sm font-bold text-accent-soft cursor-pointer select-none rounded-lg", focusClass)}>
              E se eu parcelar?
            </summary>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <label className="text-xs font-semibold text-gray-300 space-y-1">
                <span className="block">Valor total (R$)</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={amount}
                  onChange={e => setAmount(e.target.value.replace(/[^\d,.]/g, ''))}
                  placeholder="1200"
                  className={inputClass}
                />
              </label>
              <label className="text-xs font-semibold text-gray-300 space-y-1">
                <span className="block">Parcelas</span>
                <select value={times} onChange={e => setTimes(Number(e.target.value))} className={inputClass}>
                  {INSTALLMENT_OPTIONS.map(n => <option key={n} value={n}>{n}x</option>)}
                </select>
              </label>
            </div>
            <p className="text-xs text-gray-400 mt-2" role="status">
              {simulated > 0
                ? `${times}x de ${formatCurrency(extraOf(0))}, a primeira em ${monthName(visible[0].monthKey, 'MMMM')}. Nada é salvo.`
                : 'Digite um valor para ver o impacto nas barras. Nada é salvo.'}
            </p>
            {simulated > 0 && (
              <button type="button" onClick={() => setAmount('')} className={cn("min-h-[44px] text-sm text-gray-300 underline underline-offset-4 hover:text-white rounded-lg", focusClass)}>
                Limpar simulação
              </button>
            )}
          </details>
        </>
      )}
    </section>
  );
}
