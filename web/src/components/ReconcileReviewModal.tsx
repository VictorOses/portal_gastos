import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { ListPlus, Loader2 } from 'lucide-react';
import { cn, formatCurrency } from '../lib/utils';
import { CATEGORIES } from '../lib/categories';
import {
  buildAdditions, completeGroup, dateInMonth, Entry, InvoiceCategory, missingItems, missingValue,
  NewEntryForm, ReconcileAction, shortDate, SourcedEntry, sourcedPurchases, sumValues,
} from '../lib/reconcile';
import { useModal } from '../hooks/useModal';
import { Category, InvoicePurchase, Tag, Transaction } from '../types';
import { ModalShell } from './ModalShell';
import { TagPicker } from './TagPicker';

interface ReconcileReviewModalProps {
  /** Compras não registradas a incluir, ou um grupo parcial a completar */
  entries: SourcedEntry[];
  monthKey: string;
  transactions: Transaction[];
  hiddenCategories: Category[];
  sharedPercent: number;
  tags: Tag[];
  onCreateTag: (name: string) => Promise<Tag | null>;
  /** Grava na ordem e para na primeira falha (o erro é avisado) */
  onConfirm: (actions: ReconcileAction[]) => Promise<void>;
  onClose: () => void;
}

const OPTIONS: { id: InvoiceCategory; label: string }[] = [
  { id: 'credit', label: 'Cartão' },
  { id: 'shared', label: 'Compartilhado' },
  { id: 'extra', label: 'Extra' },
];

/** Extras não aceitam parcelamento */
const categoriesFor = (purchases: InvoicePurchase[], offered: typeof OPTIONS) =>
  offered.filter(o => !purchases.some(p => p.installment) || CATEGORIES[o.id].installments);

/** A escolhida, se servir para essas compras; senão a primeira que serve */
const effectiveCategory = (form: NewEntryForm, offered: typeof OPTIONS) => {
  const categories = categoriesFor(form.purchases, offered);
  return categories.some(o => o.id === form.category) ? form.category : categories[0]?.id;
};

const inputClass = "w-full min-h-[44px] bg-canvas border border-edge rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-accent transition-colors";
const labelClass = "block text-xs font-semibold text-soft mb-1.5";
const choiceClass = (active: boolean) => cn(
  "min-h-[44px] px-2 rounded-xl border text-sm font-bold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent",
  active ? "bg-accent/15 border-accent text-ink" : "bg-canvas border-line text-muted hover:text-ink",
);

