import { CreditCard } from '../types';
import { CardThumb } from './CardThumb';
import { ChipStrip } from './ChipStrip';

interface CardPickerProps {
  cards: CreditCard[];
  /** '' = nenhum */
  value: string;
  onChange: (cardId: string) => void;
  label?: string;
  /** Texto da opção vazia; ausente = é obrigatório escolher um cartão */
  emptyLabel?: string;
  bleed?: 'form' | 'item';
}

/** Escolha do cartão pela bandeira */
export function CardPicker({ cards, value, onChange, label = 'Cartão', emptyLabel, bleed }: CardPickerProps) {
  return (
    <ChipStrip
      label={label}
      bleed={bleed}
      value={value}
      onChange={onChange}
      options={[
        ...(emptyLabel ? [{ id: '', content: emptyLabel }] : []),
        ...(value && !cards.some(c => c.id === value) ? [{ id: value, content: 'Cartão removido' }] : []),
        ...cards.map(c => ({ id: c.id, content: <><CardThumb name={c.name} size="sm" />{c.name}</> })),
      ]}
    />
  );
}
