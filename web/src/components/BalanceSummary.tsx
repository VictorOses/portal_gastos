import { useState } from 'react';
import { Pencil, ShoppingBag, CheckCircle2, AlertCircle, AlertTriangle, Eye, EyeOff, ArrowDownToLine, ArrowUpRight, PiggyBank } from 'lucide-react';
import { AVAILABLE_HIGH, AVAILABLE_MEDIUM } from '../lib/affordability';
import { cn, formatCurrency, parseAmount } from '../lib/utils';
import { AnimatedNumber } from './AnimatedNumber';
import { CurrencyInput } from './CurrencyInput';
import { Totals } from '../types';

interface BalanceSummaryProps {
  totals: Totals;
  carryOverBalance: number;
  /** true = o saldo anterior foi digitado pelo usuário; false = calculado automaticamente */
  carryOverBalanceInformed: boolean;
  targetReserve: number;
  onChangeReserve: (value: number) => void;
  onChangeCarryOverBalance: (value: number) => void;
  /** Esconde os valores em dinheiro (ex.: olhando a tela perto de alguém) */
  hideValues: boolean;
  onToggleHideValues: () => void;
  /** Abre o "Posso comprar?"; ausente = botão não aparece (ex.: outro mês que não o de hoje) */
  onAskPurchase?: () => void;
}

