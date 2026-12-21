import { cardBrand } from '../lib/cardBrand';
import { cn } from '../lib/utils';

interface CardThumbProps {
  name: string;
  /** sm = ao lado de um texto pequeno (sem o nome do banco); md = em listas e cabeçalhos */
  size?: 'sm' | 'md';
  className?: string;
}

/** Miniatura desenhada do cartão. É decorativa: o nome do cartão sempre aparece escrito ao lado. */
export function CardThumb({ name, size = 'md', className }: CardThumbProps) {
  const brand = cardBrand(name);
  const small = size === 'sm';

  return (
    <span
      aria-hidden="true"
      className={cn(
        'relative inline-block shrink-0 overflow-hidden aspect-[1.586] ring-1 ring-inset ring-white/20 shadow-md shadow-black/40 [container-type:inline-size]',
        small ? 'w-6 rounded-[3px]' : 'w-14 rounded-md',
        className,
      )}
      style={{ background: brand.background, color: brand.color }}
    >
      <span
        className={cn('absolute left-[9%] top-[22%] rounded-[2px]', small ? 'w-[24%] h-[30%]' : 'w-[17%] h-[22%]')}
        style={{ background: 'linear-gradient(135deg, #f6dc8b, #b8892f)' }}
      />
      {!small && (
        <span className="absolute left-[9%] bottom-[8%] text-[21cqw] font-extrabold leading-none tracking-tight whitespace-nowrap">
          {brand.label}
        </span>
      )}
    </span>
  );
}
