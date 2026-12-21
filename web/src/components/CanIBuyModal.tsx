import { useEffect, useState } from 'react';
import { AlertTriangle, Check, Lightbulb, ShoppingBag, X } from 'lucide-react';
import { addMonths, format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useModal } from '../hooks/useModal';
import {
  AVAILABLE_HIGH, AVAILABLE_MEDIUM, HISTORY_MONTHS, INSTALLMENT_CHOICES, MonthRoom, Verdict,
  bestTimes, evaluate, everydayAverage, futureRoom, maxPrice, verdictOf,
} from '../lib/affordability';
import { api } from '../lib/api';
import { monthKeyToDate } from '../lib/finance';
import { toForecastMonth } from '../lib/forecast';
import { cn, formatCurrency } from '../lib/utils';
import { MonthView } from '../types';
import { CurrencyInput } from './CurrencyInput';
import { ModalShell } from './ModalShell';

interface CanIBuyModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Mês atual (o de hoje) */
  month: MonthView;
  hideValues: boolean;
}

interface Projection {
  /** Do mês atual em diante, um por parcela possível */
  rooms: MonthRoom[];
  everyday: { value: number; months: number };
}

const LOOKS: Record<Verdict, { icon: typeof Check; label: string; level: string; title: string; text: string; box: string }> = {
  fits: { icon: Check, label: 'pode', level: 'sobra alta', title: 'Pode comprar', text: 'text-green-300', box: 'border-green-500/50 bg-green-500/10' },
  tight: { icon: AlertTriangle, label: 'guarda menos', level: 'sobra média', title: 'Dá, mas você guarda menos', text: 'text-amber-300', box: 'border-amber-500/50 bg-amber-500/10' },
  no: { icon: X, label: 'melhor não', level: 'sobra baixa', title: 'Melhor não', text: 'text-rose-300', box: 'border-rose-500/50 bg-rose-500/10' },
};

const inputClass = "w-full min-h-[48px] bg-canvas border border-line rounded-xl px-3 font-semibold placeholder:text-gray-400 focus:outline-none focus:border-accent transition-colors";
const monthName = (key: string, pattern = 'MMMM') => format(monthKeyToDate(key), pattern, { locale: ptBR });

