import React, { useState, useEffect } from 'react';
import { Wallet, Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { formatCurrency, parseAmount } from '../lib/utils';
import { useModal } from '../hooks/useModal';

interface SalaryModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Resolve true quando salvou; o modal só fecha nesse caso */
  onSave: (salary: number, previousBalance?: number) => Promise<boolean>;
  monthName: string;
  /** Valor calculado automaticamente, usado para pré-preencher o campo (editável) */
  estimatedPreviousBalance?: number;
}

const inputClass = "w-full bg-[#0a0a0a] border border-[#262626] rounded-2xl pl-12 pr-4 py-4 text-lg font-bold text-white placeholder:text-gray-600 focus:outline-none focus:border-emerald-500 transition-colors";

export function SalaryModal({ isOpen, onClose, onSave, monthName, estimatedPreviousBalance }: SalaryModalProps) {
  const [salary, setSalary] = useState('');
  const [previousBalance, setPreviousBalance] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const dialogRef = useModal<HTMLDivElement>(isOpen, onClose);

  // Reset ao abrir para um mês novo; o saldo anterior já vem com a estimativa automática, editável
  useEffect(() => {
    if (isOpen) {
      setSalary('');
      setPreviousBalance(estimatedPreviousBalance !== undefined ? String(estimatedPreviousBalance) : '');
      setError('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    const salaryValue = parseAmount(salary);
    if (isNaN(salaryValue) || salaryValue <= 0) {
      setError('Informe um valor de salário maior que zero.');
      return;
    }
    let previousBalanceValue: number | undefined;
    if (previousBalance.trim() !== '') {
      previousBalanceValue = parseAmount(previousBalance);
      if (isNaN(previousBalanceValue)) {
        setError('Informe um valor válido para o que sobrou no mês anterior.');
        return;
      }
    }
    setIsSaving(true);
    const saved = await onSave(salaryValue, previousBalanceValue);
    setIsSaving(false);
    if (saved) onClose();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          onClick={e => e.target === e.currentTarget && onClose()}
        >
          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="salary-modal-title"
            aria-describedby="salary-modal-desc"
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            className="w-full max-w-md bg-[#141414] border border-[#262626] rounded-3xl overflow-hidden shadow-2xl"
          >
            <div className="bg-emerald-600 p-6 flex flex-col items-center text-center">
              <div className="w-16 h-16 bg-white/20 rounded-2xl flex items-center justify-center mb-4">
                <Wallet className="w-8 h-8 text-white" aria-hidden="true" />
              </div>
              <h2 id="salary-modal-title" className="text-xl font-bold text-white font-display uppercase tracking-tight">Configurar mês</h2>
              <p className="text-white text-sm mt-1 font-medium">
                Para o mês de <span className="font-bold capitalize">{monthName}</span>
              </p>
            </div>

            <div className="p-8">
              <p id="salary-modal-desc" className="text-gray-400 text-sm text-center mb-6">
                Você ainda não definiu o salário deste mês. Ele e o saldo anterior formam a receita
                inicial, usada para calcular seu saldo e quanto sobra para guardar.
              </p>

              <form onSubmit={handleSave} noValidate className="space-y-5">
                <div>
                  <label htmlFor="salary-input" className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-1.5 ml-1">
                    Salário do mês
                  </label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-emerald-400 font-bold" aria-hidden="true">
                      R$
                    </span>
                    <input
                      id="salary-input"
                      autoFocus
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      placeholder="0,00"
                      aria-invalid={!!error}
                      className={inputClass}
                      value={salary}
                      onChange={e => { setSalary(e.target.value); setError(''); }}
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="previous-balance-input" className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-1.5 ml-1">
                    Quanto sobrou na conta no mês anterior
                  </label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-emerald-400 font-bold" aria-hidden="true">
                      R$
                    </span>
                    <input
                      id="previous-balance-input"
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      placeholder="0,00"
                      aria-invalid={!!error}
                      className={inputClass}
                      value={previousBalance}
                      onChange={e => { setPreviousBalance(e.target.value); setError(''); }}
                    />
                  </div>
                  <p className="text-[11px] text-gray-400 mt-1.5 ml-1">
                    {estimatedPreviousBalance !== undefined
                      ? `Pré-preenchido com a estimativa do app (${formatCurrency(estimatedPreviousBalance)}) — confirme ou corrija com o valor real da sua conta.`
                      : 'Deixe em branco para o app calcular sozinho.'}
                  </p>
                </div>

                {error && <p role="alert" className="text-xs text-rose-400">{error}</p>}

                <div className="flex flex-col gap-3 pt-1">
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="w-full flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 disabled:cursor-wait text-black font-bold py-4 rounded-2xl transition-all shadow-lg shadow-emerald-500/20 active:scale-[0.98]"
                  >
                    {isSaving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                    Confirmar
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="w-full py-2.5 text-gray-400 hover:text-white text-sm transition-colors rounded-xl"
                  >
                    Pular por enquanto
                  </button>
                </div>
              </form>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
