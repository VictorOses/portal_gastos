import { useEffect, useState } from 'react';
import { AlertTriangle, Check, Lightbulb, ShoppingBag, X } from 'lucide-react';
import { addMonths, format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useModal } from '../hooks/useModal';
import {
  DEBT_LIMIT, INSTALLMENT_CHOICES, MonthRoom, SAVINGS_GOAL, SAVINGS_KEPT, Verdict,
  bestTimes, checkMonth, evaluate, maxPrice,
} from '../lib/affordability';
import { HISTORY_MONTHS, estimateMonths } from '../lib/estimates';
import { api } from '../lib/api';
import { monthKeyToDate } from '../lib/finance';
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
  /** Quantos meses anteriores serviram de referência para o dia a dia */
  basedOn: number;
}

const LOOKS: Record<Verdict, { icon: typeof Check; label: string; title: string; text: string; box: string }> = {
  fits: { icon: Check, label: 'pode', title: 'Pode comprar', text: 'text-ok', box: 'border-ok/50 bg-ok/10' },
  tight: { icon: AlertTriangle, label: 'guarda menos', title: 'Dá, mas você guarda menos', text: 'text-warn', box: 'border-warn/50 bg-warn/10' },
  no: { icon: X, label: 'melhor não', title: 'Melhor não', text: 'text-bad', box: 'border-bad/50 bg-bad/10' },
};

const inputClass = "w-full min-h-[48px] bg-canvas border border-edge rounded-xl px-3 font-semibold placeholder:text-muted focus:outline-none focus:border-accent transition-colors";
const monthName = (key: string, pattern = 'MMMM') => format(monthKeyToDate(key), pattern, { locale: ptBR });

