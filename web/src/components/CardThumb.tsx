import type { ReactNode } from 'react';
import { CardPattern, cardBrand } from '../lib/cardBrand';
import { cn } from '../lib/utils';

interface CardThumbProps {
  name: string;
  /** sm = ao lado de um texto pequeno (só as letras do banco); md = em listas e cabeçalhos; lg = prévia no cadastro */
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZES = { sm: 'w-7 rounded', md: 'w-14 rounded-md', lg: 'w-28 rounded-xl' };

/** Desenho de fundo, na cor das letras e bem suave */
const PATTERNS: Record<CardPattern, ReactNode> = {
  arc: <><circle cx="140" cy="10" r="62" /><circle cx="150" cy="0" r="38" /></>,
  wave: <><path d="M0 72C35 45 65 95 100 66S145 50 159 58V100H0Z" /><path d="M0 88C40 64 75 104 112 80S150 70 159 74V100H0Z" /></>,
  slash: <><path d="M96 0H128L78 100H46Z" /><path d="M142 0H159V8L113 100H92Z" /></>,
  rings: <g fill="none" stroke="currentColor" strokeWidth="9"><circle cx="128" cy="74" r="24" /><circle cx="128" cy="74" r="44" /><circle cx="128" cy="74" r="64" /></g>,
  grid: <g fill="none" stroke="currentColor" strokeWidth="3"><path d="M80 0V100M100 0V100M120 0V100M140 0V100M64 20H159M64 40H159M64 60H159M64 80H159" /></g>,
};

/** Miniatura desenhada do cartão. É decorativa: o nome do cartão sempre aparece escrito ao lado. */
export function CardThumb({ name, size = 'md', className }: CardThumbProps) {
  const brand = cardBrand(name);
  const small = size === 'sm';

  return (
    <span
      aria-hidden="true"
      className={cn(
        'relative inline-block shrink-0 overflow-hidden aspect-[1.586] ring-1 ring-inset ring-white/20 shadow-md shadow-black/20 [container-type:inline-size]',
        SIZES[size],
        className,
      )}
      style={{ background: brand.background, color: brand.color }}
    >
      {small ? (
        <span className="absolute inset-0 grid place-items-center text-[10px] font-extrabold leading-none tracking-tight">{brand.short}</span>
      ) : (
        <>
          <svg viewBox="0 0 158.6 100" fill="currentColor" className="absolute inset-0 w-full h-full opacity-[0.14]">{PATTERNS[brand.pattern]}</svg>
          <span
            className="absolute left-[9%] top-[20%] w-[17%] h-[21%] rounded-[2px]"
            style={{ background: 'linear-gradient(135deg, #f6dc8b, #b8892f)' }}
          />
          {/* Pagamento por aproximação */}
          <svg viewBox="0 0 12 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" className="absolute left-[31%] top-[21%] h-[19%] opacity-75">
            <path d="M2 5q1.4 2 0 4M5.5 3q2.8 4 0 8M9 1q4.2 6 0 12" />
          </svg>
          {/* Nome comprido diminui para caber no cartão */}
          <span
            className="absolute left-[9%] bottom-[9%] font-extrabold leading-none tracking-tight whitespace-nowrap"
            style={{ fontSize: `${Math.min(21, 132 / Math.max(brand.label.length, 1))}cqw` }}
          >
            {brand.label}
          </span>
        </>
      )}
    </span>
  );
}
