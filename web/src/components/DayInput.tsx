import { useEffect, useState } from 'react';
import { dateWithDay, dayOf } from '../lib/finance';

interface DayInputProps {
  id: string;
  /** Data completa (yyyy-MM-dd); '' = dia em branco */
  value: string;
  onChange: (date: string) => void;
  monthKey: string;
  className?: string;
}

/** Só o dia do mês, para gastos fixos. Por trás continua uma data completa, dentro do mês aberto. */
export function DayInput({ id, value, onChange, monthKey, className }: DayInputProps) {
  const [text, setText] = useState(value ? String(dayOf(value)) : '');
  const [isTyping, setIsTyping] = useState(false);
  // Fora da digitação mostra o dia que vale mesmo (31 num mês de 30 dias vira 30)
  useEffect(() => {
    if (!isTyping) setText(value ? String(dayOf(value)) : '');
  }, [value, isTyping]);

  return (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      maxLength={2}
      placeholder="1 a 31"
      className={className}
      value={text}
      onFocus={e => {
        setIsTyping(true);
        e.target.select();
      }}
      onBlur={() => setIsTyping(false)}
      onChange={e => {
        const digits = e.target.value.replace(/\D/g, '');
        setText(digits);
        onChange(dateWithDay(monthKey, Number(digits)));
      }}
    />
  );
}