const percent = (share: number) => `${(share * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;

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
      Promise.all(Array.from({ length: HISTORY_MONTHS }, (_, i) => load(i - HISTORY_MONTHS))),
      Promise.all(Array.from({ length: ahead }, (_, i) => load(i + 1))),
    ])
      .then(([past, future]) => {
        if (cancelled) return;
        const estimates = estimateMonths([...past, month, ...future], new Date(), { currentWhenNoHistory: true });
        setProjection({ basedOn: estimates.basedOn, rooms: [month, ...future].map(m => estimates.months.get(m.monthKey)!) });
      })
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, [isOpen, month]);

  const mask = (value: number) => (hideValues ? '••••••' : formatCurrency(value));
  const price = Number(amount) || 0;

  const tipFor = (rooms: MonthRoom[]) => {
    const { verdict, reason, room } = evaluate(price, times, rooms);
    const best = bestTimes(price, rooms, 'fits');
    const inTimes = (n: number) => (n === 1 ? 'À vista' : `Em ${n}x de ${formatCurrency(evaluate(price, n, rooms).installment)}`);
    if (best === times) return times === 1 ? 'Dá para pagar à vista e continuar guardando bem.' : 'É o menor número de parcelas em que você continua guardando bem.';
    if (best !== undefined) {
      return verdict === 'fits'
        ? `Você pode terminar antes: ${best === 1 ? 'à vista' : `em ${best}x`} você também continua guardando bem.`
        : `${inTimes(best)}, você continua guardando bem.`;
    }
    const medium = verdict === 'no' ? bestTimes(price, rooms, 'tight') : undefined;
    if (medium !== undefined) return `${inTimes(medium)}, a compra cabe, mas você guarda menos.`;
    const limit = maxPrice(times, rooms);
    if (limit > 0) return hideValues ? 'Só um preço menor deixaria você continuar guardando bem.' : `${times === 1 ? 'À vista' : `Em ${times}x`}, o preço teria que ser até ${formatCurrency(limit)} para você continuar guardando bem.`;
    const when = room.monthKey === month.monthKey ? 'Este mês' : `O mês de ${monthName(room.monthKey)}`;
    return reason === 'debt'
      ? `${when} já está no limite de parcelas, mesmo sem esta compra. Vale esperar alguma terminar.`
      : `${when} já não tem folga, mesmo sem esta compra.`;
  };

  const renderAnswer = ({ rooms, basedOn }: Projection) => {
    const result = evaluate(price, times, rooms);
    const look = LOOKS[result.verdict];
    const Icon = look.icon;
    const shown = rooms.slice(0, Math.min(Math.max(times, 3), 6));
    const { room: worst } = result;
    const isCurrent = worst.monthKey === month.monthKey;
    const when = isCurrent ? 'neste mês' : `em ${monthName(worst.monthKey)}`;
    // Mês que já não tem o que guardar sem a compra: o motivo é o mês, não a compra
    const alreadyShort = shown.find(room => room.available <= 0);
    const why = {
      short: result.after < 0
        ? <>Faltariam {mask(-result.after)} {when}: você teria que usar o dinheiro que deixa parado na conta.</>
        : <>Não sobraria nada para guardar {when}.</>,
      debt: <>Suas parcelas somariam {percent(result.debtAfter)} da renda {when}. O recomendado é até {percent(DEBT_LIMIT)}.</>,
      'saves-less': <>A compra leva {percent(1 - result.after / worst.available)} do que você guardaria {when}.</>,
      ok: <>Você continua guardando bem{worst.income > 0 && <>: {percent(result.after / worst.income)} da renda {when}</>}.</>,
    }[result.reason];
    const row = (label: string, value: string, strong = false) => (
      <div className={cn("flex justify-between gap-3 py-1.5", strong && "border-t border-line font-bold text-ink")}>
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
          <p className="text-sm text-ink break-words">
            {name.trim() || 'Esta compra'} {times === 1 ? 'à vista por' : `em ${times}x de`} {formatCurrency(result.installment)}
          </p>
          <div className="pt-2">
            <p className="text-xs text-soft">
              Disponível para guardar {isCurrent ? 'neste mês' : `em ${monthName(worst.monthKey)}, o mês que mais pesa`}
            </p>
            <p className="flex flex-wrap items-baseline gap-x-2 font-display tabular-nums">
              <span className="text-base text-soft">{mask(worst.available)}</span>
              <span aria-hidden="true" className="text-muted">→</span>
              <span className="sr-only">passa para</span>
              <strong className={cn("text-2xl", look.text)}>{mask(result.after)}</strong>
            </p>
            <p className="text-sm text-ink">{why}</p>
            {times > 1 && result.reason !== 'debt' && (
              <p className="pt-1 text-xs text-soft">
                Parcelas na sua renda: de {percent(result.debtBefore)} para {percent(result.debtAfter)} (recomendado: até {percent(DEBT_LIMIT)}).
              </p>
            )}
          </div>
          <p className="flex items-start gap-2 pt-2 text-sm text-soft">
            <Lightbulb className="w-4 h-4 mt-0.5 shrink-0 text-warn" aria-hidden="true" />
            {tipFor(rooms)}
          </p>
        </div>

        {alreadyShort && (
          <p className="flex items-start gap-2 rounded-xl bg-warn/10 px-3 py-2.5 text-sm text-warn">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              Mesmo sem esta compra, {alreadyShort.monthKey === month.monthKey ? 'este mês' : monthName(alreadyShort.monthKey)} já não deixa nada para guardar
              {alreadyShort.available < 0 && <>: faltam {mask(-alreadyShort.available)}</>}.
            </span>
          </p>
        )}

        <section aria-labelledby="buy-months">
          <h3 id="buy-months" className="text-sm font-bold font-display">Seu disponível para guardar, mês a mês</h3>
          <p className="flex flex-wrap gap-x-4 gap-y-1 py-2 text-xs text-muted">
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-accent-solid" aria-hidden="true" />Gastos previstos</span>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-warn" aria-hidden="true" />Esta compra</span>
            <span>À direita: o que fica para guardar</span>
          </p>
          <ul>
            {shown.map((room, i) => {
              const part = i < times ? result.installment : 0;
              const check = checkMonth(room, part, times > 1);
              const limit = Math.max(1, room.income + room.carryOver - room.reserve);
              const before = Math.min(100, Math.max(0, ((limit - room.available) / limit) * 100));
              const added = Math.min(100 - before, (part / limit) * 100);
              const state = LOOKS[check.verdict];
              const StateIcon = state.icon;
              return (
                <li key={room.monthKey} className="flex items-center gap-3 min-h-[36px] text-sm">
                  <span className="w-9 shrink-0 text-xs text-soft capitalize">{monthName(room.monthKey, 'MMM')}</span>
                  <span className="flex-1 min-w-0 flex gap-0.5 h-3 rounded overflow-hidden bg-canvas" aria-hidden="true">
                    <span className="h-full bg-accent-solid" style={{ width: `${before}%` }} />
                    {added > 0 && <span className="h-full bg-warn" style={{ width: `${added}%` }} />}
                  </span>
                  <span className="w-[7.5rem] shrink-0 flex items-center justify-end gap-1.5 font-bold tabular-nums whitespace-nowrap">
                    <StateIcon className={cn("w-3.5 h-3.5", state.text)} strokeWidth={3} aria-hidden="true" />
                    <span className="sr-only">{state.label}: </span>
                    {mask(check.after)}
                  </span>
                </li>
              );
            })}
          </ul>
          {times > shown.length && <p className="text-xs text-muted pt-1">E mais {times - shown.length} meses até terminar de pagar.</p>}
        </section>

        <details className="border-t border-line text-sm text-soft">
          <summary className="flex items-center min-h-[44px] font-bold text-accent underline decoration-edge underline-offset-4 cursor-pointer select-none rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70">
            Como essa conta é feita?
          </summary>
          <dl className="pb-2">
            <p className="pb-1 font-bold text-ink first-letter:uppercase">{monthName(worst.monthKey, 'MMMM yyyy')}</p>
            {isCurrent ? (
              <>
                {row('Entradas menos gastos já lançados', mask(month.totals.balance))}
                {row('Fica parado na conta', `− ${mask(month.targetReserve)}`)}
                {row('O que você ainda costuma gastar até o fim do mês', `− ${mask(worst.everyday)}`)}
              </>
            ) : (
              <>
                {row('Salário e outras entradas', mask(worst.income))}
                {row('Fica do mês anterior', worst.carryOver < 0 ? `− ${mask(-worst.carryOver)}` : mask(worst.carryOver))}
                {row('Fica parado na conta', `− ${mask(worst.reserve)}`)}
                {row('Fixos e parcelas que você já tem', `− ${mask(worst.committed)}`)}
                {row('Gastos do dia a dia', `− ${mask(worst.everyday)}`)}
              </>
            )}
            {row('Disponível para guardar, antes da compra', mask(worst.available), true)}
          </dl>
          <ul className="list-disc pl-5 pb-2 space-y-1 text-xs text-muted">
            <li>Vale o mês com parcela em que a compra mais pesa.</li>
            <li><strong>Pode:</strong> você ainda guarda {percent(SAVINGS_GOAL)} da renda ou, pelo menos, {percent(SAVINGS_KEPT)} do que guardaria sem a compra.</li>
            <li><strong>Guarda menos:</strong> a compra cabe, mas sobra menos que isso.</li>
            <li><strong>Melhor não:</strong> não sobra nada para guardar ou, no parcelado, suas parcelas passam de {percent(DEBT_LIMIT)} da renda.</li>
            <li>Os {percent(DEBT_LIMIT)} e os {percent(SAVINGS_GOAL)} são orientações comuns de educação financeira; os {percent(SAVINGS_KEPT)} são uma escolha do app.</li>
            <li>Só entram como parcela os lançamentos parcelados. Empréstimo lançado como gasto fixo diminui o que sobra, mas não conta nos {percent(DEBT_LIMIT)}.</li>
            <li>O disponível é uma estimativa. Neste mês pode ser menor que o do cartão de saldo, porque já desconta o que você ainda costuma gastar.</li>
            <li>
              {basedOn > 0
                ? `O dia a dia é o que você costuma gastar, com base ${basedOn === 1 ? 'no último mês com gastos' : `nos últimos ${basedOn} meses com gastos`}, sem recorrentes e parcelas.${basedOn >= 3 ? ' Uma compra grande e única não pesa.' : ''}`
                : 'Sem meses anteriores, o dia a dia usa o que você já gastou neste mês.'}
            </li>
            <li>Mês sem salário informado usa o último salário informado.</li>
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
      iconClassName="bg-ok/15 text-ok ring-ok/20"
    >
      <div className="p-6 space-y-5">
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs font-semibold text-soft space-y-1">
            <span className="block">Preço</span>
            <CurrencyInput value={amount} onChange={setAmount} className={cn(inputClass, "tabular-nums")} />
          </label>
          <label className="text-xs font-semibold text-soft space-y-1">
            <span className="block">O que é (opcional)</span>
            <input type="text" value={name} onChange={e => setName(e.target.value)} maxLength={40} placeholder="Fone de ouvido" className={inputClass} />
          </label>
        </div>

        {error ? (
          <p className="text-sm text-bad py-6 text-center" role="alert">Não foi possível carregar seus meses. Feche e tente de novo.</p>
        ) : !projection ? (
          <p className="text-sm text-muted py-6 text-center" role="status">Olhando seus próximos meses…</p>
        ) : price <= 0 ? (
          <p className="text-sm text-muted py-6 text-center border border-dashed border-line rounded-xl">Digite o preço para ver a resposta.</p>
        ) : (
          <>
            <div>
              <p id="buy-times" className="text-xs font-semibold text-soft mb-1.5">Em quantas vezes? (sem juros)</p>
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
                        n === times ? look.box : "border-line bg-raised hover:border-edge",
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
