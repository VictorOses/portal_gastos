import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Link2 } from 'lucide-react';
import { cn, formatCurrency } from '../lib/utils';
import { cleanName, Entry, entryDescriptions, entryTotal, InvoiceCategory } from '../lib/reconcile';
import { useModal } from '../hooks/useModal';
import { Category, Transaction } from '../types';
import { ModalShell } from './ModalShell';
import type { ReconcileViewProps } from './ReconcileView';

interface ReconcileLinkModalProps {
  state: ReconcileViewProps['state'];
  entry: Entry;
  transactions: Transaction[];
  hiddenCategories: Category[];
  onClose: () => void;
}

const OPTIONS: { id: InvoiceCategory; label: string }[] = [
  { id: 'credit', label: 'Cartão' },
  { id: 'shared', label: 'Compartilhado' },
  { id: 'extra', label: 'Extra' },
];

const NEW_NAME = 'novo';
const inputClass = "w-full min-h-[44px] bg-canvas border border-line rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-accent transition-colors";
const labelClass = "block text-xs font-semibold text-gray-300 mb-1.5";

/** Ensina qual é o nome, no app, de uma descrição que vem na fatura. Não altera lançamentos. */
export function ReconcileLinkModal({ state, entry, transactions, hiddenCategories, onClose }: ReconcileLinkModalProps) {
  const dialogRef = useModal<HTMLDivElement>(true, onClose);
  const total = entryTotal(entry);
  const title = entry.group?.description ?? entry.purchases[0].description;

  const options = transactions
    .filter(t => t.category !== 'income')
    .sort((a, b) => a.description.localeCompare(b.description, 'pt-BR'));
  const offered = OPTIONS.filter(o => !hiddenCategories.includes(o.id));

  const [target, setTarget] = useState(() => options.find(t => t.value === total)?.id ?? NEW_NAME);
  const [name, setName] = useState(entry.purchases[0].description);
  const [category, setCategory] = useState<InvoiceCategory>(offered[0]?.id ?? 'credit');
  const [remember, setRemember] = useState(true);

  const chosen = options.find(t => t.id === target);
  const appName = cleanName(chosen ? chosen.description : name);

  const confirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!appName) return;
    const descriptions = entryDescriptions(entry);
    if (remember) {
      void state.saveLinks(descriptions.map(description => ({
        description,
        appName,
        category: chosen ? chosen.category : category,
        tagId: chosen?.tagId,
      })), 'Vínculo salvo');
    } else {
      state.linkOnce(descriptions.map(description => ({ description, appName })));
    }
    onClose();
  };

  return createPortal(
    <ModalShell
      isOpen
      dialogRef={dialogRef}
      onClose={onClose}
      titleId="reconcile-link-title"
      title="Vincular descrição"
      description={`Na fatura vem "${title}" · ${formatCurrency(total)}`}
      descriptionId="reconcile-link-desc"
      icon={Link2}
    >
      <form className="p-6 space-y-4" onSubmit={confirm} noValidate>
        <div>
          <label htmlFor="link-target" className={labelClass}>No app é</label>
          <select id="link-target" className={inputClass} value={target} onChange={e => setTarget(e.target.value)}>
            {options.map(t => <option key={t.id} value={t.id}>{t.description} · {formatCurrency(t.value)}</option>)}
            <option value={NEW_NAME}>Um nome novo…</option>
          </select>
        </div>

        {!chosen && (
          <>
            <div>
              <label htmlFor="link-name" className={labelClass}>Nome no app</label>
              <input id="link-name" className={inputClass} maxLength={120} value={name} onChange={e => setName(e.target.value)} />
            </div>
            <div>
              <span className={labelClass}>Categoria sugerida</span>
              <div role="group" aria-label="Categoria sugerida" className="grid grid-cols-3 gap-2">
                {offered.map(o => (
                  <button key={o.id} type="button" aria-pressed={category === o.id} onClick={() => setCategory(o.id)}
                    className={cn("min-h-[44px] px-2 rounded-xl border text-sm font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-accent", category === o.id ? "bg-accent/15 border-accent text-white" : "bg-canvas border-line text-gray-400")}>
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        <label className="flex items-center gap-3 min-h-[44px] text-sm cursor-pointer">
          <input type="checkbox" className="w-5 h-5 accent-indigo-600" checked={remember} onChange={e => setRemember(e.target.checked)} />
          Lembrar nas próximas faturas
        </label>

        <button type="submit" disabled={!appName} className="w-full min-h-[48px] bg-accent-solid hover:bg-accent-solid-hover disabled:opacity-60 text-white font-bold rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">
          Salvar vínculo
        </button>
      </form>
    </ModalShell>,
    document.body,
  );
}
