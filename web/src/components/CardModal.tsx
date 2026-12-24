import React, { useEffect, useId, useState } from 'react';
import { Plus, Trash2, Loader2, CreditCard as CardIcon } from 'lucide-react';
import { parseAmount } from '../lib/utils';
import { useModal } from '../hooks/useModal';
import { CreditCard } from '../types';
import { ModalShell } from './ModalShell';
import { CurrencyInput } from './CurrencyInput';
import { CardThumb } from './CardThumb';
import { cardBrand } from '../lib/cardBrand';
import { identifierError, withIdentifier } from '../lib/cardIdentity';
import { CardIdentifiers } from './CardIdentifiers';

const inputClass = "w-full min-h-[44px] bg-canvas border border-edge rounded-xl px-4 py-2.5 text-sm placeholder:text-muted focus:outline-none focus:border-accent transition-colors";
const labelClass = "block text-xs font-semibold text-soft mb-1.5";

interface CardDraft {
  name: string;
  limit: string;
  closingDay: string;
  identifiers: string[];
  /** Final digitado e ainda não adicionado */
  newIdentifier: string;
}

const EMPTY_DRAFT: CardDraft = { name: '', limit: '', closingDay: '', identifiers: [], newIdentifier: '' };

const toDraft = (card: CreditCard): CardDraft => ({
  name: card.name,
  limit: card.limit > 0 ? card.limit.toFixed(2) : '',
  closingDay: String(card.closingDay),
  identifiers: card.identifiers ?? [],
  newIdentifier: '',
});

interface CardFormProps {
  title: string;
  draft: CardDraft;
  onChange: (draft: CardDraft) => void;
  /** Resolve true quando salvou */
  onSubmit: (card: Omit<CreditCard, 'id'>) => Promise<boolean>;
  onCancel: () => void;
  /** Na edição o dia de fechamento é obrigatório */
  isEditing: boolean;
}

