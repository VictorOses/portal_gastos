import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { cn } from '../lib/utils';
import { CATEGORIES } from '../lib/categories';
import { useModal } from '../hooks/useModal';
import { Category, CreditCard, Tag, TransactionDraft } from '../types';
import { TransactionForm } from './TransactionForm';
import { ModalShell } from './ModalShell';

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
  /** Valores sugeridos ao abrir (ex.: compra detectada pelo atalho do iPhone) */
  initial?: Partial<TransactionDraft>;
  /** Título e ícone padrão: "Novo lançamento" */
  title?: string;
}

/** Cadastro de lançamento de qualquer categoria, num formulário só */
export function NewTransactionModal({ isOpen, onClose, initialCategory, categories, monthKey, monthName, cards, tags, onCreateTag, onAdd, initial, title = 'Novo lançamento' }: NewTransactionModalProps) {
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
    <ModalShell
      isOpen={isOpen}
      dialogRef={dialogRef}
      onClose={onClose}
      titleId="new-transaction-title"
      title={title}
      description={monthName}
      icon={Plus}
    >
      <div className="p-6 space-y-5">
        <fieldset>
          <legend className="block text-xs font-semibold text-gray-300 mb-2">Categoria</legend>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {categories.map(cat => {
              const { label, icon: Icon, tileClass } = CATEGORIES[cat];
              const selected = category === cat;
              return (
                <label
                  key={cat}
                  className={cn(
                    "flex items-center gap-2.5 min-h-[44px] px-2.5 py-2 rounded-xl border text-sm cursor-pointer transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/70",
                    selected
                      ? "border-accent bg-accent/10 text-white font-bold"
                      : "border-line bg-canvas text-gray-300 hover:border-zinc-600 hover:text-white"
                  )}
                >
                  <input
                    type="radio"
                    name="new-transaction-category"
                    value={cat}
                    checked={selected}
                    onChange={() => setCategory(cat)}
                    className="sr-only"
                  />
                  <span className={cn("w-7 h-7 rounded-lg flex items-center justify-center shrink-0", tileClass)} aria-hidden="true">
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                  <span className="min-w-0 truncate">{label}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <TransactionForm
          category={category}
          monthKey={monthKey}
          cards={cards}
          tags={tags}
          initial={initial}
          onCreateTag={onCreateTag}
          onSubmit={async draft => {
            const saved = await onAdd(category, draft);
            if (saved) onClose();
            return saved;
          }}
          onCancel={onClose}
        />
      </div>
    </ModalShell>
  );
}
