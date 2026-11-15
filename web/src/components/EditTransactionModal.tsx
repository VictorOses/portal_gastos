import { Pencil } from 'lucide-react';
import { useModal } from '../hooks/useModal';
import { CATEGORIES } from '../lib/categories';
import { Category, CreditCard, Tag, Transaction, TransactionDraft } from '../types';
import { TransactionForm } from './TransactionForm';
import { ModalShell } from './ModalShell';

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
    <ModalShell
      isOpen={isOpen}
      dialogRef={dialogRef}
      onClose={onClose}
      titleId="edit-transaction-title"
      title="Editar lançamento"
      description={CATEGORIES[category].label}
      icon={Pencil}
    >
      <div className="p-6">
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
    </ModalShell>
  );
}