export function ReconcileReviewModal({
  entries, monthKey, transactions, hiddenCategories, sharedPercent, tags, onCreateTag, onConfirm, onClose,
}: ReconcileReviewModalProps) {
  const [isSaving, setIsSaving] = useState(false);
  const close = () => {
    if (!isSaving) onClose();
  };
  const dialogRef = useModal<HTMLDivElement>(true, close);

  const offered = OPTIONS.filter(o => !hiddenCategories.includes(o.id));
  const defaultCategory = offered[0]?.id ?? 'credit';

  const partial = entries.find(e => e.entry.status === 'partial');
  const completing = partial?.entry;
  const target = completing && transactions.find(t => t.id === completing.group?.id);

  const [forms, setForms] = useState<NewEntryForm[]>(() => entries
    .filter(e => e.entry.status === 'pending')
    .map(source => {
      const purchases = sourcedPurchases(source);
      // Um vínculo salvo preenche nome, categoria e tag
      const link = purchases[0].link;
      return {
        key: `${source.invoiceKey}-${source.entry.key}`,
        purchases,
        mode: 'group' as const,
        name: link?.appName ?? purchases[0].description,
        category: offered.find(o => o.id === link?.category)?.id ?? defaultCategory,
        tagId: tags.find(t => t.id === link?.tagId && t.active)?.id ?? '',
      };
    }));
  /** Nulo = o usuário não mexeu: lembra, menos quando juntou compras diferentes num grupo só */
  const [rememberChoice, setRemember] = useState<boolean | null>(null);
  const [isJoined, setIsJoined] = useState(false);
  const [joined, setJoined] = useState<NewEntryForm>({ key: 'joined', purchases: [], mode: 'group', name: 'Compras diversas', category: defaultCategory, tagId: '' });

  // Parcelas não podem ser agrupadas
  const joinable = forms.filter(f => !f.purchases.some(p => p.installment));
  const joinedPurchases = joinable.flatMap(f => f.purchases);
  const useJoined = isJoined && joinable.length > 1;
  const shownForms = useJoined
    ? [{ ...joined, purchases: joinedPurchases }, ...forms.filter(f => !joinable.includes(f))]
    : forms;
  const visibleForms = shownForms.map(f => ({ ...f, category: effectiveCategory(f, offered) ?? f.category }));

  const change = (key: string, changes: Partial<NewEntryForm>) => {
    if (key === 'joined') setJoined(current => ({ ...current, ...changes }));
    else setForms(current => current.map(f => f.key === key ? { ...f, ...changes } : f));
  };

  const total = completing ? missingValue(completing) : sumValues(forms.flatMap(f => f.purchases.map(p => p.value)));
  const isValid = completing ? !!target : visibleForms.every(f => f.name.trim() && effectiveCategory(f, offered));

  const remember = rememberChoice ?? !useJoined;

  const confirm = async () => {
    if (!isValid || isSaving) return;
    setIsSaving(true);
    const actions = partial && target
      ? [completeGroup(target, partial, monthKey)]
      : buildAdditions(visibleForms, monthKey);
    await onConfirm(remember ? actions : actions.map(a => ({ ...a, links: [] })));
    // Mesmo com falha, fecha: a conferência é refeita e mostra o que ainda falta, sem duplicar
    onClose();
  };

  // Fora da árvore animada da aba, para o modal cobrir a tela inteira
  return createPortal(
    <ModalShell
      isOpen
      dialogRef={dialogRef}
      onClose={close}
      titleId="reconcile-review-title"
      title={completing ? 'Completar o grupo' : 'Revisar antes de incluir'}
      description="Valor, cartão e parcela vêm da fatura."
      descriptionId="reconcile-review-desc"
      icon={ListPlus}
      size="lg"
    >
      <div className="p-6 space-y-4">
        {completing && (target
          ? <Completion entry={completing} transaction={target} monthKey={monthKey} />
          : <p role="alert" className="text-sm text-bad">Este lançamento não está mais no mês. Feche e confira de novo.</p>)}

        {!completing && offered.length === 0 && (
          <p role="alert" className="text-sm text-warn">Cartão, Compartilhados e Extras estão escondidos neste mês. Mostre uma dessas seções para incluir.</p>
        )}

        {!completing && joinable.length > 1 && (
          <label className="flex items-center gap-3 min-h-[48px] px-3 border border-accent/60 rounded-xl text-sm font-bold cursor-pointer">
            <input type="checkbox" className="w-5 h-5 accent-accent-solid" checked={isJoined} onChange={e => setIsJoined(e.target.checked)} />
            Agrupar as {joinable.length} selecionadas em um só
          </label>
        )}

        {!completing && visibleForms.map(form => (
          <FormCard
            key={form.key}
            form={form}
            monthKey={monthKey}
            offered={offered}
            sharedPercent={sharedPercent}
            tags={tags}
            onCreateTag={onCreateTag}
            onChange={changes => change(form.key, changes)}
          />
        ))}

        <label className="flex items-center gap-3 min-h-[44px] text-sm cursor-pointer">
          <input type="checkbox" className="w-5 h-5 accent-accent-solid" checked={remember} onChange={e => setRemember(e.target.checked)} />
          Lembrar {completing || visibleForms.length === 1 ? 'este vínculo' : 'estes vínculos'}
        </label>

        <button
          type="button"
          onClick={confirm}
          disabled={!isValid || isSaving}
          className="w-full min-h-[48px] flex items-center justify-center gap-2 bg-accent-solid hover:bg-accent-solid-hover disabled:opacity-60 text-on-accent font-bold rounded-xl transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {isSaving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          {isSaving ? 'Gravando…' : `Confirmar ${formatCurrency(total)}`}
        </button>
      </div>
    </ModalShell>,
    document.body,
  );
}

