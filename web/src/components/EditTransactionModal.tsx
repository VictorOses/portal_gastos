import { X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useModal } from '../hooks/useModal';
import { CATEGORIES } from '../lib/categories';
import { Category, CreditCard, Tag, Transaction, TransactionDraft } from '../types';
import { TransactionForm } from './TransactionForm';

interface EditTransactionModalProps {
  /** null = fechado */
  transaction: Transaction | null;
  category: Category;
  monthKey: string;
  cards: CreditCard[];
  tags: Tag[];
  onCreateTag: (name: string) => Promise<Tag | null>;
  onClose: () => void;
  /** Resolve true quando salvou; o modal só fecha nesse caso */
  onUpdate: (id: string, draft: TransactionDraft) => Promise<boolean>;
}

/** Editar um lançamento existente, no mesmo formulário usado para criar um novo */
export function EditTransactionModal({ transaction, category, monthKey, cards, tags, onCreateTag, onClose, onUpdate }: EditTransactionModalProps) {
  const isOpen = transaction !== null;
  const dialogRef = useModal<HTMLDivElement>(isOpen, onClose);

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center sm:p-4 bg-black/80 backdrop-blur-sm"
          onClick={e => e.target === e.currentTarget && onClose()}
        >
          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-transaction-title"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto bg-[#141414] border border-[#262626] rounded-t-3xl sm:rounded-3xl shadow-2xl"
          >
            <div className="sticky top-0 z-10 bg-[#141414] px-5 pt-5 pb-3 flex items-start justify-between gap-3 border-b border-[#262626]">
              <div>
                <h2 id="edit-transaction-title" className="text-lg font-bold font-display">Editar lançamento</h2>
                <p className="text-xs text-gray-400">{CATEGORIES[category].label}</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar"
                className="p-2.5 -mr-2 rounded-xl text-gray-400 hover:text-white hover:bg-white/10 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5">
              {transaction && (
                <TransactionForm
                  category={category}
                  monthKey={monthKey}
                  cards={cards}
                  tags={tags}
                  onCreateTag={onCreateTag}
                  transaction={transaction}
                  onSubmit={async draft => {
                    const saved = await onUpdate(transaction.id, draft);
                    if (saved) onClose();
                    return saved;
                  }}
                  onCancel={onClose}
                />
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
