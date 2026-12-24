import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight, CreditCard as CardIcon, FileSearch, Pencil, Plus } from 'lucide-react';
import { CreditCard } from '../types';
import { formatCurrency } from '../lib/utils';
import { CardThumb } from './CardThumb';
import { CardUsage } from './CardUsage';

interface CardsViewProps {
  cards: CreditCard[];
  usage: Record<string, number>;
  /** Ex.: "dezembro" */
  monthName: string;
  /** Cartão aberto; ausente = a lista */
  open?: CreditCard;
  onOpen: (cardId: string) => void;
  onBack: () => void;
  onReconcile: (cardId: string) => void;
  /** Conferir várias faturas de uma vez, sem escolher um cartão; ausente = já está aberta */
  onReconcileAll?: () => void;
  /** Conferência já começada: atalho para voltar a ela */
  onResumeReconcile?: () => void;
  /** Ausentes para quem não gerencia cartões */
  onNew?: () => void;
  onEdit?: (card: CreditCard) => void;
  /** Computador: lista e cartão lado a lado */
  isWide: boolean;
  /** No lugar do cartão aberto (ex.: envio da fatura) */
  panel?: ReactNode;
  /** Compras do cartão aberto */
  children?: ReactNode;
}

const focusClass = "focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70";

export function BackButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`min-h-[44px] -ml-2 pl-1 pr-3 inline-flex items-center gap-1 text-sm font-bold text-accent rounded-xl hover:bg-raised transition-colors ${focusClass}`}>
      <ChevronLeft className="w-5 h-5" aria-hidden="true" />
      {label}
    </button>
  );
}