function Completion({ entry, transaction, monthKey }: { entry: Entry; transaction: Transaction; monthKey: string }) {
  const added = missingItems(entry, monthKey);
  const difference = missingValue(entry);
  return (
    <div className="border border-line rounded-xl p-4 space-y-2">
      <p className="font-bold break-words">{transaction.description}</p>
      <AmountLine label="Hoje no app" value={transaction.value} />
      {added.map((item, i) => (
        <div key={i}>
          <AmountLine label={`+ ${item.description}`} value={item.value} />
        </div>
      ))}
      <div className="pt-2 border-t border-line">
        <AmountLine label="Fica" value={sumValues([transaction.value, difference])} strong />
      </div>
      {!transaction.items?.length && (
        <p className="text-xs text-muted">O lançamento vira um grupo, com o valor atual como primeiro item.</p>
      )}
    </div>
  );
}

function AmountLine({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className={cn("flex justify-between gap-3 text-sm", strong ? "font-bold" : "text-soft")}>
      <span className="min-w-0 break-words">{label}</span>
      <span className="tabular-nums whitespace-nowrap">{formatCurrency(value)}</span>
    </div>
  );
}

interface FormCardProps {
  form: NewEntryForm;
  monthKey: string;
  offered: typeof OPTIONS;
  sharedPercent: number;
  tags: Tag[];
  onCreateTag: (name: string) => Promise<Tag | null>;
  onChange: (changes: Partial<NewEntryForm>) => void;
}

const FormCard: React.FC<FormCardProps> = ({ form, monthKey, offered, sharedPercent, tags, onCreateTag, onChange }) => {
  const { purchases } = form;
  const value = sumValues(purchases.map(p => p.value));
  const installment = purchases.find(p => p.installment)?.installment;
  const isJoinedCard = form.key === 'joined';
  const categories = categoriesFor(purchases, offered);
  const moved = purchases.some((p: InvoicePurchase) => dateInMonth(p.date, monthKey) !== p.date);

  return (
    <div className="border border-line rounded-xl p-4 space-y-3">
      <div className="flex justify-between gap-3 text-sm">
        <span className="text-muted">
          {purchases.length > 1 ? `${purchases.length} compras` : shortDate(purchases[0].date)}
          {installment && ` · parcela ${installment}`}
        </span>
        <span className="font-bold tabular-nums">{formatCurrency(value)}</span>
      </div>

      {purchases.length > 1 && !isJoinedCard && (
        <div role="group" aria-label="Como incluir" className="grid grid-cols-2 gap-2">
          <button type="button" aria-pressed={form.mode === 'group'} className={choiceClass(form.mode === 'group')} onClick={() => onChange({ mode: 'group' })}>
            Um grupo só
          </button>
          <button type="button" aria-pressed={form.mode === 'split'} className={choiceClass(form.mode === 'split')} onClick={() => onChange({ mode: 'split' })}>
            {purchases.length} lançamentos
          </button>
        </div>
      )}

      <div>
        <label htmlFor={`reconcile-name-${form.key}`} className={labelClass}>Descrição</label>
        <input id={`reconcile-name-${form.key}`} className={inputClass} maxLength={120} value={form.name} onChange={e => onChange({ name: e.target.value })} />
      </div>

      <div>
        <span className={labelClass}>Lançar como</span>
        <div role="group" aria-label="Lançar como" className={cn("grid gap-2", categories.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
          {categories.map(o => (
            <button key={o.id} type="button" aria-pressed={form.category === o.id} className={choiceClass(form.category === o.id)} onClick={() => onChange({ category: o.id })}>
              {o.label}
            </button>
          ))}
        </div>
      </div>

      <TagPicker tags={tags} value={form.tagId} onChange={tagId => onChange({ tagId })} onCreate={onCreateTag} />

      {moved && <p className="text-xs text-muted">Compra de outro mês entra no dia 01, com a data original na descrição.</p>}
      {form.category === 'shared' && (
        <p className="text-xs text-muted">Sua parte ({sharedPercent}%): {formatCurrency(value * sharedPercent / 100)}.</p>
      )}
    </div>
  );
};
