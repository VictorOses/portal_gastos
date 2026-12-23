import { useState } from 'react';
import type { ReactNode } from 'react';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { ChevronRight, Copy, Pencil, Repeat, Tag as TagIcon, Trash2 } from 'lucide-react';
import { useDiscardGuard } from '../hooks/useDiscardGuard';
import { useModal } from '../hooks/useModal';
import { CATEGORIES } from '../lib/categories';
import { cardsOf, dayOf, monthKeyToDate } from '../lib/finance';
import { cn, formatCurrency } from '../lib/utils';
import { Category, CreditCard, Tag, Transaction, TransactionDraft } from '../types';
import { CardThumb } from './CardThumb';
import { CategoryPicker } from './CategoryPicker';
import { ModalShell } from './ModalShell';
import { PlaceRow } from './PlaceRow';
import { TransactionForm } from './TransactionForm';

/** O que abrir: o resumo, ou direto a edição (num item do grupo, se informado) */
export interface TransactionTarget {
  id: string;
  mode: 'view' | 'edit';
  itemId?: string;
}

interface TransactionModalProps {
  target: TransactionTarget | null;
  /** null = fechado */
  transaction: Transaction | null;
  monthKey: string;
  cards: CreditCard[];
  tags: Tag[];
  /** Categorias para onde o lançamento pode ir (as seções visíveis) */
  categories: Category[];
  /** Sua parte (0–100%) nos compartilhados */
  sharedPercent: number;
  onCreateTag: (name: string) => Promise<Tag | null>;
  onClose: () => void;
  /** Resolve true quando salvou; o modal só fecha nesse caso */
  onUpdate: (id: string, draft: TransactionDraft, category: Category) => Promise<boolean>;
  onAdd: (category: Category, draft: TransactionDraft) => Promise<boolean>;
  onRemove: (id: string) => void;
  onRemovePlace: (transaction: Transaction) => void;
}

type Mode = 'view' | 'edit' | 'duplicate';

const actionClass = "min-h-[48px] px-3 flex items-center justify-center gap-1.5 rounded-xl text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70";

