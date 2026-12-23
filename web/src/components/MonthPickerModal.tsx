import { useEffect, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useModal } from '../hooks/useModal';
import { cn } from '../lib/utils';
import { ModalShell } from './ModalShell';

interface MonthPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  selected: Date;
  onSelect: (month: Date) => void;
}

// Os mesmos limites da API (Domain/Competencia.cs)
const FIRST_YEAR = 2000;
const LAST_YEAR = 2100;

const arrowClass = "w-11 h-11 flex items-center justify-center rounded-xl hover:bg-raised disabled:opacity-40 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70";
const isSameMonth = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();

/** Os 12 meses do ano, para pular direto */
export function MonthPickerModal({ isOpen, onClose, selected, onSelect }: MonthPickerModalProps) {
  const dialogRef = useModal<HTMLDivElement>(isOpen, onClose);
  const [year, setYear] = useState(selected.getFullYear());
  useEffect(() => {
    if (isOpen) setYear(selected.getFullYear());
  }, [isOpen]);
  const today = new Date();

  const choose = (month: Date) => {
    onClose();
    if (!isSameMonth(month, selected)) onSelect(month);
  };

  return (
    <ModalShell isOpen={isOpen} dialogRef={dialogRef} onClose={onClose} titleId="month-picker-title" title="Escolher mês" icon={CalendarDays}>
      <div className="p-6 pt-4 space-y-4" style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}>
        <div className="flex items-center justify-between">
          <button type="button" className={arrowClass} disabled={year <= FIRST_YEAR} onClick={() => setYear(y => y - 1)} aria-label="Ano anterior"><ChevronLeft className="w-5 h-5" aria-hidden="true" /></button>
          <p className="text-lg font-bold font-display tabular-nums" aria-live="polite">{year}</p>
          <button type="button" className={arrowClass} disabled={year >= LAST_YEAR} onClick={() => setYear(y => y + 1)} aria-label="Próximo ano"><ChevronRight className="w-5 h-5" aria-hidden="true" /></button>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {Array.from({ length: 12 }, (_, index) => {
            const month = new Date(year, index, 1);
            const isSelected = isSameMonth(month, selected);
            const isToday = isSameMonth(month, today);
            return (
              <button
                key={index}
                type="button"
                autoFocus={isSelected}
                aria-pressed={isSelected}
                aria-label={`${format(month, 'MMMM yyyy', { locale: ptBR })}${isToday ? ', mês atual' : ''}`}
                onClick={() => choose(month)}
                className={cn(
                  "min-h-[52px] rounded-xl border text-sm font-semibold capitalize transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70",
                  isSelected ? "bg-accent-solid border-accent-solid text-on-accent"
                    : isToday ? "border-accent text-accent hover:bg-accent/10"
                    : "border-line bg-canvas text-soft hover:border-edge hover:text-ink",
                )}
              >
                {format(month, 'MMM', { locale: ptBR })}
              </button>
            );
          })}
        </div>
        {!isSameMonth(selected, today) && (
          <button type="button" onClick={() => choose(today)} className="w-full min-h-[48px] rounded-xl bg-raised border border-line hover:border-edge text-sm font-bold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70">
            Voltar para o mês atual
          </button>
        )}
      </div>
    </ModalShell>
  );
}
