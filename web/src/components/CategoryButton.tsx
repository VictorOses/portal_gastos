import type { LucideIcon } from 'lucide-react';
import { cn } from '../lib/utils';
import { AnimatedNumber } from './AnimatedNumber';

interface CategoryButtonProps {
  label: string;
  meta: string;
  icon: LucideIcon;
  tileClass: string;
  total: number;
  isIncome?: boolean;
  isSelected: boolean;
  onSelect: () => void;
}

/** No computador: escolhe o que aparece no painel ao lado */
export function CategoryButton({ label, meta, icon: Icon, tileClass, total, isIncome, isSelected, onSelect }: CategoryButtonProps) {
  return (
    <button
      type="button"
      data-hold
      onClick={onSelect}
      aria-current={isSelected ? 'true' : undefined}
      className={cn(
        "w-full min-h-[60px] px-3 py-2 flex items-center gap-3 rounded-2xl border text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70",
        isSelected ? "bg-accent/10 border-accent/50" : "bg-surface border-line hover:border-edge hover:bg-raised/60",
      )}
    >
      <span className={cn("w-9 h-9 rounded-xl flex items-center justify-center shrink-0", tileClass)} aria-hidden="true">
        <Icon className="w-4 h-4" />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-bold font-display truncate">{label}</span>
        <span className="block text-xs text-muted truncate">{meta}</span>
      </span>
      <span className={cn("text-sm font-bold font-display tabular-nums whitespace-nowrap", isIncome && "text-ok")}>
        <AnimatedNumber value={total} />
      </span>
    </button>
  );
}
