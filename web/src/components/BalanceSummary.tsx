import { useState } from 'react';
import { Pencil, ShoppingBag, CheckCircle2, AlertCircle, AlertTriangle, ChevronDown, Eye, EyeOff } from 'lucide-react';
import { AVAILABLE_HIGH, AVAILABLE_MEDIUM } from '../lib/affordability';
import { cn, formatCurrency, parseAmount } from '../lib/utils';
import { AnimatedNumber } from './AnimatedNumber';
import { CurrencyInput } from './CurrencyInput';
import { moodOf, PigEvent } from '../lib/pig';
import { PigMascot } from './Pig';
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
  /** Desligado em Mais = o cartão fica sem o porquinho */
  showPig: boolean;
  /** O que o porquinho deve comentar */
  pigEvent: PigEvent | null;
}

const detailValueClass = "group inline-flex items-center gap-1.5 min-h-[44px] font-bold font-display tabular-nums text-ink hover:text-accent transition-colors rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70";
const detailInputClass = "w-28 text-right font-bold font-display bg-transparent border-b border-accent text-ink focus:outline-none";
const actionClass = "min-h-[48px] items-center justify-center gap-2 px-3 rounded-xl border border-line bg-raised hover:border-edge text-sm font-bold whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70 max-[379px]:px-2 max-[379px]:gap-1.5 max-[379px]:text-xs";

