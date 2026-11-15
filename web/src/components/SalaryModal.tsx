import React, { useState, useEffect } from 'react';
import { Wallet, Loader2 } from 'lucide-react';
import { formatCurrency, parseAmount } from '../lib/utils';
import { useModal } from '../hooks/useModal';
import { ModalShell } from './ModalShell';

interface SalaryModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Resolve true quando salvou; o modal só fecha nesse caso */
  onSave: (salary: number, previousBalance?: number) => Promise<boolean>;
  monthName: string;
  /** Valor calculado automaticamente, usado para pré-preencher o campo (editável) */
  estimatedPreviousBalance?: number;
}

const inputClass = "w-full min-h-[56px] bg-canvas border border-line rounded-2xl pl-12 pr-4 py-4 text-lg font-bold text-white placeholder:text-gray-400 focus:outline-none focus:border-accent transition-colors";
const labelClass = "block text-xs font-semibold text-gray-300 mb-1.5";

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
    <ModalShell
      isOpen={isOpen}
      dialogRef={dialogRef}
      onClose={onClose}
      titleId="salary-modal-title"
      title="Configurar o mês"
      description={`Para o mês de ${monthName}`}
      descriptionId="salary-modal-desc"
      icon={Wallet}
      iconClassName="bg-emerald-500/15 text-emerald-300"
    >
      <div className="p-6">
        <p className="text-gray-300 text-sm mb-5">
          Você ainda não definiu o salário deste mês. Ele e o saldo anterior formam a receita
          inicial, usada para calcular seu saldo e quanto sobra para guardar.
        </p>

        <form onSubmit={handleSave} noValidate className="space-y-5">
          <div>
            <label htmlFor="salary-input" className={labelClass}>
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
            <label htmlFor="previous-balance-input" className={labelClass}>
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
            <p className="text-xs text-gray-400 mt-1.5">
              {estimatedPreviousBalance !== undefined
                ? `Pré-preenchido com a estimativa do app (${formatCurrency(estimatedPreviousBalance)}) — confirme ou corrija com o valor real da sua conta.`
                : 'Deixe em branco para o app calcular sozinho.'}
            </p>
          </div>

          {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}

          <div className="flex flex-col gap-2 pt-1">
            <button
              type="submit"
              disabled={isSaving}
              className="w-full min-h-[52px] flex items-center justify-center gap-2 bg-accent-solid hover:bg-accent-solid-hover disabled:opacity-60 disabled:cursor-wait text-white font-bold py-3.5 rounded-2xl transition-all shadow-lg shadow-accent-solid/25 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {isSaving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              Confirmar
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[44px] text-gray-300 hover:text-white text-sm transition-colors rounded-xl"
            >
              Pular por enquanto
            </button>
          </div>
        </form>
      </div>
    </ModalShell>
  );
}
