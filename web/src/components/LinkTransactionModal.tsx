import { useEffect, useMemo, useState } from 'react';
import { Link2 } from 'lucide-react';
import { cn, formatCurrency } from '../lib/utils';
import { useModal } from '../hooks/useModal';
import { DetectedPurchase, Transaction } from '../types';
import { ModalShell } from './ModalShell';

interface LinkTransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  purchase: DetectedPurchase | null;
  /** Lançamentos do mês da compra */
  transactions: Transaction[];
  onChoose: (transaction: Transaction) => void;
}

const cents = (value: number) => Math.round(value * 100);

/** Escolha, entre os lançamentos do mês, o que esta loja representa (vira um vínculo para as próximas vezes). */
export function LinkTransactionModal({ isOpen, onClose, purchase, transactions, onChoose }: LinkTransactionModalProps) {
  const dialogRef = useModal<HTMLDivElement>(isOpen, onClose);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (isOpen) setSearch('');
  }, [isOpen]);

  const list = useMemo(() => {
    if (!purchase) return [];
    const term = search.trim().toLowerCase();
    return transactions
      .filter(t => t.category !== 'income' && !t.items?.length)
      .filter(t => !term || t.description.toLowerCase().includes(term))
      .sort((a, b) => Math.abs(a.value - purchase.value) - Math.abs(b.value - purchase.value));
  }, [transactions, purchase, search]);

  return (
    <ModalShell
      isOpen={isOpen && !!purchase}
      dialogRef={dialogRef}
      onClose={onClose}
      titleId="link-transaction-title"
      title="Vincular a um lançamento"
      description={purchase ? `${purchase.store} · ${formatCurrency(purchase.value)}` : undefined}
      descriptionId="link-transaction-desc"
      icon={Link2}
    >
      <div className="p-6 space-y-3">
        <label htmlFor="link-transaction-search" className="block text-xs font-semibold text-gray-300">
          Buscar lançamento do mês
        </label>
        <input
          id="link-transaction-search"
          type="search"
          autoFocus
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Ex.: conta de luz"
          className="w-full min-h-[44px] bg-canvas border border-line rounded-xl px-4 py-3 placeholder:text-gray-400 focus:outline-none focus:border-accent transition-colors"
        />

        {list.length === 0 ? (
          <p className="text-sm text-gray-300 py-4 text-center">Nenhum lançamento encontrado neste mês.</p>
        ) : (
          <ul className="space-y-2 max-h-[50vh] overflow-y-auto">
            {list.map(t => {
              const same = !!purchase && cents(t.value) === cents(purchase.value);
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => onChoose(t)}
                    className="w-full min-h-[44px] flex items-center justify-between gap-3 text-left bg-canvas border border-line hover:border-accent rounded-xl px-3.5 py-2.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
                  >
                    <span className="min-w-0">
                      <span className="block font-bold truncate">{t.description}</span>
                      {same && <span className="text-xs font-bold text-emerald-300">mesmo valor</span>}
                    </span>
                    <span className={cn('font-bold font-display tabular-nums whitespace-nowrap', same && 'text-emerald-300')}>
                      {formatCurrency(t.value)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[44px] text-gray-300 hover:text-white text-sm transition-colors rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Cancelar
        </button>
      </div>
    </ModalShell>
  );
}
