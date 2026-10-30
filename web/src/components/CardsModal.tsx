import React, { useState } from 'react';
import { Plus, Trash2, X, Loader2, CreditCard as CardIcon } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { parseAmount } from '../lib/utils';
import { useModal } from '../hooks/useModal';
import { CreditCard } from '../types';
import { CardUsage } from './CardUsage';

interface CardsModalProps {
  isOpen: boolean;
  onClose: () => void;
  cards: CreditCard[];
  usage: Record<string, number>;
  /** Resolve true quando salvou; o formulário só é limpo nesse caso */
  onAddCard: (card: Omit<CreditCard, 'id'>) => Promise<boolean>;
  onRemoveCard: (id: string) => void;
}

const inputClass = "w-full bg-[#141414] border border-[#262626] rounded-xl px-4 py-2.5 text-sm placeholder:text-gray-500 focus:outline-none focus:border-purple-500/60";
const labelClass = "block text-[11px] text-gray-400 font-bold uppercase mb-1";

export function CardsModal({ isOpen, onClose, cards, usage, onAddCard, onRemoveCard }: CardsModalProps) {
  const [newCard, setNewCard] = useState({ name: '', limit: '', closingDay: '' });
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const dialogRef = useModal<HTMLDivElement>(isOpen, onClose);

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
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          onClick={e => e.target === e.currentTarget && onClose()}
        >
          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="cards-modal-title"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="w-full max-w-lg max-h-[90vh] flex flex-col bg-[#141414] border border-[#262626] rounded-3xl overflow-hidden shadow-2xl"
          >
            <div className="bg-purple-600 px-6 py-5 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <CardIcon className="w-6 h-6" aria-hidden="true" />
                <h2 id="cards-modal-title" className="text-xl font-bold font-display">Gerenciar Cartões</h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar"
                className="p-2 hover:bg-white/15 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6 overflow-y-auto">
              {/* Add New Card Form */}
              <form onSubmit={handleSubmit} noValidate className="bg-[#0a0a0a] border border-[#262626] rounded-2xl p-4 space-y-4">
                <h3 className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">Novo Cartão</h3>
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
                    <input
                      id="card-limit"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      placeholder="0,00"
                      className={inputClass}
                      value={newCard.limit}
                      onChange={e => updateField('limit', e.target.value)}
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
                {error && <p role="alert" className="text-xs text-rose-400">{error}</p>}
                <button
                  type="submit"
                  disabled={isSaving}
                  className="w-full flex items-center justify-center gap-2 bg-purple-600 hover:bg-purple-700 disabled:opacity-60 disabled:cursor-wait text-white font-bold py-2.5 rounded-xl transition-colors"
                >
                  {isSaving
                    ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    : <Plus className="w-4 h-4" aria-hidden="true" />}
                  Adicionar Cartão
                </button>
              </form>

              {/* Cards List */}
              <div className="space-y-3">
                <h3 className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">
                  Seus Cartões {cards.length > 0 && <span className="text-gray-500">({cards.length})</span>}
                </h3>
                <div className="space-y-2">
                  {cards.map(card => (
                    <div key={card.id} className="flex items-start justify-between gap-3 p-4 bg-[#1a1a1a] border border-[#262626] rounded-2xl group">
                      <div className="flex items-start gap-4 min-w-0 flex-1">
                        <div className="w-10 h-10 bg-purple-500/10 rounded-xl flex items-center justify-center shrink-0">
                          <CardIcon className="w-5 h-5 text-purple-400" aria-hidden="true" />
                        </div>
                        <div className="min-w-0 flex-1 space-y-2">
                          <div>
                            <h4 className="font-bold text-sm truncate">{card.name}</h4>
                            <p className="text-xs text-gray-400">Fecha dia {card.closingDay}</p>
                          </div>
                          <CardUsage card={card} used={usage[card.id] ?? 0} />
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveCard(card.id)}
                        aria-label={`Excluir cartão ${card.name}`}
                        title="Excluir"
                        className="p-2 rounded-lg text-gray-500 hover:text-red-500 hover:bg-red-500/10 md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500/50 transition-all shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                  {cards.length === 0 && (
                    <p className="text-center text-gray-500 text-xs py-8">Nenhum cartão cadastrado</p>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
