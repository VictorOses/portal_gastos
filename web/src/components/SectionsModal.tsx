import { useState } from 'react';
import { Loader2, ChevronUp, ChevronDown, AlertTriangle, SlidersHorizontal } from 'lucide-react';
import { cn } from '../lib/utils';
import { CATEGORIES } from '../lib/categories';
import { useModal } from '../hooks/useModal';
import { Category } from '../types';
import { ModalShell } from './ModalShell';

interface SectionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  monthName: string;
  /** Categorias escondidas no mês exibido */
  hidden: Category[];
  /** Ordem atual das seções */
  order: Category[];
  onMove: (category: Category, direction: -1 | 1) => void;
  /** Quantidade de registros de cada categoria no mês exibido */
  counts: Record<Category, number>;
  /** Resolve true quando salvou */
  onChange: (category: Category, visible: boolean) => Promise<boolean>;
  /** Mês exibido já tem dados salvos (então pode ser apagado) */
  monthSaved: boolean;
  /** Apaga os dados salvos do mês exibido; resolve true quando concluído */
  onResetMonth: () => Promise<boolean>;
}

const moveButtonClass = "w-11 h-11 flex items-center justify-center rounded-lg text-gray-300 hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:hover:bg-transparent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70";

/** Escolhe quais seções aparecem (e contam no saldo) a partir do mês exibido */
export function SectionsModal({ isOpen, onClose, monthName, hidden, order, onMove, counts, onChange, monthSaved, onResetMonth }: SectionsModalProps) {
  const dialogRef = useModal<HTMLDivElement>(isOpen, onClose);
  const [saving, setSaving] = useState<Category | null>(null);
  const [resetting, setResetting] = useState(false);

  const toggle = async (category: Category, visible: boolean) => {
    if (saving) return;
    setSaving(category);
    await onChange(category, visible);
    setSaving(null);
  };

  const resetMonth = async () => {
    if (resetting) return;
    if (!window.confirm(`Apagar os dados salvos de ${monthName}? Ele volta a ser gerado automaticamente a partir do mês anterior. Essa ação não pode ser desfeita.`)) return;
    setResetting(true);
    const ok = await onResetMonth();
    setResetting(false);
    if (ok) onClose();
  };

  return (
    <ModalShell
      isOpen={isOpen}
      dialogRef={dialogRef}
      onClose={onClose}
      titleId="sections-modal-title"
      title="Personalizar seções"
      description="Ordem e visibilidade das seções"
      descriptionId="sections-modal-desc"
      icon={SlidersHorizontal}
    >
      <div>
        <p className="px-5 pt-4 text-sm text-gray-300">
          Use as setas (ou arraste pela alça na tela inicial) para mudar a ordem. Seções escondidas somem da tela e <strong className="text-white">param de contar no saldo</strong> a partir
          de <span className="capitalize text-white">{monthName}</span>. Os meses anteriores não mudam e os lançamentos ficam guardados.
        </p>

        <ul className="p-3 space-y-1 mt-2">
          {order.map((category, index) => {
            const visible = !hidden.includes(category);
            const count = counts[category];
            const { label, icon: Icon, tileClass } = CATEGORIES[category];
            return (
              <li key={category} className="flex items-center gap-1">
                <span className="flex flex-col shrink-0">
                  <button
                    type="button"
                    onClick={() => onMove(category, -1)}
                    disabled={index === 0}
                    aria-label={`Subir ${label}`}
                    className={moveButtonClass}
                  >
                    <ChevronUp className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onMove(category, 1)}
                    disabled={index === order.length - 1}
                    aria-label={`Descer ${label}`}
                    className={moveButtonClass}
                  >
                    <ChevronDown className="w-4 h-4" aria-hidden="true" />
                  </button>
                </span>
                <label className="flex-1 flex items-center gap-3 min-h-[56px] px-3 rounded-xl hover:bg-raised cursor-pointer select-none">
                  <span className={cn("w-9 h-9 rounded-lg flex items-center justify-center shrink-0", tileClass, !visible && "opacity-50")} aria-hidden="true">
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className={cn("block text-sm font-bold", !visible && "text-gray-400")}>{label}</span>
                    <span className="block text-xs text-gray-400">
                      {visible ? 'Visível' : 'Escondida — não conta no saldo'}
                      {count > 0 && ` · ${count} ${count === 1 ? 'registro' : 'registros'} neste mês`}
                    </span>
                  </span>
                  {saving === category && <Loader2 className="w-4 h-4 animate-spin text-gray-300" aria-hidden="true" />}
                  <input
                    type="checkbox"
                    role="switch"
                    aria-checked={visible}
                    checked={visible}
                    disabled={saving !== null}
                    onChange={e => void toggle(category, e.target.checked)}
                    className="peer sr-only"
                  />
                  <span
                    aria-hidden="true"
                    className={cn(
                      "relative w-11 h-6 rounded-full transition-colors shrink-0 peer-focus-visible:ring-2 peer-focus-visible:ring-accent peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-surface peer-disabled:opacity-60",
                      visible ? "bg-accent-solid" : "bg-zinc-600"
                    )}
                  >
                    <span className={cn(
                      "absolute top-1 left-1 w-4 h-4 rounded-full bg-white transition-transform",
                      visible && "translate-x-5"
                    )} />
                  </span>
                </label>
              </li>
            );
          })}
        </ul>

        <p className="px-5 pb-5 text-xs text-gray-400">
          Ao mostrar uma seção de novo, os lançamentos dela voltam a contar em todos os meses.
        </p>

        {monthSaved && (
          <div className="mx-5 mb-5 p-4 rounded-2xl border border-rose-500/30 bg-rose-500/5">
            <p className="text-xs font-bold text-rose-300 flex items-center gap-1.5 mb-3">
              <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
              Zona de risco
            </p>
            <button
              type="button"
              onClick={() => void resetMonth()}
              disabled={resetting}
              className="w-full min-h-[44px] px-4 rounded-xl border border-rose-500/50 text-rose-300 text-sm font-bold hover:bg-rose-500/10 disabled:opacity-60 transition-colors flex items-center justify-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/60"
            >
              {resetting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              Apagar dados de <span className="capitalize">{monthName}</span>
            </button>
            <p className="text-xs text-gray-400 mt-2">
              Apaga salário, reserva e lançamentos salvos deste mês. Ele volta a ser derivado automaticamente do mês anterior.
            </p>
          </div>
        )}
      </div>
    </ModalShell>
  );
}