/** Campos do cartão, iguais no cadastro e na edição */
function CardForm({ title, draft, onChange, onSubmit, onCancel, isEditing }: CardFormProps) {
  const fieldId = useId();
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const name = draft.name.trim();
  const bank = cardBrand(name).bank;

  const updateField = (field: 'name' | 'limit' | 'closingDay', value: string) => {
    onChange({ ...draft, [field]: value });
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    const limit = draft.limit ? parseAmount(draft.limit) : 0;
    // No cadastro, sem dia vale 1; na edição, apagar o dia não pode trocá-lo sem avisar
    const closingDay = draft.closingDay || isEditing ? Number(draft.closingDay || NaN) : 1;

    if (!name) return setError('Informe o nome do cartão.');
    if (isNaN(limit) || limit < 0) return setError('Informe um limite válido.');
    if (!Number.isInteger(closingDay) || closingDay < 1 || closingDay > 31) return setError('O dia de fechamento deve estar entre 1 e 31.');

    const pending = draft.newIdentifier.trim();
    const identifierProblem = pending && identifierError(pending);
    if (identifierProblem) return setError(identifierProblem);

    setIsSaving(true);
    await onSubmit({ name, limit, closingDay, identifiers: pending ? withIdentifier(draft.identifiers, pending) : draft.identifiers });
    setIsSaving(false);
  };

  return (
    <form onSubmit={handleSubmit} noValidate aria-label={title} className="space-y-4">
      {/* Prévia: o visual vem do banco reconhecido no nome */}
      <div className="flex items-center gap-4">
        <CardThumb name={name} size="lg" />
        <p className="min-w-0 text-xs text-muted" aria-live="polite">
          {!name
            ? 'Digite o banco no nome: o cartão ganha o visual dele.'
            : bank
              ? <><span className="block text-sm font-bold text-ink">{bank}</span>Banco reconhecido pelo nome.</>
              : <><span className="block text-sm font-bold text-ink break-words">{name}</span>Não reconheci o banco: o cartão fica com as iniciais.</>}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <label htmlFor={`${fieldId}-name`} className={labelClass}>Nome</label>
          <input
            id={`${fieldId}-name`}
            autoFocus={!isEditing}
            maxLength={60}
            placeholder="Ex.: Nubank"
            className={inputClass}
            value={draft.name}
            onChange={e => updateField('name', e.target.value)}
          />
        </div>
        <div>
          <label htmlFor={`${fieldId}-limit`} className={labelClass}>Limite (R$)</label>
          <CurrencyInput
            id={`${fieldId}-limit`}
            placeholder="R$ 0,00"
            className={inputClass}
            value={draft.limit}
            onChange={v => updateField('limit', v)}
          />
        </div>
        <div>
          <label htmlFor={`${fieldId}-closing`} className={labelClass}>Dia de fechamento</label>
          <input
            id={`${fieldId}-closing`}
            type="number"
            inputMode="numeric"
            min="1"
            max="31"
            placeholder="1 a 31"
            className={inputClass}
            value={draft.closingDay}
            onChange={e => updateField('closingDay', e.target.value)}
          />
        </div>
      </div>
      <CardIdentifiers
        identifiers={draft.identifiers}
        pending={draft.newIdentifier}
        onChange={(identifiers, newIdentifier) => {
          onChange({ ...draft, identifiers, newIdentifier });
          setError('');
        }}
        inputClass={inputClass}
        labelClass={labelClass}
      />
      {error && <p role="alert" className="text-xs text-bad">{error}</p>}
      <div className="flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            className="flex-1 min-h-[44px] rounded-xl border border-edge text-sm font-bold text-soft hover:text-ink hover:bg-raised disabled:opacity-60 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            Cancelar
          </button>
        <button
          type="submit"
          disabled={isSaving}
          className="flex-1 min-h-[44px] flex items-center justify-center gap-2 bg-accent-solid hover:bg-accent-solid-hover disabled:opacity-60 disabled:cursor-wait text-on-accent font-bold py-2.5 rounded-xl transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {isSaving
            ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            : !isEditing && <Plus className="w-4 h-4" aria-hidden="true" />}
          {isEditing ? 'Salvar' : 'Adicionar cartão'}
        </button>
      </div>
    </form>
  );
}

interface CardModalProps {
  /** null = fechado; sem `card` = cadastro */
  target: { card?: CreditCard } | null;
  onClose: () => void;
  /** Resolve true quando salvou; a janela só fecha nesse caso */
  onSave: (card: Omit<CreditCard, 'id'>, id?: string) => Promise<boolean>;
  onRemove: (id: string) => void;
}

/** Cadastro ou edição de um cartão */
export function CardModal({ target, onClose, onSave, onRemove }: CardModalProps) {
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const dialogRef = useModal<HTMLDivElement>(target !== null, onClose);
  useEffect(() => {
    if (target) setDraft(target.card ? toDraft(target.card) : EMPTY_DRAFT);
  }, [target]);
  const card = target?.card;

  return (
    <ModalShell
      isOpen={target !== null}
      dialogRef={dialogRef}
      onClose={onClose}
      titleId="card-modal-title"
      title={card ? 'Editar cartão' : 'Novo cartão'}
      icon={CardIcon}
      iconClassName="bg-cat-credit/15 text-cat-credit"
    >
      <div className="p-6 space-y-4">
        <CardForm
          title={card ? 'Editar cartão' : 'Novo cartão'}
          isEditing={!!card}
          draft={draft}
          onChange={setDraft}
          onSubmit={async changes => {
            const saved = await onSave(changes, card?.id);
            if (saved) onClose();
            return saved;
          }}
          onCancel={onClose}
        />
        {card && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onRemove(card.id);
            }}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl text-sm font-semibold text-bad hover:bg-bad/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-bad/60"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
            Excluir cartão
          </button>
        )}
      </div>
    </ModalShell>
  );
}
