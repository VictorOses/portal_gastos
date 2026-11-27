import React, { forwardRef } from 'react';

/**
 * Campo de valor em reais no estilo "calculadora de banco": os dígitos digitados
 * entram pela direita, preenchendo os centavos primeiro — sem precisar digitar
 * vírgula ou ponto. Backspace apaga um dígito por vez. Mantém a mesma forma de
 * valor (string decimal, ex. "1234.56") que o resto do formulário já espera, então
 * nenhuma lógica de cálculo ou envio para a API muda.
 */

/** Converte o valor decimal atual (ex. "1234.56") nos dígitos em centavos (ex. "123456") */
function toDigits(value: string) {
  if (!value) return '';
  const cents = Math.round(parseFloat(value.replace(',', '.')) * 100);
  return Number.isFinite(cents) && cents > 0 ? String(cents) : '';
}

/** Converte dígitos em centavos (ex. "123456") no valor decimal (ex. "1234.56") */
function toDecimal(digits: string) {
  if (!digits) return '';
  return (parseInt(digits, 10) / 100).toFixed(2);
}

function formatDigits(digits: string) {
  if (!digits) return '';
  const decimal = toDecimal(digits);
  const [intPart, centsPart] = decimal.split('.');
  const withThousands = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `R$ ${withThousands},${centsPart}`;
}

interface CurrencyInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  value: string;
  onChange: (value: string) => void;
}

export const CurrencyInput = forwardRef<HTMLInputElement, CurrencyInputProps>(function CurrencyInput(
  { value, onChange, placeholder = 'R$ 0,00', onKeyDown, onPaste, ...rest },
  ref,
) {
  const digits = toDigits(value);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return onKeyDown?.(e);
    if (/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      // Limita a 9 dígitos (até R$ 999.999,99) pra não deixar o número crescer sem fim
      const next = (digits + e.key).slice(-9).replace(/^0+(?=\d)/, '');
      onChange(toDecimal(next));
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      onChange(toDecimal(digits.slice(0, -1)));
    } else if (e.key === 'Delete') {
      e.preventDefault();
      onChange('');
    } else if (['Tab', 'Enter', 'Escape', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) {
      onKeyDown?.(e);
    } else {
      e.preventDefault();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '');
    if (pasted) onChange(toDecimal(pasted.slice(-9)));
    onPaste?.(e);
  };

  return (
    <input
      ref={ref}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      value={formatDigits(digits)}
      onChange={() => {}}
      onKeyDown={handleKeyDown}
      onPaste={handlePaste}
      placeholder={placeholder}
      {...rest}
    />
  );
});