/** Destaque do mês: "Disponível para guardar" em evidência, demais números em segundo plano */
export function BalanceSummary({
  totals, carryOverBalance, carryOverBalanceInformed, targetReserve, onChangeReserve, onChangeCarryOverBalance, hideValues, onToggleHideValues, onAskPurchase,
}: BalanceSummaryProps) {
  const [isEditingReserve, setIsEditingReserve] = useState(false);
  const [reserveDraft, setReserveDraft] = useState('');
  const [isEditingCarryOver, setIsEditingCarryOver] = useState(false);
  const [carryOverDraft, setCarryOverDraft] = useState('');

  const spentPercent = (totals.expenses / (totals.income || 1)) * 100;
  const available = Math.max(0, totals.balance - targetReserve);

  // Esconde o valor, mas nunca o rótulo nem o ícone — a tela continua legível sobre o que é cada número
  const mask = (value: number) => (hideValues ? '••••••' : formatCurrency(value));

  // Status mediante o "Disponível para guardar": verde ≥ 2k, amarelo entre 1k e 2k, vermelho < 1k
  const status = available >= AVAILABLE_HIGH
    ? { level: 'alta' as const, label: 'Sobra alta para guardar', icon: CheckCircle2, text: 'text-emerald-300', bg: 'bg-emerald-500/10', bar: 'bg-emerald-500', border: 'border-emerald-500/20', glow: 'from-emerald-500/10' }
    : available >= AVAILABLE_MEDIUM
    ? { level: 'media' as const, label: 'Sobra média para guardar', icon: AlertCircle, text: 'text-yellow-300', bg: 'bg-yellow-500/10', bar: 'bg-yellow-500', border: 'border-yellow-500/20', glow: 'from-yellow-500/10' }
    : { level: 'baixa' as const, label: 'Sobra baixa para guardar', icon: AlertTriangle, text: 'text-rose-300', bg: 'bg-rose-500/10', bar: 'bg-rose-500', border: 'border-rose-500/25', glow: 'from-rose-500/10' };
  const StatusIcon = status.icon;

  const startEditingReserve = () => {
    setReserveDraft(String(targetReserve));
    setIsEditingReserve(true);
  };

  const commitReserve = () => {
    setIsEditingReserve(false);
    const parsed = parseAmount(reserveDraft);
    const next = isNaN(parsed) || parsed < 0 ? 0 : parsed;
    if (next !== targetReserve) onChangeReserve(next);
  };

  const startEditingCarryOver = () => {
    setCarryOverDraft(String(carryOverBalance));
    setIsEditingCarryOver(true);
  };

  const commitCarryOver = () => {
    setIsEditingCarryOver(false);
    const parsed = parseAmount(carryOverDraft);
    const next = isNaN(parsed) ? carryOverBalance : parsed;
    if (next !== carryOverBalance) onChangeCarryOverBalance(next);
  };

  return (
    <section
      aria-labelledby="balance-title"
      className={cn("card-elevated relative overflow-hidden bg-surface border rounded-3xl p-5 md:p-6", status.border)}
    >
      {/* Brilho sutil da cor do status no topo: reforça sem competir com o número */}
      <div aria-hidden="true" className={cn("pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b to-transparent", status.glow)} />

      <div className="relative space-y-5">
        <div>
          <div className="flex items-center gap-2">
            <h2 id="balance-title" className="text-xs font-bold text-gray-300 uppercase tracking-widest font-display">Disponível para guardar</h2>
            <button
              type="button"
              onClick={onToggleHideValues}
              aria-label={hideValues ? 'Mostrar valores' : 'Esconder valores'}
              title={hideValues ? 'Mostrar valores' : 'Esconder valores'}
              className="w-11 h-11 -m-3 flex items-center justify-center rounded-xl text-gray-400 hover:text-white hover:bg-white/5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
            >
              {hideValues ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
            </button>
          </div>
          <p className={cn("text-4xl md:text-5xl font-semibold font-display tracking-tight tabular-nums mt-2 leading-none", status.text)}>
            <AnimatedNumber value={available} mask={hideValues} />
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            <p className={cn(
              "inline-flex items-center gap-1.5 text-sm font-medium px-3 py-1 rounded-full",
              status.bg, status.text
            )}>
              <StatusIcon className="w-4 h-4" aria-hidden="true" />
              {status.label}
            </p>
            <p className={cn("text-sm text-gray-400", totals.balance < 0 && !hideValues && "text-rose-400")}>
              Saldo do mês: <AnimatedNumber value={totals.balance} mask={hideValues} />
            </p>
          </div>
          {onAskPurchase && (
            <button
              type="button"
              onClick={onAskPurchase}
              className="mt-4 w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl border border-line bg-raised hover:border-zinc-600 text-sm font-bold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
            >
              <ShoppingBag className="w-4 h-4 text-accent-soft" aria-hidden="true" />
              Posso comprar?
            </button>
          )}
        </div>

        <div className="space-y-2">
          <div className="h-2 bg-line rounded-full overflow-hidden" aria-hidden="true">
            <div
              className={cn("h-full rounded-full transition-all", status.bar)}
              style={{ width: `${Math.min(Math.max(spentPercent, 0), 100)}%` }}
            />
          </div>
          <p className="text-xs text-gray-400">
            Você gastou <strong className="text-gray-200">{spentPercent.toFixed(1)}%</strong> da receita
          </p>
        </div>

        <dl className="grid grid-cols-1 lg:grid-cols-3 gap-2">
          <div className="flex flex-wrap items-center justify-between lg:flex-col lg:items-start lg:justify-start gap-x-3 gap-y-1 rounded-2xl bg-canvas/70 border border-line px-3.5 py-3">
            <dt className="flex items-center gap-1.5 text-xs text-gray-400">
              <ArrowDownToLine className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              Receita
            </dt>
            <dd className="font-bold font-display tabular-nums text-emerald-400">{mask(totals.income)}</dd>
            <dd className="w-full text-xs text-gray-400" id="carry-over-label">
              {isEditingCarryOver ? (
                <span className="inline-flex items-center gap-1.5 flex-wrap">
                  inclui
                  <CurrencyInput
                    autoFocus
                    aria-labelledby="carry-over-label"
                    className="w-24 font-bold bg-transparent border-b border-accent focus:outline-none text-gray-200"
                    value={carryOverDraft}
                    onChange={setCarryOverDraft}
                    onBlur={commitCarryOver}
                    onKeyDown={e => {
                      if (e.key === 'Enter') e.currentTarget.blur();
                      if (e.key === 'Escape') setIsEditingCarryOver(false);
                    }}
                  />
                  do mês anterior
                </span>
              ) : (
                <button
                  type="button"
                  onClick={startEditingCarryOver}
                  aria-label={`Editar quanto sobrou no mês anterior (${formatCurrency(carryOverBalance)}, ${carryOverBalanceInformed ? 'informado por você' : 'estimado pelo app'})`}
                  className="group inline-flex items-center gap-1 min-h-[32px] hover:text-accent-soft transition-colors rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
                >
                  inclui {mask(carryOverBalance)} do mês anterior
                  {!carryOverBalanceInformed && <span className="italic">(estimado)</span>}
                  <Pencil className="w-3 h-3 text-gray-400 group-hover:text-accent-soft transition-colors" aria-hidden="true" />
                </button>
              )}
            </dd>
          </div>

          <div className="flex items-center justify-between lg:flex-col lg:items-start lg:justify-start gap-x-3 gap-y-1 rounded-2xl bg-canvas/70 border border-line px-3.5 py-3">
            <dt className="flex items-center gap-1.5 text-xs text-gray-400">
              <ArrowUpRight className="w-3.5 h-3.5 text-rose-400" aria-hidden="true" />
              Gastos
            </dt>
            <dd className="font-bold font-display tabular-nums">{mask(totals.expenses)}</dd>
          </div>

          <div className="flex items-center justify-between lg:flex-col lg:items-start lg:justify-start gap-x-3 gap-y-1 rounded-2xl bg-canvas/70 border border-line px-3.5 py-3">
            <dt className="flex items-center gap-1.5 text-xs text-gray-400" id="reserve-label">
              <PiggyBank className="w-3.5 h-3.5 text-accent-soft" aria-hidden="true" />
              Quanto deixar em conta
            </dt>
            <dd>
              {isEditingReserve ? (
                <CurrencyInput
                  autoFocus
                  aria-labelledby="reserve-label"
                  className="w-full max-w-[140px] font-bold font-display bg-transparent border-b border-accent focus:outline-none"
                  value={reserveDraft}
                  onChange={setReserveDraft}
                  onBlur={commitReserve}
                  onKeyDown={e => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                    if (e.key === 'Escape') setIsEditingReserve(false);
                  }}
                />
              ) : (
                <button
                  type="button"
                  onClick={startEditingReserve}
                  aria-label={`Editar quanto deixar em conta (${formatCurrency(targetReserve)})`}
                  className="group inline-flex items-center gap-1.5 min-h-[32px] font-bold font-display tabular-nums hover:text-accent-soft transition-colors rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
                >
                  {mask(targetReserve)}
                  <Pencil className="w-3.5 h-3.5 text-gray-400 group-hover:text-accent-soft transition-colors" aria-hidden="true" />
                </button>
              )}
            </dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
