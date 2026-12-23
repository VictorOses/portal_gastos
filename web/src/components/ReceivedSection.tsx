import { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown, Handshake, Layers, Repeat } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { flashRow } from '../hooks/useSavedHighlight';
import { CATEGORIES } from '../lib/categories';
import { cn, formatCurrency } from '../lib/utils';
import { ReceivedShared } from '../types';
import { AnimatedNumber } from './AnimatedNumber';

interface ReceivedSectionProps {
  received: ReceivedShared;
  /** No painel do computador fica sempre aberto */
  isPanel?: boolean;
  /** Vindo da busca: abre o card e mostra onde está o lançamento */
  showId?: string;
  onShown?: () => void;
}

const percentText = (value: number) => `${value.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
const day = (date: string) => format(parseISO(date), 'dd/MM');

/** Compartilhados lançados por quem divide com você. Mesmo desenho das outras seções, sem nada para editar. */
export function ReceivedSection({ received, isPanel = false, showId, onShown }: ReceivedSectionProps) {
  const { name, percent, total, mine, transactions } = received;
  const bodyId = useId();
  const [isOpenByUser, setIsOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const isOpen = isPanel || isOpenByUser;
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!showId || !transactions.some(t => t.id === showId)) return;
    setIsOpen(true);
    flashRow(ref, showId);
    onShown?.();
  }, [showId, transactions, onShown]);

  const mineOf = (value: number) => Math.round(value * percent) / 100;

  const part = (label: string, partPercent: number, value: number, isMine: boolean) => (
    <span className="min-w-0">
      <span className="flex items-center gap-1.5 text-xs text-muted">
        <span className={cn('w-2 h-2 rounded-full', isMine ? 'bg-cat-shared' : 'bg-edge')} aria-hidden="true" />
        {label} {percentText(partPercent)}
      </span>
      <span className={cn('block text-sm tabular-nums', isMine ? 'font-bold' : 'font-medium text-soft')}>{formatCurrency(value)}</span>
    </span>
  );

  return (
    <section ref={ref} aria-label={`Dividido com ${name}`} className={cn('card-elevated bg-surface border rounded-2xl overflow-hidden transition-colors', isOpen && !isPanel ? 'border-accent/40' : 'border-line')}>
      <h3>
        <button type="button" disabled={isPanel} onClick={() => setIsOpen(v => !v)} aria-expanded={isPanel ? undefined : isOpen} aria-controls={isPanel ? undefined : bodyId}
          className="w-full min-h-[68px] py-3 pl-3.5 pr-3 flex items-center gap-3 text-left enabled:hover:bg-raised/60 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/70">
          <span className={cn('w-10 h-10 rounded-xl flex items-center justify-center shrink-0', CATEGORIES.shared.tileClass)} aria-hidden="true"><Handshake className="w-5 h-5" /></span>
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-bold font-display truncate">Dividido com {name}</span>
            <span className="block text-xs text-muted truncate">total {formatCurrency(total)}</span>
          </span>
          <span className="font-bold font-display text-base tabular-nums"><AnimatedNumber value={mine} /></span>
          {!isPanel && (
            <span className={cn('w-7 h-7 rounded-full bg-raised flex items-center justify-center shrink-0 transition-transform', isOpen && 'rotate-180')} aria-hidden="true">
              <ChevronDown className="w-4 h-4 text-soft" />
            </span>
          )}
        </button>
      </h3>
      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div id={bodyId} initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden border-t border-line">
            <div className="px-4 py-3 border-b border-line flex items-center gap-5">
              {part('Você', percent, mine, true)}
              {part(name, 100 - percent, total - mine, false)}
            </div>
            <ul className="p-2 space-y-1">
              {transactions.map(t => {
                const items = t.items ?? [];
                const isGroupOpen = expanded === t.id;
                return (
                  <li key={t.id}>
                    <div data-row={t.id} className="flex items-center gap-1 rounded-xl">
                      <div className="flex items-center gap-2 min-w-0 flex-1 min-h-[48px] p-2">
                        <span className="flex-1 min-w-0">
                          <span className="flex items-baseline gap-2 text-sm font-medium">
                            <span className="truncate">{t.description}</span>
                            {t.totalInstallments && <span className="text-xs text-muted shrink-0">{t.currentInstallment}/{t.totalInstallments}</span>}
                          </span>
                          <span className="flex items-center gap-2 text-xs text-muted">
                            <time dateTime={t.date}>{day(t.date)}</time>
                            {t.recurring && <span title="Repete todo mês"><Repeat className="w-3 h-3" aria-hidden="true" /><span className="sr-only">repete todo mês</span></span>}
                            {items.length > 0 && <span className="inline-flex items-center gap-1"><Layers className="w-3 h-3" aria-hidden="true" />{items.length} itens</span>}
                          </span>
                        </span>
                        <span className="text-sm font-bold tabular-nums shrink-0 text-right">
                          {formatCurrency(t.value)}
                          <span className="block text-xs font-normal text-muted">sua parte {formatCurrency(mineOf(t.value))}</span>
                        </span>
                      </div>
                      {items.length > 0 && (
                        <button type="button" onClick={() => setExpanded(isGroupOpen ? null : t.id)} aria-expanded={isGroupOpen} aria-label={`${isGroupOpen ? 'Esconder' : 'Ver'} itens de ${t.description}`}
                          className="w-11 h-11 flex items-center justify-center rounded-xl text-muted hover:text-ink hover:bg-ink/10 transition-colors">
                          <ChevronDown className={cn('w-4 h-4 transition-transform', isGroupOpen && 'rotate-180')} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                    {isGroupOpen && (
                      <ul className="ml-4 mr-1 mb-2 pl-3 border-l border-line">
                        {items.map(i => (
                          <li key={i.id} className="min-h-[36px] flex items-center gap-2 text-xs">
                            <span className="flex-1 truncate text-soft">{i.description}</span>
                            <span className="text-soft font-medium tabular-nums">{formatCurrency(i.value)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="px-4 pb-3 text-xs text-muted">
              {transactions.length === 0 ? `${name} ainda não lançou nada neste mês.` : `Quem lança e corrige é ${name}.`}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
