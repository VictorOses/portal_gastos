import { ReactNode, useEffect, useId, useRef, useState } from 'react';
import { cn } from '../lib/utils';

export interface ChipOption {
  /** '' = opção vazia ("Sem tag", "Do grupo"...) */
  id: string;
  content: ReactNode;
}

interface ChipStripProps {
  label: string;
  options: ChipOption[];
  value: string;
  onChange: (id: string) => void;
  /** Até onde a faixa desliza no celular: a borda do formulário ou a do item */
  bleed?: 'form' | 'item';
}

/**
 * Escolha única em botões. No celular é uma faixa que desliza para o lado, com a escolhida na frente;
 * no computador os botões quebram linha.
 */
export function ChipStrip({ label, options, value, onChange, bleed }: ChipStripProps) {
  const groupName = useId();
  // A escolhida fica na frente, mas a ordem não muda sob o dedo: só quando o valor vem de fora
  const [first, setFirst] = useState(value);
  const picked = useRef<string | null>(null);
  useEffect(() => {
    if (picked.current !== value) setFirst(value);
  }, [value]);

  const ordered = first ? [...options.filter(o => o.id === first), ...options.filter(o => o.id !== first)] : options;

  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">{label}</legend>
      <span aria-hidden="true" className="block text-xs font-semibold text-soft mb-1.5">{label}</span>
      <div className={cn(
        "flex gap-1.5 overflow-x-auto scrollbar-hide py-0.5 sm:mx-0 sm:px-0 sm:flex-wrap sm:overflow-visible",
        bleed === 'form' && "-mx-6 px-6",
        bleed === 'item' && "-mx-3 px-3",
      )}>
        {ordered.map(({ id, content }) => (
          <label
            key={id || 'none'}
            className={cn(
              "relative shrink-0 inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-full border text-xs font-medium whitespace-nowrap cursor-pointer transition active:scale-95 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/60",
              value === id
                ? "border-accent-solid bg-accent-solid text-on-accent"
                : "border-line text-soft hover:text-ink hover:border-edge",
            )}
          >
            <input
              type="radio"
              name={groupName}
              value={id}
              checked={value === id}
              onChange={() => {
                picked.current = id;
                onChange(id);
              }}
              className="sr-only"
            />
            {content}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
