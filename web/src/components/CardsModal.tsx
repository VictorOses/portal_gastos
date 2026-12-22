import React, { useEffect, useId, useState } from 'react';
import { Plus, Pencil, Trash2, Loader2, CreditCard as CardIcon } from 'lucide-react';
import { cn, parseAmount } from '../lib/utils';
import { useModal } from '../hooks/useModal';
import { CreditCard } from '../types';
import { CardUsage } from './CardUsage';
import { ModalShell } from './ModalShell';
import { CurrencyInput } from './CurrencyInput';
import { CardThumb } from './CardThumb';
import { cardBrand } from '../lib/cardBrand';

interface CardsModalProps {
  isOpen: boolean;
  onClose: () => void;
  cards: CreditCard[];
  usage: Record<string, number>;
  /** Resolve true quando salvou; o formulário só é limpo nesse caso */
  onAddCard: (card: Omit<CreditCard, 'id'>) => Promise<boolean>;
  /** Resolve true quando salvou; a edição só fecha nesse caso */
  onUpdateCard: (id: string, card: Omit<CreditCard, 'id'>) => Promise<boolean>;
  onRemoveCard: (id: string) => void;
}

const inputClass = "w-full min-h-[44px] bg-surface border border-edge rounded-xl px-4 py-2.5 text-sm placeholder:text-muted focus:outline-none focus:border-accent transition-colors";
const labelClass = "block text-xs font-semibold text-soft mb-1.5";
const sectionTitleClass = "text-xs font-bold text-muted uppercase tracking-wider";

interface CardDraft {
  name: string;
  limit: string;
  closingDay: string;
}

const EMPTY_DRAFT: CardDraft = { name: '', limit: '', closingDay: '' };

const toDraft = (card: CreditCard): CardDraft => ({
  name: card.name,
  limit: card.limit > 0 ? card.limit.toFixed(2) : '',
  closingDay: String(card.closingDay),
});

interface CardFormProps {
  title: string;
  draft: CardDraft;
  onChange: (draft: CardDraft) => void;
  /** Resolve true quando salvou */
  onSubmit: (card: Omit<CreditCard, 'id'>) => Promise<boolean>;
  /** Só na edição: mostra "Cancelar" e exige o dia de fechamento */
  onCancel?: () => void;
  className?: string;
}

/** Campos do cartão, iguais no cadastro e na edição */
function CardForm({ title, draft, onChange, onSubmit, onCancel, className }: CardFormProps) {
  const fieldId = useId();
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const isEditing = !!onCancel;

  const name = draft.name.trim();
  const bank = cardBrand(name).bank;

  const updateField = (field: keyof CardDraft, value: string) => {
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

    setIsSaving(true);
    await onSubmit({ name, limit, closingDay });
    setIsSaving(false);
  };

  return (
    <form onSubmit={handleSubmit} noValidate aria-label={title} className={cn("bg-canvas border rounded-2xl p-4 space-y-4", className)}>
      <h3 className={sectionTitleClass}>{title}</h3>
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
            autoFocus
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
      {error && <p role="alert" className="text-xs text-bad">{error}</p>}
      <div className="flex gap-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            className="flex-1 min-h-[44px] rounded-xl border border-edge text-sm font-bold text-soft hover:text-ink hover:bg-raised disabled:opacity-60 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            Cancelar
          </button>
        )}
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

const editButtonId = (cardId: string) => `editar-cartao-${cardId}`;

export function CardsModal({ isOpen, onClose, cards, usage, onAddCard, onUpdateCard, onRemoveCard }: CardsModalProps) {
  const [newCard, setNewCard] = useState(EMPTY_DRAFT);
  // Um cartão em edição por vez
  const [editing, setEditing] = useState<{ id: string; draft: CardDraft } | null>(null);
  const dialogRef = useModal<HTMLDivElement>(isOpen, onClose);

  // Fechar a janela descarta a edição não salva
  useEffect(() => {
    if (!isOpen) setEditing(null);
  }, [isOpen]);

  /** Fecha a edição e devolve o foco ao lápis do cartão */
  const closeEditing = (id: string) => {
    setEditing(current => (current?.id === id ? null : current));
    window.setTimeout(() => document.getElementById(editButtonId(id))?.focus());
  };

  return (
    <ModalShell
      isOpen={isOpen}
      dialogRef={dialogRef}
      onClose={onClose}
      titleId="cards-modal-title"
      title="Gerenciar cartões"
      description="Cadastre seus cartões e veja quanto já foi usado no mês."
      icon={CardIcon}
      iconClassName="bg-cat-credit/15 text-cat-credit"
    >
      <div className="p-6 space-y-6">
        <CardForm
          title="Novo cartão"
          draft={newCard}
          onChange={setNewCard}
          onSubmit={async card => {
            const saved = await onAddCard(card);
            if (saved) setNewCard(EMPTY_DRAFT);
            return saved;
          }}
          className="border-line"
        />

        {/* Cards List */}
        <div className="space-y-3">
          <h3 className={sectionTitleClass}>
            Seus cartões {cards.length > 0 && <span className="text-soft font-semibold">({cards.length})</span>}
          </h3>
          <ul className="space-y-2">
            {cards.map(card => editing?.id === card.id ? (
              <li key={card.id}>
                <CardForm
                  title="Editar cartão"
                  draft={editing.draft}
                  onChange={draft => setEditing({ id: card.id, draft })}
                  onSubmit={async changes => {
                    const saved = await onUpdateCard(card.id, changes);
                    if (saved) closeEditing(card.id);
                    return saved;
                  }}
                  onCancel={() => closeEditing(card.id)}
                  className="border-accent/40"
                />
              </li>
            ) : (
              <li key={card.id} className="p-4 bg-raised border border-line rounded-2xl space-y-2">
                <div className="flex items-center gap-3">
                  <CardThumb name={card.name} />
                  <div className="min-w-0 flex-1">
                    <h4 className="font-bold text-sm truncate">{card.name}</h4>
                    <p className="text-xs text-muted">Fecha dia {card.closingDay}</p>
                  </div>
                  <div className="flex shrink-0 -mr-2">
                    <button
                      type="button"
                      id={editButtonId(card.id)}
                      onClick={() => setEditing({ id: card.id, draft: toDraft(card) })}
                      aria-label={`Editar cartão ${card.name}`}
                      title="Editar"
                      className="w-11 h-11 flex items-center justify-center rounded-xl text-muted hover:text-ink hover:bg-ink/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <Pencil className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveCard(card.id)}
                      aria-label={`Excluir cartão ${card.name}`}
                      title="Excluir"
                      className="w-11 h-11 flex items-center justify-center rounded-xl text-muted hover:text-bad hover:bg-bad/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-bad/60"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <CardUsage card={card} used={usage[card.id] ?? 0} />
              </li>
            ))}
            {cards.length === 0 && (
              <li className="text-center text-muted text-sm py-8">Nenhum cartão cadastrado</li>
            )}
          </ul>
        </div>
      </div>
    </ModalShell>
  );
}
