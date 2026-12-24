import { useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, Smartphone, Trash2, TriangleAlert } from 'lucide-react';
import { useModal } from '../hooks/useModal';
import { shortDate } from '../lib/reconcile';
import { formatCurrency } from '../lib/utils';
import { InvoiceMatch } from '../types';
import { ModalShell } from './ModalShell';
import { CardName, listClass, secondaryButtonClass } from './ReconcileEntryCard';

export interface OnlyInAppItem extends InvoiceMatch {
  cardName: string;
  possibleDuplicate: boolean;
}

interface ReconcileOnlyInAppProps {
  items: OnlyInAppItem[];
  busy: boolean;
  onRemove: (item: OnlyInAppItem) => Promise<void>;
}

/** Gastos anotados no cartão que não vieram na fatura */
export function ReconcileOnlyInApp({ items, busy, onRemove }: ReconcileOnlyInAppProps) {
  const [open, setOpen] = useState<OnlyInAppItem | null>(null);
  if (items.length === 0) return <p className="py-6 text-center text-sm text-muted">Nada sobrando no app.</p>;
  return (
    <>
      <p className="text-sm text-muted">Estão no app neste mês, mas não vieram na fatura.</p>
      <ul className={listClass}>
        {items.map(item => (
          <li key={item.itemId ?? item.transactionId}>
            <button type="button" onClick={() => setOpen(item)}
              className="w-full min-h-[56px] flex items-center gap-3 px-4 py-2 text-left rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent">
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-bold break-words">{item.description}</span>
                <span className="block text-xs text-muted break-words"><CardName name={item.cardName} /> · {shortDate(item.date)}</span>
                {item.possibleDuplicate && <span className="block text-xs font-bold text-warn">Parece repetido</span>}
              </span>
              <span className="text-sm font-bold tabular-nums whitespace-nowrap">{formatCurrency(item.value)}</span>
              <ChevronRight className="w-4 h-4 text-muted shrink-0" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {open && (
        <ItemModal
          item={open}
          busy={busy}
          onClose={() => setOpen(null)}
          onRemove={() => {
            setOpen(null);
            void onRemove(open);
          }}
        />
      )}
    </>
  );
}

function ItemModal({ item, busy, onClose, onRemove }: { item: OnlyInAppItem; busy: boolean; onClose: () => void; onRemove: () => void }) {
  const dialogRef = useModal<HTMLDivElement>(true, onClose);
  return createPortal(
    <ModalShell isOpen dialogRef={dialogRef} onClose={onClose} titleId="only-in-app-title" title={item.description}
      description={`${item.cardName} · ${shortDate(item.date)} · ${formatCurrency(item.value)}`} descriptionId="only-in-app-desc" icon={Smartphone}>
      <div className="p-6 space-y-5">
        {item.possibleDuplicate ? (
          <p className="flex items-start gap-2 p-3 rounded-xl bg-warn/10 text-sm text-warn">
            <TriangleAlert className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            Há outro gasto parecido, de mesmo valor, já conferido com a fatura. Este pode estar em dobro.
          </p>
        ) : (
          <p className="text-sm text-soft">Pode ter ficado para a próxima fatura ou estar anotado no cartão errado.</p>
        )}
        {item.itemId && <p className="text-xs text-muted">Faz parte de um grupo: só este item é excluído.</p>}
        <div className="grid gap-2 sm:grid-cols-2">
          <button type="button" onClick={onClose} className={secondaryButtonClass}>Manter</button>
          <button type="button" disabled={busy} onClick={onRemove} className={`${secondaryButtonClass} flex items-center justify-center gap-2 text-bad`}>
            <Trash2 className="w-4 h-4" aria-hidden="true" /> Excluir do app
          </button>
        </div>
      </div>
    </ModalShell>,
    document.body,
  );
}
