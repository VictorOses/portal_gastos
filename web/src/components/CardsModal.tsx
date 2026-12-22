import React, { useState } from 'react';
import { Plus, Trash2, Loader2, CreditCard as CardIcon } from 'lucide-react';
import { parseAmount } from '../lib/utils';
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
  onRemoveCard: (id: string) => void;
}

const inputClass = "w-full min-h-[44px] bg-surface border border-edge rounded-xl px-4 py-2.5 text-sm placeholder:text-muted focus:outline-none focus:border-accent transition-colors";
const labelClass = "block text-xs font-semibold text-soft mb-1.5";
const sectionTitleClass = "text-xs font-bold text-muted uppercase tracking-wider";

export function CardsModal({ isOpen, onClose, cards, usage, onAddCard, onRemoveCard }: CardsModalProps) {
  const [newCard, setNewCard] = useState({ name: '', limit: '', closingDay: '' });
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const dialogRef = useModal<HTMLDivElement>(isOpen, onClose);

  const newName = newCard.name.trim();
  const newBank = cardBrand(newName).bank;

  const updateField = (field: keyof typeof newCard, value: string) => {
    setNewCard({ ...newCard, [field]: value });
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    const limit = newCard.limit ? parseAmount(newCard.limit) : 0;
    const closingDay = newCard.closingDay ? parseInt(newCard.closingDay) : 1;

    if (!newCard.name.trim()) return setError('Informe o nome do cartão.');
    if (isNaN(limit) || limit < 0) return setError('Informe um limite válido.');
    if (isNaN(closingDay) || closingDay < 1 || closingDay > 31) return setError('O dia de fechamento deve estar entre 1 e 31.');

    setIsSaving(true);
    const saved = await onAddCard({ name: newCard.name.trim(), limit, closingDay });
    setIsSaving(false);
    if (saved) setNewCard({ name: '', limit: '', closingDay: '' });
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
        {/* Add New Card Form */}
        <form onSubmit={handleSubmit} noValidate className="bg-canvas border border-line rounded-2xl p-4 space-y-4">
          <h3 className={sectionTitleClass}>Novo cartão</h3>
          {/* Prévia: o visual vem do banco reconhecido no nome */}
          <div className="flex items-center gap-4">
            <CardThumb name={newName} size="lg" />
            <p className="min-w-0 text-xs text-muted" aria-live="polite">
              {!newName
                ? 'Digite o banco no nome: o cartão ganha o visual dele.'
                : newBank
                  ? <><span className="block text-sm font-bold text-ink">{newBank}</span>Banco reconhecido pelo nome.</>
                  : <><span className="block text-sm font-bold text-ink break-words">{newName}</span>Não reconheci o banco: o cartão fica com as iniciais.</>}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label htmlFor="card-name" className={labelClass}>Nome</label>
              <input
                id="card-name"
                autoFocus
                placeholder="Ex.: Nubank"
                className={inputClass}
                value={newCard.name}
                onChange={e => updateField('name', e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="card-limit" className={labelClass}>Limite (R$)</label>
              <CurrencyInput
                id="card-limit"
                placeholder="R$ 0,00"
                className={inputClass}
                value={newCard.limit}
                onChange={v => updateField('limit', v)}
              />
            </div>
            <div>
              <label htmlFor="card-closing" className={labelClass}>Dia de fechamento</label>
              <input
                id="card-closing"
                type="number"
                inputMode="numeric"
                min="1"
                max="31"
                placeholder="1 a 31"
                className={inputClass}
                value={newCard.closingDay}
                onChange={e => updateField('closingDay', e.target.value)}
              />
            </div>
          </div>
          {error && <p role="alert" className="text-xs text-bad">{error}</p>}
          <button
            type="submit"
            disabled={isSaving}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 bg-accent-solid hover:bg-accent-solid-hover disabled:opacity-60 disabled:cursor-wait text-on-accent font-bold py-2.5 rounded-xl transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {isSaving
              ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              : <Plus className="w-4 h-4" aria-hidden="true" />}
            Adicionar cartão
          </button>
        </form>

        {/* Cards List */}
        <div className="space-y-3">
          <h3 className={sectionTitleClass}>
            Seus cartões {cards.length > 0 && <span className="text-soft font-semibold">({cards.length})</span>}
          </h3>
          <ul className="space-y-2">
            {cards.map(card => (
              <li key={card.id} className="flex items-start justify-between gap-3 p-4 bg-raised border border-line rounded-2xl">
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <CardThumb name={card.name} className="mt-0.5" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div>
                      <h4 className="font-bold text-sm truncate">{card.name}</h4>
                      <p className="text-xs text-muted">Fecha dia {card.closingDay}</p>
                    </div>
                    <CardUsage card={card} used={usage[card.id] ?? 0} />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveCard(card.id)}
                  aria-label={`Excluir cartão ${card.name}`}
                  title="Excluir"
                  className="w-11 h-11 flex items-center justify-center rounded-xl text-muted hover:text-bad hover:bg-bad/10 transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-bad/60"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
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
