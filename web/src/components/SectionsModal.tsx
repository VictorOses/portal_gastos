import { useState } from 'react';
import { X, Loader2, ChevronUp, ChevronDown, AlertTriangle } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '../lib/utils';
import { CATEGORIES } from '../lib/categories';
import { useModal } from '../hooks/useModal';
import { Category } from '../types';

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
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center sm:p-4 bg-black/80 backdrop-blur-sm"
          onClick={e => e.target === e.currentTarget && onClose()}
        >
          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="sections-modal-title"
            aria-describedby="sections-modal-desc"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="w-full sm:max-w-md max-h-[92vh] overflow-y-auto bg-[#141414] border border-[#262626] rounded-t-3xl sm:rounded-3xl shadow-2xl"
          >
            <div className="px-5 pt-5 pb-3 flex items-start justify-between gap-3 border-b border-[#262626]">
              <div>
                <h2 id="sections-modal-title" className="text-lg font-bold font-display">Personalizar seções</h2>
                <p id="sections-modal-desc" className="text-sm text-gray-400 mt-1">
                  Use as setas (ou arraste pela alça na tela inicial) para mudar a ordem. Seções escondidas somem da tela e <strong className="text-gray-200">param de contar no saldo</strong> a partir
                  de <span className="capitalize text-gray-200">{monthName}</span>. Os meses anteriores não mudam e os lançamentos ficam guardados.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar"
                className="p-2.5 -mr-2 rounded-xl text-gray-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <ul className="p-3 space-y-1">
              {order.map((category, index) => {
                const visible = !hidden.includes(category);
                const count = counts[category];
                return (
                  <li key={category} className="flex items-center gap-1">
                    <span className="flex flex-col shrink-0">
                      <button
                        type="button"
                        onClick={() => onMove(category, -1)}
                        disabled={index === 0}
                        aria-label={`Subir ${CATEGORIES[category].label}`}
                        className="w-11 h-11 flex items-center justify-center rounded-lg text-gray-400 hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:hover:bg-transparent"
                      >
                        <ChevronUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onMove(category, 1)}
                        disabled={index === order.length - 1}
                        aria-label={`Descer ${CATEGORIES[category].label}`}
                        className="w-11 h-11 flex items-center justify-center rounded-lg text-gray-400 hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:hover:bg-transparent"
                      >
                        <ChevronDown className="w-4 h-4" />
                      </button>
                    </span>
                    <label className="flex-1 flex items-center gap-3 min-h-[56px] px-3 rounded-xl hover:bg-[#1a1a1a] cursor-pointer select-none">
                      <span className={cn("w-2.5 h-2.5 rounded-full shrink-0", CATEGORIES[category].dotClass, !visible && "opacity-40")} aria-hidden="true" />
                      <span className="flex-1 min-w-0">
                        <span className={cn("block text-sm font-bold", !visible && "text-gray-400")}>{CATEGORIES[category].label}</span>
                        <span className="block text-xs text-gray-400">
                          {visible ? 'Visível' : 'Escondida — não conta no saldo'}
                          {count > 0 && ` · ${count} ${count === 1 ? 'registro' : 'registros'} neste mês`}
                        </span>
                      </span>
                      {saving === category && <Loader2 className="w-4 h-4 animate-spin text-gray-400" aria-hidden="true" />}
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
                          "relative w-10 h-6 rounded-full transition-colors shrink-0 peer-focus-visible:ring-2 peer-focus-visible:ring-yellow-400 peer-disabled:opacity-60",
                          visible ? "bg-yellow-400" : "bg-[#333]"
                        )}
                      >
                        <span className={cn(
                          "absolute top-1 left-1 w-4 h-4 rounded-full bg-white transition-transform",
                          visible && "translate-x-4 bg-black"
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
              <div className="px-5 pb-5 pt-3 border-t border-[#262626]">
                <p className="text-xs font-bold text-rose-400 flex items-center gap-1.5 mb-2">
                  <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                  Zona de risco
                </p>
                <button
                  type="button"
                  onClick={() => void resetMonth()}
                  disabled={resetting}
                  className="w-full min-h-[44px] px-4 rounded-xl border border-rose-500/40 text-rose-400 text-sm font-bold hover:bg-rose-500/10 disabled:opacity-60 transition-colors flex items-center justify-center gap-2"
                >
                  {resetting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  Apagar dados de <span className="capitalize">{monthName}</span>
                </button>
                <p className="text-xs text-gray-400 mt-2">
                  Apaga salário, reserva e lançamentos salvos deste mês. Ele volta a ser derivado automaticamente do mês anterior.
                </p>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
