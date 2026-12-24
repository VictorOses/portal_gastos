import { useEffect, useMemo, useState } from 'react';
import { Layers, Link2 } from 'lucide-react';
import { cn, formatCurrency } from '../lib/utils';
import { useModal } from '../hooks/useModal';
import { CATEGORIES } from '../lib/categories';
import { groupsFor, isGroup } from '../lib/detectedMatch';
import { Category, DetectedPurchase, Transaction } from '../types';
import { ModalShell } from './ModalShell';

interface LinkTransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  purchase: DetectedPurchase | null;
  /** Lançamentos do mês da compra */
  transactions: Transaction[];
  /** Categorias escondidas nesse mês */
  hidden: Category[];
  /** Lançamento que já é esta compra */
  onChoose: (transaction: Transaction) => void;
  /** Grupo em que a compra entra como mais um item */
  onChooseGroup: (group: Transaction) => void;
}

const cents = (value: number) => Math.round(value * 100);
const optionClass = 'w-full min-h-[44px] flex items-center justify-between gap-3 text-left bg-canvas border border-line hover:border-accent rounded-xl px-3.5 py-2.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70';

/** Escolha, entre os lançamentos do mês, o grupo em que a compra entra ou o lançamento que ela já é. */
export function LinkTransactionModal({ isOpen, onClose, purchase, transactions, hidden, onChoose, onChooseGroup }: LinkTransactionModalProps) {
  const dialogRef = useModal<HTMLDivElement>(isOpen, onClose);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (isOpen) setSearch('');
  }, [isOpen]);

  const { groups, list } = useMemo(() => {
    if (!purchase) return { groups: [], list: [] };
    const term = search.trim().toLowerCase();
    const found = transactions.filter(t => !term || t.description.toLowerCase().includes(term));
    return {
      groups: groupsFor(found, hidden).sort((a, b) => a.description.localeCompare(b.description, 'pt-BR')),
      list: found
        .filter(t => t.category !== 'income' && !isGroup(t))
        .sort((a, b) => Math.abs(a.value - purchase.value) - Math.abs(b.value - purchase.value)),
    };
  }, [transactions, hidden, purchase, search]);

  return (
    <ModalShell
      isOpen={isOpen && !!purchase}
      dialogRef={dialogRef}
      onClose={onClose}
      titleId="link-transaction-title"
      title="Vincular compra"
      description={purchase ? `${purchase.store} · ${formatCurrency(purchase.value)}` : undefined}
      descriptionId="link-transaction-desc"
      icon={Link2}
    >
      <div className="p-4 sm:p-6 space-y-4">
        <div className="space-y-2">
          <label htmlFor="link-transaction-search" className="block text-xs font-semibold text-soft">
            Buscar lançamento do mês
          </label>
          <input
            id="link-transaction-search"
            type="search"
            autoFocus
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Ex.: conta de luz"
            className="w-full min-h-[44px] bg-canvas border border-edge rounded-xl px-4 py-3 placeholder:text-muted focus:outline-none focus:border-accent transition-colors"
          />
        </div>

        {groups.length === 0 && list.length === 0 && (
          <p className="text-sm text-soft py-4 text-center">Nenhum lançamento encontrado neste mês.</p>
        )}

        {groups.length > 0 && (
          <section aria-labelledby="link-groups-title" className="space-y-2">
            <h3 id="link-groups-title" className="text-sm font-bold">
              Somar em um grupo
              <span className="block text-xs font-normal text-muted">A compra entra como mais um item</span>
            </h3>
            <ul className="space-y-2">
              {groups.map(t => (
                <li key={t.id}>
                  <button type="button" onClick={() => onChooseGroup(t)} className={optionClass}>
                    <span className={cn('w-8 h-8 rounded-lg grid place-items-center shrink-0', CATEGORIES[t.category].tileClass)} aria-hidden="true">
                      <Layers className="w-4 h-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold truncate">{t.description}</span>
                      <span className="block text-xs text-muted">
                        {[`${t.items?.length} ${t.items?.length === 1 ? 'item' : 'itens'}`, CATEGORIES[t.category].label, t.recurring && 'repete'].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <span className="font-bold font-display tabular-nums whitespace-nowrap">{formatCurrency(t.value)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {list.length > 0 && (
          <section aria-labelledby="link-list-title" className="space-y-2">
            <h3 id="link-list-title" className="text-sm font-bold">
              Já está lançada como
              <span className="block text-xs font-normal text-muted">Confere com um lançamento que já existe, sem somar</span>
            </h3>
            <ul className="space-y-2">
              {list.map(t => {
                const same = !!purchase && cents(t.value) === cents(purchase.value);
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => onChoose(t)}
                      className={optionClass}
                    >
                      <span className="min-w-0">
                        <span className="block font-bold truncate">{t.description}</span>
                        {same && <span className="text-xs font-bold text-ok">mesmo valor</span>}
                      </span>
                      <span className={cn('font-bold font-display tabular-nums whitespace-nowrap', same && 'text-ok')}>
                        {formatCurrency(t.value)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[44px] text-soft hover:text-ink text-sm transition-colors rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Cancelar
        </button>
      </div>
    </ModalShell>
  );
}
