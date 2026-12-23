import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { addDays, format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { ChevronDown, Layers, Repeat, Tag as TagIcon } from 'lucide-react';
import { flashRow, useSavedHighlight } from '../hooks/useSavedHighlight';
import { CATEGORIES } from '../lib/categories';
import { DayEntry, dayEntries, DayGroup, groupByDay } from '../lib/dayEntries';
import { cn, formatCurrency } from '../lib/utils';
import { Category, CreditCard, ReceivedShared, Tag, Transaction, TransactionDraft } from '../types';
import { CardThumb } from './CardThumb';
import { TransactionModal, TransactionTarget } from './TransactionModal';

interface DayListProps {
  transactions: Transaction[];
  monthKey: string;
  cards: CreditCard[];
  tags: Tag[];
  categories: Category[];
  sharedPercent: number;
  /** Compartilhados de quem divide com você: aparecem no dia, sem editar */
  received?: ReceivedShared;
  /** Só o que está neste cartão, pelo valor cheio */
  cardId?: string;
  onCreateTag: (name: string) => Promise<Tag | null>;
  onUpdate: (id: string, draft: TransactionDraft, category: Category) => Promise<boolean>;
  onAdd: (category: Category, draft: TransactionDraft) => Promise<boolean>;
  onRemove: (id: string) => void;
  onRemovePlace: (transaction: Transaction) => void;
  saved?: { id: string } | null;
  /** Abre o resumo deste lançamento (escolhido na busca) */
  editRequestId?: string;
  onEditRequestHandled?: () => void;
}

/** Ex.: "Hoje", "Ontem", "Sex, 18/12" */
const dayLabel = (date: string) => {
  const today = new Date();
  if (date === format(today, 'yyyy-MM-dd')) return 'Hoje';
  if (date === format(addDays(today, -1), 'yyyy-MM-dd')) return 'Ontem';
  const text = format(parseISO(date), 'EEEEEE, dd/MM', { locale: ptBR });
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** Tudo do mês numa lista só, separado por dia, do mais recente para o mais antigo */
export function DayList({
  transactions, monthKey, cards, tags, categories, sharedPercent, received, cardId, onCreateTag, onUpdate, onAdd, onRemove, onRemovePlace, saved, editRequestId, onEditRequestHandled,
}: DayListProps) {
  const [target, setTarget] = useState<TransactionTarget | null>(null);
  const [showUpcoming, setShowUpcoming] = useState(false);
  const ref = useSavedHighlight<HTMLElement>(saved, transactions);

  useEffect(() => {
    if (!editRequestId) return;
    if (transactions.some(t => t.id === editRequestId)) setTarget({ id: editRequestId, mode: 'view' });
    // De outra pessoa não há o que abrir: só mostra onde está
    else if (received?.transactions.some(t => t.id === editRequestId)) flashRow(ref, editRequestId);
    else return;
    onEditRequestHandled?.();
  }, [editRequestId, transactions, received, onEditRequestHandled]);

  const { past, upcoming } = useMemo(() => {
    const own = dayEntries(transactions.filter(t => categories.includes(t.category)), sharedPercent, cardId);
    const theirs = received ? dayEntries(received.transactions, received.percent).map(e => ({ ...e, key: `r:${e.key}`, from: received.name })) : [];
    const days = groupByDay([...own, ...theirs]);
    // No mês de hoje, o que ainda vai acontecer fica recolhido: a lista começa pelo que acabou de acontecer
    const today = format(new Date(), 'yyyy-MM-dd');
    const isAhead = (d: DayGroup) => !cardId && today.startsWith(monthKey) && d.date > today;
    return { past: days.filter(d => !isAhead(d)), upcoming: days.filter(isAhead) };
  }, [transactions, categories, sharedPercent, received, cardId, monthKey]);
  const upcomingCount = upcoming.reduce((n, d) => n + d.entries.length, 0);

  const renderEntry = (e: DayEntry) => {
    const { icon: Icon, tileClass, label } = CATEGORIES[e.category];
    const tag = tags.find(t => t.id === e.tagId)?.name;
    const card = cards.find(c => c.id === e.cardId);
    const Row = e.from ? 'div' : 'button';
    return (
      <motion.div
        key={e.key}
        data-row={e.transactionId}
        initial={{ opacity: 0, height: 0 }}
        animate={{ opacity: 1, height: 'auto' }}
        exit={{ opacity: 0, height: 0, transition: { duration: 0.24 } }}
        transition={{ duration: 0.24 }}
        className="overflow-hidden rounded-xl hover:bg-raised transition-colors"
      >
        <Row
          type={e.from ? undefined : 'button'}
          onClick={e.from ? undefined : () => setTarget(e.itemId ? { id: e.transactionId, mode: 'edit', itemId: e.itemId } : { id: e.transactionId, mode: 'view' })}
          aria-label={e.from ? undefined : `${e.itemId ? 'Editar item' : 'Ver'} ${e.description}, ${formatCurrency(e.value)}, ${label}`}
          className="w-full min-h-[56px] p-2 flex items-center gap-3 text-left rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/70"
        >
          <span className={cn("w-9 h-9 rounded-xl flex items-center justify-center shrink-0", tileClass)} title={label} aria-hidden="true">
            <Icon className="w-4 h-4" />
          </span>
          <span className="flex-1 min-w-0">
            <span className="flex items-baseline gap-2 text-sm font-medium">
              <span className="truncate">{e.description}</span>
              {e.installment && <span className="text-xs text-muted shrink-0">{e.installment}</span>}
            </span>
            <span className="flex items-center gap-2 text-xs text-muted whitespace-nowrap overflow-hidden empty:hidden">
              {e.from && <span className="shrink-0">de {e.from}</span>}
              {e.recurring && <span title="Repete todo mês" className="shrink-0"><Repeat className="w-3 h-3" aria-hidden="true" /><span className="sr-only">repete todo mês</span></span>}
              {e.group && <span className="inline-flex items-center gap-1 shrink-0"><Layers className="w-3 h-3" aria-hidden="true" />{e.group}</span>}
              {tag && <span className="inline-flex items-center gap-1 min-w-0"><TagIcon className="w-3 h-3 shrink-0" aria-hidden="true" /><span className="sr-only">Tag: </span><span className="truncate">{tag}</span></span>}
              {/* Na tela de um cartão todas as linhas são dele: repetir seria ruído */}
              {e.cardId && !cardId && (
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  {card && <CardThumb name={card.name} size="sm" />}
                  <span className="truncate">{card?.name ?? 'Cartão removido'}</span>
                </span>
              )}
            </span>
          </span>
          <span className={cn("text-sm font-bold tabular-nums shrink-0 text-right", e.category === 'income' ? "text-ok" : "text-ink")}>
            {e.category === 'income' && '+ '}{formatCurrency(e.mine)}
            {e.mine !== e.value && <span className="block text-xs font-normal text-muted">total {formatCurrency(e.value)}</span>}
          </span>
        </Row>
      </motion.div>
    );
  };

  const renderDay = ({ date, entries, spent }: DayGroup) => (
    <motion.div key={date} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.24 }} className="overflow-hidden 2xl:break-inside-avoid" role="group" aria-label={dayLabel(date)}>
      <p className="flex items-center justify-between px-2 pt-3 pb-0.5 text-xs font-semibold text-muted" aria-hidden="true">
        {dayLabel(date)}
        {spent > 0 && <span className="font-normal tabular-nums">{formatCurrency(spent)}</span>}
      </p>
      <AnimatePresence initial={false}>{entries.map(renderEntry)}</AnimatePresence>
    </motion.div>
  );

  return (
    <section ref={ref} aria-label={cardId ? 'Compras no cartão' : 'Lançamentos por dia'} className="card-elevated bg-surface border border-line rounded-2xl p-2">
      {upcomingCount > 0 && (
        <>
          <button
            type="button"
            onClick={() => setShowUpcoming(v => !v)}
            aria-expanded={showUpcoming}
            className="w-full min-h-[44px] px-2 flex items-center gap-2 text-left text-sm text-soft rounded-xl hover:bg-raised transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/70"
          >
            <span className="flex-1">Ainda neste mês <span className="text-muted">({upcomingCount})</span></span>
            <span className="text-xs text-muted tabular-nums">{formatCurrency(upcoming.reduce((sum, d) => sum + Math.round(d.spent * 100), 0) / 100)}</span>
            <ChevronDown className={cn("w-4 h-4 transition-transform", showUpcoming && "rotate-180")} aria-hidden="true" />
          </button>
          {showUpcoming && <div className="step-in pb-2">{upcoming.map(renderDay)}</div>}
          <div className="border-t border-line" />
        </>
      )}
      <div className="cascade 2xl:columns-2 2xl:gap-6">
        <AnimatePresence initial={false}>{past.map(renderDay)}</AnimatePresence>
      </div>
      {past.length === 0 && (
        <p className="py-6 text-center text-muted text-xs">
          <span className="cricket text-lg mr-1.5 align-middle" aria-hidden="true">🦗</span>
          {cardId ? 'Cri, cri… nenhuma compra neste mês' : upcomingCount > 0 ? 'Cri, cri… nada até hoje' : 'Cri, cri… nenhum registro neste mês'}
        </p>
      )}

      <TransactionModal
        target={target}
        transaction={target ? transactions.find(t => t.id === target.id) ?? null : null}
        monthKey={monthKey}
        cards={cards}
        tags={tags}
        categories={categories}
        sharedPercent={sharedPercent}
        onCreateTag={onCreateTag}
        onClose={() => setTarget(null)}
        onUpdate={onUpdate}
        onAdd={onAdd}
        onRemove={onRemove}
        onRemovePlace={onRemovePlace}
      />
    </section>
  );
}