/** Resumo de um lançamento, com editar, duplicar e excluir */
export function TransactionModal({
  target, transaction, monthKey, cards, tags, categories, sharedPercent, onCreateTag, onClose, onUpdate, onAdd, onRemove, onRemovePlace,
}: TransactionModalProps) {
  const isOpen = transaction !== null;
  const [mode, setMode] = useState<Mode>('view');
  const [itemId, setItemId] = useState<string>();
  const [category, setCategory] = useState<Category>('extra');
  const [isChoosingCategory, setIsChoosingCategory] = useState(false);
  const { leave, setDirty, reset, overlay } = useDiscardGuard();

  const start = (next: Mode, item?: string) => {
    reset();
    setMode(next);
    setItemId(item);
    setIsChoosingCategory(false);
    if (transaction) setCategory(transaction.category);
  };
  // Só ao abrir (e antes de pintar): o mês recalculado troca o objeto, mas não deve voltar a tela para o começo
  const [shown, setShown] = useState<TransactionTarget | null>(null);
  if (target !== shown) {
    setShown(target);
    if (target) start(target.mode, target.itemId);
  }

  const close = () => leave(onClose);
  const dialogRef = useModal<HTMLDivElement>(isOpen, close);
  // Quem veio do resumo volta para ele; quem abriu direto na edição, fecha
  const cancel = () => leave(target?.mode === 'view' ? () => start('view') : onClose);

  if (!transaction) {
    return <ModalShell isOpen={false} dialogRef={dialogRef} onClose={onClose} titleId="transaction-title" title="">{null}</ModalShell>;
  }

  const config = CATEGORIES[mode === 'view' ? transaction.category : category];
  const title = { view: transaction.description, edit: 'Editar lançamento', duplicate: 'Duplicar lançamento' }[mode];

  return (
    <ModalShell
      isOpen={isOpen}
      dialogRef={dialogRef}
      onClose={close}
      titleId="transaction-title"
      title={title}
      description={config.label}
      icon={mode === 'view' ? config.icon : mode === 'edit' ? Pencil : Copy}
      iconClassName={mode === 'view' ? config.tileClass : undefined}
      overlay={overlay}
    >
      {mode === 'view' ? (
        <Summary
          transaction={transaction}
          monthKey={monthKey}
          cards={cards}
          tags={tags}
          sharedPercent={sharedPercent}
          onEdit={item => start('edit', item)}
          onDuplicate={() => start('duplicate')}
          onRemovePlace={() => onRemovePlace(transaction)}
          onRemove={() => {
            onRemove(transaction.id);
            onClose();
          }}
        />
      ) : (
        <div key={mode} className="p-6 step-in">
          <TransactionForm
            category={category}
            monthKey={monthKey}
            cards={cards}
            tags={tags}
            onCreateTag={onCreateTag}
            transaction={transaction}
            duplicate={mode === 'duplicate'}
            openItemId={itemId}
            onDirtyChange={dirty => setDirty(dirty || category !== transaction.category)}
            categoryField={isChoosingCategory ? (
              <CategoryPicker
                categories={categories}
                value={category}
                onChange={setCategory}
              />
            ) : (
              <div className="flex items-center gap-2.5 min-h-[52px] pl-2.5 pr-1 rounded-xl border border-line">
                <span className={cn("w-7 h-7 rounded-lg flex items-center justify-center shrink-0", config.tileClass)} aria-hidden="true">
                  <config.icon className="w-3.5 h-3.5" />
                </span>
                <span className="flex-1 min-w-0 text-sm font-medium truncate"><span className="sr-only">Categoria: </span>{config.label}</span>
                <button
                  type="button"
                  onClick={() => setIsChoosingCategory(true)}
                  aria-label="Trocar categoria"
                  className="min-h-[44px] px-3 text-sm font-bold text-accent hover:text-ink rounded-xl transition-colors"
                >
                  Trocar
                </button>
              </div>
            )}
            onSubmit={async draft => {
              const saved = await (mode === 'edit' ? onUpdate(transaction.id, draft, category) : onAdd(category, draft));
              if (saved) onClose();
              return saved;
            }}
            onCancel={cancel}
          />
        </div>
      )}
    </ModalShell>
  );
}

interface SummaryProps {
  transaction: Transaction;
  monthKey: string;
  cards: CreditCard[];
  tags: Tag[];
  sharedPercent: number;
  onEdit: (itemId?: string) => void;
  onDuplicate: () => void;
  onRemovePlace: () => void;
  onRemove: () => void;
}

