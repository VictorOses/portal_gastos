import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '../lib/utils';
import { CATEGORIES } from '../lib/categories';
import { useModal } from '../hooks/useModal';
import { Category, CreditCard, Tag, TransactionDraft } from '../types';
import { TransactionForm } from './TransactionForm';

interface NewTransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Categoria já escolhida ao abrir (ex.: pelo botão de uma seção) */
  initialCategory: Category | null;
  /** Categorias que podem ser escolhidas (as seções visíveis), na ordem da tela */
  categories: Category[];
  monthKey: string;
  monthName: string;
  cards: CreditCard[];
  tags: Tag[];
  onCreateTag: (name: string) => Promise<Tag | null>;
  /** Resolve true quando salvou; o modal só fecha nesse caso */
  onAdd: (category: Category, draft: TransactionDraft) => Promise<boolean>;
}

/** Cadastro de lançamento de qualquer categoria, num formulário só */
export function NewTransactionModal({ isOpen, onClose, initialCategory, categories, monthKey, monthName, cards, tags, onCreateTag, onAdd }: NewTransactionModalProps) {
  // Lembra a última categoria usada enquanto a página estiver aberta
  const [category, setCategory] = useState<Category>('extra');
  const dialogRef = useModal<HTMLDivElement>(isOpen, onClose);

  useEffect(() => {
    if (!isOpen) return;
    if (initialCategory) setCategory(initialCategory);
    // A última usada pode ter sido escondida: vale a primeira disponível
    else if (!categories.includes(category) && categories.length > 0) setCategory(categories[0]);
  }, [isOpen, initialCategory]);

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
            aria-labelledby="new-transaction-title"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto bg-[#141414] border border-[#262626] rounded-t-3xl sm:rounded-3xl shadow-2xl"
          >
            <div className="sticky top-0 z-10 bg-[#141414] px-5 pt-5 pb-3 flex items-start justify-between gap-3 border-b border-[#262626]">
              <div>
                <h2 id="new-transaction-title" className="text-lg font-bold font-display">Novo lançamento</h2>
                <p className="text-xs text-gray-400 capitalize">{monthName}</p>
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

            <div className="p-5 space-y-5">
              <fieldset>
                <legend className="block text-[11px] text-gray-400 font-bold uppercase mb-2">Categoria</legend>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {categories.map(cat => (
                    <label
                      key={cat}
                      className={cn(
                        "flex items-center gap-2 min-h-[44px] px-3 rounded-xl border text-sm cursor-pointer transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-yellow-400/60",
                        category === cat
                          ? "border-white/60 bg-white/10 text-white font-bold"
                          : "border-[#262626] text-gray-300 hover:border-[#404040]"
                      )}
                    >
                      <input
                        type="radio"
                        name="new-transaction-category"
                        value={cat}
                        checked={category === cat}
                        onChange={() => setCategory(cat)}
                        className="sr-only"
                      />
                      <span className={cn("w-2.5 h-2.5 rounded-full shrink-0", CATEGORIES[cat].dotClass)} aria-hidden="true" />
                      {CATEGORIES[cat].label}
                    </label>
                  ))}
                </div>
              </fieldset>

              <TransactionForm
                category={category}
                monthKey={monthKey}
                cards={cards}
                tags={tags}
                onCreateTag={onCreateTag}
                onSubmit={async draft => {
                  const saved = await onAdd(category, draft);
                  if (saved) onClose();
                  return saved;
                }}
                onCancel={onClose}
              />
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
