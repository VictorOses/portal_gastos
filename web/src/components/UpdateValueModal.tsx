import { useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { formatCurrency } from '../lib/utils';
import { useModal } from '../hooks/useModal';
import { DetectedPurchase, Transaction } from '../types';
import { ModalShell } from './ModalShell';

interface UpdateValueModalProps {
  isOpen: boolean;
  onClose: () => void;
  purchase: DetectedPurchase | null;
  transaction: Transaction | null;
  onConfirm: () => Promise<void>;
}

/** Confirmação antes de trocar o valor de um lançamento existente pelo valor cobrado pelo banco. */
export function UpdateValueModal({ isOpen, onClose, purchase, transaction, onConfirm }: UpdateValueModalProps) {
  const dialogRef = useModal<HTMLDivElement>(isOpen, onClose);
  const [isSaving, setIsSaving] = useState(false);

  const confirm = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      await onConfirm();
    } finally {
      setIsSaving(false);
    }
  };

  const diff = purchase && transaction ? purchase.value - transaction.value : 0;

  return (
    <ModalShell
      isOpen={isOpen && !!purchase && !!transaction}
      dialogRef={dialogRef}
      onClose={onClose}
      titleId="update-value-title"
      title="Atualizar valor"
      description={transaction ? `“${transaction.description}” passa a ter o valor cobrado pelo banco.` : undefined}
      descriptionId="update-value-desc"
      icon={RefreshCw}
    >
      {purchase && transaction && (
        <div className="p-6 space-y-4">
          <dl className="bg-canvas border border-line rounded-xl p-4 space-y-2 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-gray-300">Valor atual</dt>
              <dd className="font-bold tabular-nums">{formatCurrency(transaction.value)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-gray-300">Valor cobrado</dt>
              <dd className="font-bold tabular-nums">{formatCurrency(purchase.value)}</dd>
            </div>
            <div className="flex justify-between gap-3 border-t border-line pt-2">
              <dt className="text-gray-300">Diferença no mês</dt>
              <dd className="font-bold tabular-nums">{diff > 0 ? '+' : diff < 0 ? '−' : ''}{formatCurrency(Math.abs(diff))}</dd>
            </div>
          </dl>

          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => void confirm()}
              disabled={isSaving}
              className="w-full min-h-[44px] flex items-center justify-center gap-2 bg-accent-solid hover:bg-accent-solid-hover disabled:opacity-60 disabled:cursor-wait text-white font-bold py-3 rounded-xl transition-all active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {isSaving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              {isSaving ? 'Atualizando…' : 'Atualizar valor'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[44px] text-gray-300 hover:text-white text-sm transition-colors rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </ModalShell>
  );
}