function Summary({ transaction: t, monthKey, cards, tags, sharedPercent, onEdit, onDuplicate, onRemovePlace, onRemove }: SummaryProps) {
  const { dayOnly } = CATEGORIES[t.category];
  const items = t.items ?? [];
  const usedCards = cardsOf(t);
  const tagName = (id?: string) => tags.find(x => x.id === id)?.name;
  const shortDate = (date: string) => (dayOnly ? `dia ${dayOf(date)}` : format(parseISO(date), 'dd/MM'));

  const card = (id: string) => {
    const found = cards.find(c => c.id === id);
    return <span className="inline-flex items-center gap-1.5">{found && <CardThumb name={found.name} size="sm" />}{found?.name ?? 'Cartão removido'}</span>;
  };
  const tag = (name: string) => <span className="inline-flex items-center gap-1.5"><TagIcon className="w-3.5 h-3.5 text-muted" aria-hidden="true" />{name}</span>;

  const { currentInstallment: current, totalInstallments: total } = t;
  const rows: [string, ReactNode][] = [];
  // O grupo não tem data própria: cada item mostra a sua
  if (items.length === 0) rows.push([dayOnly ? 'Dia' : 'Data', dayOnly ? dayOf(t.date) : format(parseISO(t.date), "EEEE, d 'de' MMMM", { locale: ptBR })]);
  if (usedCards.length === 1 && usedCards[0]) rows.push(['Cartão', card(usedCards[0])]);
  if (tagName(t.tagId)) rows.push(['Tag', tag(tagName(t.tagId)!)]);
  if (current && total) {
    const start = monthKeyToDate(monthKey);
    const last = new Date(start.getFullYear(), start.getMonth() + total - current, 1);
    rows.push(['Parcela', (
      <span className="block text-right">
        {current} de {total}
        <span className="block text-xs text-muted font-normal">
          {current === total ? <>última parcela <span aria-hidden="true">🎉</span></> : `termina em ${format(last, "MMMM 'de' yyyy", { locale: ptBR })}`}
        </span>
      </span>
    )]);
  }
  if (t.recurring) rows.push(['Repete', <span className="inline-flex items-center gap-1.5"><Repeat className="w-3.5 h-3.5 text-muted" aria-hidden="true" />todo mês</span>]);

  return (
    <div className="px-6 pt-5 step-in">
      <p className={cn("text-3xl font-bold font-display tabular-nums tracking-tight", t.category === 'income' && "text-ok")}>{formatCurrency(t.value)}</p>
      {t.category === 'shared' && (
        <p className="text-sm text-muted mt-1">Sua parte ({sharedPercent}%): <strong className="text-soft">{formatCurrency(Math.round(t.value * sharedPercent) / 100)}</strong></p>
      )}

      {rows.length > 0 && (
        <dl className="mt-4 divide-y divide-line">
          {rows.map(([label, value]) => (
            <div key={label} className="flex items-center justify-between gap-4 min-h-[44px] py-2 text-sm">
              <dt className="text-muted">{label}</dt>
              <dd className="font-medium text-right">{value}</dd>
            </div>
          ))}
        </dl>
      )}

      {t.place && <div className="mt-3"><PlaceRow place={t.place} onRemove={onRemovePlace} /></div>}

      {items.length > 0 && (
        <section className="mt-4">
          <h3 className="text-xs font-semibold text-soft mb-1">{items.length} {items.length === 1 ? 'item' : 'itens'} <span className="font-normal text-muted">· toque para corrigir</span></h3>
          <ul className="-mx-2 divide-y divide-line">
            {items.map(item => {
              const itemCard = item.cardId ?? t.cardId;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onEdit(item.id)}
                    aria-label={`Editar item ${item.description}`}
                    className="w-full min-h-[52px] px-2 py-2 flex items-center gap-2 text-left rounded-lg hover:bg-raised transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/70"
                  >
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-medium truncate">{item.description}</span>
                      <span className="flex items-center gap-2 text-xs text-muted whitespace-nowrap overflow-hidden">
                        <time dateTime={item.date}>{shortDate(item.date)}</time>
                        {tagName(item.tagId) && <span className="inline-flex items-center gap-1"><TagIcon className="w-3 h-3" aria-hidden="true" />{tagName(item.tagId)}</span>}
                        {usedCards.length > 1 && (itemCard ? card(itemCard) : 'Sem cartão')}
                      </span>
                    </span>
                    <span className="text-sm font-bold tabular-nums shrink-0">{formatCurrency(item.value)}</span>
                    <ChevronRight className="w-4 h-4 text-muted shrink-0" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div
        className="sticky bottom-0 -mx-6 mt-5 px-4 pt-3 flex gap-1.5 bg-surface border-t border-line"
        style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
      >
        <button type="button" autoFocus onClick={() => onEdit()} className={cn(actionClass, "flex-1 bg-accent-solid text-on-accent hover:bg-accent-solid-hover")}>
          <Pencil className="w-4 h-4" aria-hidden="true" />Editar
        </button>
        <button type="button" onClick={onDuplicate} className={cn(actionClass, "text-soft bg-raised hover:text-ink")}>
          <Copy className="w-4 h-4" aria-hidden="true" />Duplicar
        </button>
        <button type="button" onClick={onRemove} className={cn(actionClass, "text-bad bg-bad/10 hover:bg-bad/20")}>
          <Trash2 className="w-4 h-4" aria-hidden="true" />Excluir
        </button>
      </div>
    </div>
  );
}
