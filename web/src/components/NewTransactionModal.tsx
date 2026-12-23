import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { useDiscardGuard } from '../hooks/useDiscardGuard';
import { useModal } from '../hooks/useModal';
import { Category, CreditCard, Tag, TransactionDraft } from '../types';
import { CategoryPicker } from './CategoryPicker';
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
  const { leave, setDirty, reset, overlay } = useDiscardGuard();
  const close = () => leave(onClose);
  const dialogRef = useModal<HTMLDivElement>(isOpen, close);

  useEffect(() => {
    if (!isOpen) return reset();
    if (initialCategory) setCategory(initialCategory);
    // A última usada pode ter sido escondida: vale a primeira disponível
    else if (!categories.includes(category) && categories.length > 0) setCategory(categories[0]);
  }, [isOpen, initialCategory]);

  return (
    <ModalShell
      isOpen={isOpen}
      dialogRef={dialogRef}
      onClose={close}
      overlay={overlay}
      titleId="new-transaction-title"
      title={title}
      description={monthName}
      icon={Plus}
    >
      <div className="p-6 space-y-5">
        <CategoryPicker categories={categories} value={category} onChange={setCategory} />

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
          onDirtyChange={setDirty}
          onCancel={close}
        />
      </div>
    </ModalShell>
  );
}
