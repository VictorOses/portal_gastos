import { useId } from 'react';
import { cn } from '../lib/utils';
import { CATEGORIES } from '../lib/categories';
import { Category } from '../types';

interface CategoryPickerProps {
  categories: Category[];
  value: Category;
  onChange: (category: Category) => void;
}

/** Categorias em botões, com o ícone de cada uma */
export function CategoryPicker({ categories, value, onChange }: CategoryPickerProps) {
  const name = useId();
  return (
    <fieldset>
      <legend className="block text-xs font-semibold text-soft mb-2">Categoria</legend>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {categories.map(cat => {
          const { label, icon: Icon, tileClass } = CATEGORIES[cat];
          const selected = value === cat;
          return (
            <label
              key={cat}
              className={cn(
                "relative flex items-center gap-2.5 min-h-[44px] px-2.5 py-2 rounded-xl border text-sm cursor-pointer transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/70",
                selected
                  ? "border-accent bg-accent/10 text-ink font-bold"
                  : "border-line bg-canvas text-soft hover:border-edge hover:text-ink"
              )}
            >
              <input type="radio" name={name} value={cat} checked={selected} onChange={() => onChange(cat)} className="sr-only" />
              <span className={cn("w-7 h-7 rounded-lg flex items-center justify-center shrink-0", tileClass)} aria-hidden="true">
                <Icon className="w-3.5 h-3.5" />
              </span>
              <span className="min-w-0 leading-tight">{label}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
