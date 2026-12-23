import { useEffect, useState } from 'react';
import { cn } from '../lib/utils';

const COLORS = ['bg-accent', 'bg-ok', 'bg-warn', 'bg-info', 'bg-cat-shared', 'bg-cat-extra'];
const PIECES = 44;
const DURATION_MS = 2600;

/** Chuva de confete; recomeça a cada `at` novo */
export function Confetti({ at }: { at: number | null }) {
  const [shown, setShown] = useState<number | null>(null);
  useEffect(() => {
    if (!at || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    setShown(at);
    const timer = setTimeout(() => setShown(null), DURATION_MS);
    return () => clearTimeout(timer);
  }, [at]);
  if (!shown) return null;

  return (
    <div key={shown} data-confete aria-hidden="true" className="fixed inset-0 z-[110] overflow-hidden pointer-events-none">
      {Array.from({ length: PIECES }, (_, i) => (
        <span
          key={i}
          className={cn('confetti absolute -top-4 w-2 h-3.5 rounded-[2px]', COLORS[i % COLORS.length])}
          style={{
            left: `${(i * 37) % 100}%`,
            animationDelay: `${(i % 9) * 0.06}s`,
            animationDuration: `${1.5 + (i % 5) * 0.16}s`,
            ['--drift' as string]: `${((i * 53) % 120) - 60}px`,
          }}
        />
      ))}
    </div>
  );
}