/** Tela de cartões: a fatura do mês de cada um e, ao tocar, as compras dele e a conferência com o banco */
export function CardsView({ cards, usage, monthName, open, onOpen, onBack, onReconcile, onReconcileAll, onResumeReconcile, onNew, onEdit, isWide, panel, children }: CardsViewProps) {
  const detail = open && (
      <div className="max-w-3xl lg:max-w-none mx-auto lg:mx-0 space-y-3">
        {!isWide && <BackButton label="Cartões" onClick={onBack} />}
        <section aria-labelledby="card-title" className="card-elevated bg-surface border border-line rounded-3xl p-5 space-y-4 lg:space-y-0 lg:grid lg:grid-cols-[auto_minmax(0,1fr)] 2xl:grid-cols-[auto_minmax(0,1fr)_auto] lg:items-center lg:gap-x-8 lg:gap-y-5">
          <div className="flex items-center gap-4">
            <CardThumb name={open.name} size="lg" />
            <div className="min-w-0">
              <h2 id="card-title" className="font-bold font-display text-lg truncate">{open.name}</h2>
              <p className="text-xs text-muted">Fecha dia {open.closingDay}</p>
              {!!open.identifiers?.length && <p className="text-xs text-muted break-words">Nos avisos: {open.identifiers.join(', ')}</p>}
            </div>
          </div>
          <CardUsage card={open} used={usage[open.id] ?? 0} />
          <div className="flex gap-2 lg:col-span-2 2xl:col-span-1">
            <button type="button" onClick={() => onReconcile(open.id)} className={`flex-1 min-h-[48px] px-3 inline-flex items-center justify-center gap-2 rounded-xl bg-accent-solid hover:bg-accent-solid-hover text-on-accent text-sm font-bold transition-colors ${focusClass}`}>
              <FileSearch className="w-4 h-4" aria-hidden="true" />
              Conferir fatura
            </button>
            {onEdit && (
              <button type="button" onClick={() => onEdit(open)} className={`min-h-[48px] px-4 inline-flex items-center justify-center gap-2 rounded-xl bg-raised border border-line hover:border-edge text-sm font-bold text-soft hover:text-ink transition-colors ${focusClass}`}>
                <Pencil className="w-4 h-4" aria-hidden="true" />
                Editar
              </button>
            )}
          </div>
        </section>
        <h3 className="pt-2 text-sm font-bold text-soft font-display">Compras de {monthName}</h3>
        {children}
      </div>
  );
  if (detail && !isWide) return detail;

  const total = cards.reduce((sum, c) => sum + Math.round((usage[c.id] ?? 0) * 100), 0) / 100;
  const list = (
    <div className="max-w-3xl lg:max-w-none mx-auto lg:mx-0 space-y-3 lg:sticky lg:top-24">
      <div className="flex items-end justify-between gap-3 px-1 pb-1">
        <div>
          <h2 className="lg:sr-only font-bold font-display text-xl">Cartões</h2>
          <p className="text-xs text-muted">Faturas de {monthName}</p>
        </div>
        {cards.length > 0 && <p className="text-2xl font-semibold font-display tabular-nums tracking-tight">{formatCurrency(total)}</p>}
      </div>

      {onResumeReconcile && (
        <button type="button" onClick={onResumeReconcile} className={`w-full min-h-[52px] px-4 flex items-center gap-3 rounded-2xl border border-accent/40 bg-accent/10 text-left text-sm font-semibold transition-colors hover:border-accent ${focusClass}`}>
          <FileSearch className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />
          <span className="flex-1">Voltar para a conferência de fatura</span>
          <ChevronRight className="w-4 h-4 text-muted" aria-hidden="true" />
        </button>
      )}

      {cards.length === 0 ? (
        <div className="card-elevated bg-surface border border-line rounded-2xl p-8 text-center">
          <CardIcon className="w-8 h-8 mx-auto text-muted" aria-hidden="true" />
          <p className="mt-3 text-sm text-soft">Nenhum cartão cadastrado.</p>
        </div>
      ) : (
        <ul className="cascade grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
          {cards.map(card => (
            <li key={card.id}>
              <button
                type="button"
                onClick={() => onOpen(card.id)}
                aria-current={isWide && open?.id === card.id ? 'true' : undefined}
                aria-label={`Ver ${card.name}, fatura do mês ${formatCurrency(usage[card.id] ?? 0)}`}
                className={`w-full card-elevated border rounded-2xl p-4 space-y-3 text-left transition-colors ${isWide && open?.id === card.id ? 'bg-accent/10 border-accent/50' : 'bg-surface border-line hover:border-edge'} ${focusClass}`}
              >
                <span className="flex items-center gap-3">
                  <CardThumb name={card.name} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold text-sm truncate">{card.name}</span>
                    <span className="block text-xs text-muted">Fecha dia {card.closingDay}</span>
                  </span>
                  <ChevronRight className="w-5 h-5 text-muted shrink-0" aria-hidden="true" />
                </span>
                <CardUsage card={card} used={usage[card.id] ?? 0} />
              </button>
            </li>
          ))}
        </ul>
      )}

      {onReconcileAll && !onResumeReconcile && cards.length > 0 && (
        <button type="button" onClick={onReconcileAll} className={`w-full min-h-[60px] px-4 py-2.5 flex items-center gap-3 rounded-2xl bg-raised border border-line hover:border-edge text-left transition-colors ${focusClass}`}>
          <FileSearch className="w-5 h-5 text-accent shrink-0" aria-hidden="true" />
          <span className="flex-1">
            <span className="block text-sm font-bold">{cards.length > 1 ? 'Conferir faturas' : 'Conferir fatura'}</span>
            <span className="block text-xs text-muted">{cards.length > 1 ? 'Envie as de todos os cartões de uma vez' : 'Compare com o arquivo do banco'}</span>
          </span>
          <ChevronRight className="w-4 h-4 text-muted shrink-0" aria-hidden="true" />
        </button>
      )}

      {onNew && (
        <button type="button" onClick={onNew} className={`w-full min-h-[52px] flex items-center justify-center gap-2 rounded-2xl border border-dashed border-edge text-sm font-semibold text-soft hover:text-ink hover:bg-raised transition-colors ${focusClass}`}>
          <Plus className="w-4 h-4" aria-hidden="true" />
          Novo cartão
        </button>
      )}
    </div>
  );
  if (!isWide) return list;
  return (
    <div className="grid grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)] gap-6 items-start">
      {list}
      {panel ?? detail}
    </div>
  );
}