/** Simula uma compra e mostra quanto ela tira do "Disponível para guardar", mês a mês. Nada é salvo. */
export function CanIBuyModal({ isOpen, onClose, month, hideValues }: CanIBuyModalProps) {
  const dialogRef = useModal<HTMLDivElement>(isOpen, onClose);
  const [projection, setProjection] = useState<Projection | null>(null);
  const [error, setError] = useState(false);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [times, setTimes] = useState(1);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setError(false);
    setProjection(null);
    const start = monthKeyToDate(month.monthKey);
    const load = (offset: number) => api.getMonth(format(addMonths(start, offset), 'yyyy-MM'));
    const ahead = Math.max(...INSTALLMENT_CHOICES) - 1;
    Promise.all([
      Promise.all(Array.from({ length: HISTORY_MONTHS }, (_, i) => load(-(i + 1)))),
      Promise.all(Array.from({ length: ahead }, (_, i) => load(i + 1))),
    ])
      .then(([past, future]) => {
        if (cancelled) return;
        const spending = (m: MonthView) => ({ expenses: m.totals.expenses, committed: toForecastMonth(m).total });
        const everyday = everydayAverage(past.map(spending), spending(month));
        const base = { salary: month.salary, reserve: month.targetReserve, everyday: everyday.value };
        const current: MonthRoom = {
          monthKey: month.monthKey,
          salary: month.salary,
          committed: toForecastMonth(month).total,
          available: Math.round((month.totals.balance - month.targetReserve) * 100) / 100,
        };
        setProjection({
          everyday,
          rooms: [current, ...future.map(m => futureRoom({ monthKey: m.monthKey, salary: m.salary, committed: toForecastMonth(m).total }, base))],
        });
      })
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, [isOpen, month]);

  const mask = (value: number) => (hideValues ? '••••••' : formatCurrency(value));
  const price = Number(amount) || 0;

  const tipFor = (rooms: MonthRoom[]) => {
    const { verdict, worst } = evaluate(price, times, rooms);
    const best = bestTimes(price, rooms, 'fits');
    const inTimes = (n: number) => (n === 1 ? 'À vista' : `Em ${n}x de ${formatCurrency(evaluate(price, n, rooms).installment)}`);
    if (best === times) return times === 1 ? 'Dá para pagar à vista e continuar em sobra alta.' : 'É o menor número de parcelas que mantém sua sobra alta.';
    if (best !== undefined) {
      return verdict === 'fits'
        ? `Você pode terminar antes: ${best === 1 ? 'à vista' : `em ${best}x`} também mantém sua sobra alta.`
        : `${inTimes(best)}, você continua em sobra alta.`;
    }
    const medium = verdict === 'no' ? bestTimes(price, rooms, 'tight') : undefined;
    if (medium !== undefined) return `${inTimes(medium)}, você ainda fica em sobra média.`;
    const limit = maxPrice(times, rooms);
    if (limit > 0) return hideValues ? 'Só um preço menor manteria sua sobra alta.' : `Para continuar em sobra alta, o preço teria que ser até ${formatCurrency(limit)}.`;
    return `${worst.monthKey === month.monthKey ? 'Este mês' : `Em ${monthName(worst.monthKey)} você`} já está abaixo da sobra alta, mesmo sem esta compra.`;
  };

  const renderAnswer = ({ rooms, everyday }: Projection) => {
    const result = evaluate(price, times, rooms);
    const look = LOOKS[result.verdict];
    const Icon = look.icon;
    const shown = rooms.slice(0, Math.min(Math.max(times, 3), 6));
    const isCurrent = result.worst.monthKey === month.monthKey;
    // Mês que já está em sobra baixa sem a compra: o motivo é o mês, não só a compra
    const alreadyLow = shown.find(room => room.available < AVAILABLE_MEDIUM);
    const before = LOOKS[verdictOf(result.worst.available)];
    const row = (label: string, value: string, strong = false) => (
      <div className={cn("flex justify-between gap-3 py-1.5", strong && "border-t border-line font-bold text-white")}>
        <dt>{label}</dt>
        <dd className="tabular-nums whitespace-nowrap">{value}</dd>
      </div>
    );

    return (
      <>
        <div className={cn("rounded-2xl border p-4 space-y-1", look.box)} aria-live="polite">
          <p className={cn("flex items-center gap-2 text-lg font-bold font-display", look.text)}>
            <Icon className="w-5 h-5 shrink-0" strokeWidth={3} aria-hidden="true" />
            {look.title}
          </p>
          <p className="text-sm text-gray-200 break-words">
            {name.trim() || 'Esta compra'} {times === 1 ? 'à vista por' : `em ${times}x de`} {formatCurrency(result.installment)}
          </p>
          <div className="pt-2">
            <p className="text-xs text-gray-300">
              Disponível para guardar {isCurrent ? 'neste mês' : `em ${monthName(result.worst.monthKey)}, o mês mais apertado`}
            </p>
            <p className="flex flex-wrap items-baseline gap-x-2 font-display tabular-nums">
              <span className="text-base text-gray-300">{mask(result.worst.available)}</span>
              <span aria-hidden="true" className="text-gray-400">→</span>
              <span className="sr-only">passa para</span>
              <strong className={cn("text-2xl", look.text)}>{mask(result.after)}</strong>
            </p>
            <p className="text-sm text-gray-200">
              {before === look ? <>Continua em {look.level}.</> : <>Cai de {before.level} para {look.level}.</>}
            </p>
          </div>
          <p className="flex items-start gap-2 pt-2 text-sm text-gray-300">
            <Lightbulb className="w-4 h-4 mt-0.5 shrink-0 text-amber-300" aria-hidden="true" />
            {tipFor(rooms)}
          </p>
        </div>

        {alreadyLow && (
          <p className="flex items-start gap-2 rounded-xl bg-amber-500/10 px-3 py-2.5 text-sm text-amber-200">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              Mesmo sem esta compra, {alreadyLow.monthKey === month.monthKey ? 'este mês' : monthName(alreadyLow.monthKey)} já{' '}
              {alreadyLow.available < 0 ? <>fica {mask(-alreadyLow.available)} no vermelho.</> : <>está em sobra baixa ({mask(alreadyLow.available)}).</>}
            </span>
          </p>
        )}

        <section aria-labelledby="buy-months">
          <h3 id="buy-months" className="text-sm font-bold font-display">Seu disponível para guardar, mês a mês</h3>
          <p className="flex flex-wrap gap-x-4 gap-y-1 py-2 text-xs text-gray-400">
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-accent-solid" aria-hidden="true" />Gastos previstos</span>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-amber-600" aria-hidden="true" />Esta compra</span>
            <span>À direita: o que fica para guardar</span>
          </p>
          <ul>
            {shown.map((room, i) => {
              const part = i < times ? result.installment : 0;
              const left = Math.round((room.available - part) * 100) / 100;
              const limit = Math.max(1, room.salary - month.targetReserve);
              const before = Math.min(100, Math.max(0, ((limit - room.available) / limit) * 100));
              const added = Math.min(100 - before, (part / limit) * 100);
              const state = LOOKS[verdictOf(left)];
              const StateIcon = state.icon;
              return (
                <li key={room.monthKey} className="flex items-center gap-3 min-h-[36px] text-sm">
                  <span className="w-9 shrink-0 text-xs text-gray-300 capitalize">{monthName(room.monthKey, 'MMM')}</span>
                  <span className="flex-1 min-w-0 flex gap-0.5 h-3 rounded overflow-hidden bg-canvas" aria-hidden="true">
                    <span className="h-full bg-accent-solid" style={{ width: `${before}%` }} />
                    {added > 0 && <span className="h-full bg-amber-600" style={{ width: `${added}%` }} />}
                  </span>
                  <span className="w-[7.5rem] shrink-0 flex items-center justify-end gap-1.5 font-bold tabular-nums whitespace-nowrap">
                    <StateIcon className={cn("w-3.5 h-3.5", state.text)} strokeWidth={3} aria-hidden="true" />
                    <span className="sr-only">{state.label}: </span>
                    {mask(left)}
                  </span>
                </li>
              );
            })}
          </ul>
          {times > shown.length && <p className="text-xs text-gray-400 pt-1">E mais {times - shown.length} meses até terminar de pagar.</p>}
        </section>

        <details className="border-t border-line text-sm text-gray-300">
          <summary className="flex items-center min-h-[44px] font-bold text-accent-soft cursor-pointer select-none rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70">
            Como essa conta é feita?
          </summary>
          <dl className="pb-2">
            <p className="pb-1 font-bold text-white first-letter:uppercase">{monthName(result.worst.monthKey, 'MMMM yyyy')}</p>
            {isCurrent ? (
              <>
                {row('Entradas menos gastos já lançados', mask(month.totals.balance))}
                {row('Sua reserva', `− ${mask(month.targetReserve)}`)}
              </>
            ) : (
              <>
                {row('Salário', mask(result.worst.salary))}
                {row('Sua reserva', `− ${mask(month.targetReserve)}`)}
                {row('Fixos e parcelas que você já tem', `− ${mask(result.worst.committed)}`)}
                {row('Gastos do dia a dia', `− ${mask(everyday.value)}`)}
              </>
            )}
            {row('Disponível para guardar, antes da compra', mask(result.worst.available), true)}
          </dl>
          <ul className="list-disc pl-5 pb-2 space-y-1 text-xs text-gray-400">
            <li>
              Vale o mês mais apertado: sobra alta a partir de {formatCurrency(AVAILABLE_HIGH)}, média a partir de {formatCurrency(AVAILABLE_MEDIUM)}, baixa menos que isso.
            </li>
            <li>Nos próximos meses o disponível é uma estimativa.</li>
            <li>
              {everyday.months > 0
                ? `O dia a dia é a média ${everyday.months === 1 ? 'do último mês com gastos' : `dos últimos ${everyday.months} meses com gastos`}, sem recorrentes e parcelas.`
                : 'Sem meses anteriores, o dia a dia usa o que você já gastou neste mês.'}
            </li>
            <li>Mês sem salário informado usa o salário deste mês.</li>
            <li>Contas deste mês que você ainda não lançou não entram na conta.</li>
          </ul>
        </details>
      </>
    );
  };

  return (
    <ModalShell
      isOpen={isOpen}
      dialogRef={dialogRef}
      onClose={onClose}
      titleId="buy-title"
      title="Posso comprar?"
      description="Veja quanto a compra tira do que você quer guardar. Nada é salvo."
      icon={ShoppingBag}
      iconClassName="bg-green-500/15 text-green-300 ring-green-500/20"
    >
      <div className="p-6 space-y-5">
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs font-semibold text-gray-300 space-y-1">
            <span className="block">Preço</span>
            <CurrencyInput value={amount} onChange={setAmount} className={cn(inputClass, "tabular-nums")} />
          </label>
          <label className="text-xs font-semibold text-gray-300 space-y-1">
            <span className="block">O que é (opcional)</span>
            <input type="text" value={name} onChange={e => setName(e.target.value)} maxLength={40} placeholder="Fone de ouvido" className={inputClass} />
          </label>
        </div>

        {error ? (
          <p className="text-sm text-rose-300 py-6 text-center" role="alert">Não foi possível carregar seus meses. Feche e tente de novo.</p>
        ) : !projection ? (
          <p className="text-sm text-gray-400 py-6 text-center" role="status">Olhando seus próximos meses…</p>
        ) : price <= 0 ? (
          <p className="text-sm text-gray-400 py-6 text-center border border-dashed border-line rounded-xl">Digite o preço para ver a resposta.</p>
        ) : (
          <>
            <div>
              <p id="buy-times" className="text-xs font-semibold text-gray-300 mb-1.5">Em quantas vezes? (sem juros)</p>
              <div role="group" aria-labelledby="buy-times" className="grid grid-cols-6 gap-1.5">
                {INSTALLMENT_CHOICES.map(n => {
                  const look = LOOKS[evaluate(price, n, projection.rooms).verdict];
                  const Icon = look.icon;
                  return (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={n === times}
                      aria-label={`${n}x: ${look.label}`}
                      onClick={() => setTimes(n)}
                      className={cn(
                        "min-h-[56px] flex flex-col items-center justify-center gap-1 rounded-xl border text-sm font-bold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70",
                        n === times ? look.box : "border-line bg-raised hover:border-zinc-600",
                      )}
                    >
                      {n}x
                      <Icon className={cn("w-3.5 h-3.5", look.text)} strokeWidth={3} aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            </div>
            {renderAnswer(projection)}
          </>
        )}
      </div>
    </ModalShell>
  );
}
