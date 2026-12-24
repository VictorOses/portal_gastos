import { useId, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { IDENTIFIER_MAX, identifierError, IDENTIFIERS_PER_CARD, withIdentifier } from '../lib/cardIdentity';

interface CardIdentifiersProps {
  identifiers: string[];
  /** Texto ainda não adicionado: fica no formulário, para o "Salvar" não o perder */
  pending: string;
  onChange: (identifiers: string[], pending: string) => void;
  inputClass: string;
  labelClass: string;
}

/** Finais ou nomes que o banco usa nos avisos de compra: é por eles que o app reconhece o cartão */
export function CardIdentifiers({ identifiers, pending, onChange, inputClass, labelClass }: CardIdentifiersProps) {
  const fieldId = useId();
  const [error, setError] = useState('');
  const isFull = identifiers.length >= IDENTIFIERS_PER_CARD;

  const add = () => {
    const problem = identifierError(pending);
    setError(problem ?? '');
    if (!problem) onChange(withIdentifier(identifiers, pending), '');
  };

  return (
    <div>
      <label htmlFor={fieldId} className={labelClass}>Final do cartão nos avisos (opcional)</label>
      {identifiers.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-2">
          {identifiers.map(identifier => (
            <li key={identifier} className="max-w-full inline-flex items-center rounded-xl border border-edge bg-raised pl-3 text-sm font-semibold">
              <span className="min-w-0 truncate">{identifier}</span>
              <button
                type="button"
                aria-label={`Remover ${identifier}`}
                onClick={() => onChange(identifiers.filter(i => i !== identifier), pending)}
                className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl text-muted hover:text-bad transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {!isFull && (
        <div className="flex gap-2">
          <input
            id={fieldId}
            maxLength={IDENTIFIER_MAX}
            autoComplete="off"
            placeholder="Ex.: 1234"
            aria-describedby={`${fieldId}-hint`}
            aria-invalid={error ? true : undefined}
            className={inputClass}
            value={pending}
            onChange={e => {
              onChange(identifiers, e.target.value);
              setError('');
            }}
            onKeyDown={e => {
              // Com texto, o Enter adiciona; vazio, salva o cartão como nos outros campos
              if (e.key !== 'Enter' || !pending.trim()) return;
              e.preventDefault();
              add();
            }}
          />
          <button
            type="button"
            onClick={add}
            aria-label="Adicionar final do cartão"
            className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl border border-edge text-soft hover:text-ink hover:bg-raised transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}
      {error && <p role="alert" className="mt-1.5 text-xs text-bad">{error}</p>}
      <p id={`${fieldId}-hint`} className="mt-1.5 text-xs text-muted">
        Só os 4 últimos números, ou o nome que o banco usa. O cartão virtual costuma ter outro final: adicione os dois.
      </p>
    </div>
  );
}