/** Destaque do mês: "Disponível para guardar" em evidência; no celular, o que se mexe pouco fica em "Ver detalhes" */
export function BalanceSummary({
  totals, carryOverBalance, carryOverBalanceInformed, targetReserve, onChangeReserve, onChangeCarryOverBalance, hideValues, onToggleHideValues, onAskPurchase, showPig, pigEvent,
}: BalanceSummaryProps) {
  // Só no celular: no computador os detalhes estão sempre à vista
  const [showDetails, setShowDetails] = useState(false);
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
    ? { level: 'alta' as const, label: 'Sobra alta', icon: CheckCircle2, text: 'text-ok', bg: 'bg-ok/10', bar: 'bg-ok', border: 'border-ok/20', glow: 'from-ok/10' }
    : available >= AVAILABLE_MEDIUM
    ? { level: 'media' as const, label: 'Sobra média', icon: AlertCircle, text: 'text-warn', bg: 'bg-warn/10', bar: 'bg-warn', border: 'border-warn/20', glow: 'from-warn/10' }
    : { level: 'baixa' as const, label: 'Sobra baixa', icon: AlertTriangle, text: 'text-bad', bg: 'bg-bad/10', bar: 'bg-bad', border: 'border-bad/25', glow: 'from-bad/10' };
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

      <div className="relative lg:grid lg:grid-cols-[1.2fr_1fr_1fr] lg:gap-8 lg:items-center">
        <div>
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <div className="flex items-center gap-2">
            <h2 id="balance-title" className="text-sm font-semibold text-soft">Disponível para guardar</h2>
            <button
              type="button"
              onClick={onToggleHideValues}
              aria-label={hideValues ? 'Mostrar valores' : 'Esconder valores'}
              title={hideValues ? 'Mostrar valores' : 'Esconder valores'}
              className="w-11 h-11 -m-3 flex items-center justify-center rounded-xl text-muted hover:text-ink hover:bg-ink/5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
            >
              {hideValues ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
            </button>
          </div>
          <p className={cn("inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full whitespace-nowrap", status.bg, status.text)}>
            <StatusIcon className="w-3.5 h-3.5 max-[379px]:hidden" aria-hidden="true" />
            {status.label}
          </p>
        </div>
        <div className="mt-2 flex items-end justify-between gap-2">
          <p className={cn("text-4xl md:text-5xl lg:text-4xl xl:text-5xl font-semibold font-display tracking-tight tabular-nums leading-none pb-1", status.text)}>
            <AnimatedNumber value={available} mask={hideValues} />
          </p>
          {showPig && <PigMascot mood={moodOf(status.level, totals.balance, new Date().getHours())} event={pigEvent} />}
        </div>
        </div>

        <div>
        <div className="mt-2.5 lg:mt-0 h-2 bg-line rounded-full overflow-hidden" aria-hidden="true">
          <div
            className={cn("h-full rounded-full transition-all duration-700 ease-out", status.bar)}
            style={{ width: `${Math.min(Math.max(spentPercent, 0), 100)}%` }}
          />
        </div>
        <div className="mt-2 flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs text-muted">
          <p>Entrou <strong className="text-ink tabular-nums">{mask(totals.income)}</strong></p>
          <p>
            Saiu <strong className="text-ink tabular-nums">{mask(totals.expenses)}</strong>{' '}
            ({spentPercent.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%)
          </p>
        </div>

        <div className={cn("mt-4 flex gap-2", !onAskPurchase && "md:hidden")}>
          {onAskPurchase && (
            <button type="button" onClick={onAskPurchase} className={cn(actionClass, "flex flex-1")}>
              <ShoppingBag className="w-4 h-4 text-accent" aria-hidden="true" />
              Posso comprar?
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowDetails(v => !v)}
            aria-expanded={showDetails}
            aria-controls="balance-details"
            className={cn(actionClass, "flex flex-1 md:hidden")}
          >
            {showDetails ? 'Ver menos' : 'Ver detalhes'}
            <ChevronDown className={cn("w-4 h-4 transition-transform", showDetails && "rotate-180")} aria-hidden="true" />
          </button>
        </div>
        </div>

        <dl id="balance-details" className={cn("mt-4 pt-1 border-t border-line text-sm text-soft md:block lg:mt-0 lg:pt-0 lg:border-t-0 lg:border-l lg:pl-8", !showDetails && "hidden")}>
          <div className="flex items-center justify-between gap-3 min-h-[48px]">
            <dt>Saldo do mês</dt>
            <dd className={cn("font-bold font-display tabular-nums text-ink", totals.balance < 0 && !hideValues && "text-bad")}>
              <AnimatedNumber value={totals.balance} mask={hideValues} />
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 min-h-[48px]">
            <dt id="carry-over-label">
              Veio do mês anterior
              {!carryOverBalanceInformed && <span className="block text-xs text-muted">estimado pelo app</span>}
            </dt>
            <dd>
              {isEditingCarryOver ? (
                <CurrencyInput
                  autoFocus
                  aria-labelledby="carry-over-label"
                  className={detailInputClass}
                  value={carryOverDraft}
                  onChange={setCarryOverDraft}
                  onBlur={commitCarryOver}
                  onKeyDown={e => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                    if (e.key === 'Escape') setIsEditingCarryOver(false);
                  }}
                />
              ) : (
                <button
                  type="button"
                  onClick={startEditingCarryOver}
                  aria-label={`Editar quanto sobrou no mês anterior (${mask(carryOverBalance)}, ${carryOverBalanceInformed ? 'informado por você' : 'estimado pelo app'})`}
                  className={detailValueClass}
                >
                  {mask(carryOverBalance)}
                  <Pencil className="w-3.5 h-3.5 shrink-0 text-muted group-hover:text-accent transition-colors" aria-hidden="true" />
                </button>
              )}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 min-h-[48px]">
            <dt id="reserve-label">Quanto deixar em conta</dt>
            <dd>
              {isEditingReserve ? (
                <CurrencyInput
                  autoFocus
                  aria-labelledby="reserve-label"
                  className={detailInputClass}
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
                  aria-label={`Editar quanto deixar em conta (${mask(targetReserve)})`}
                  className={detailValueClass}
                >
                  {mask(targetReserve)}
                  <Pencil className="w-3.5 h-3.5 shrink-0 text-muted group-hover:text-accent transition-colors" aria-hidden="true" />
                </button>
              )}
            </dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
