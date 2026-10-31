import React, { useEffect, useState } from 'react';
import { UserPlus, Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '../lib/utils';
import { useModal } from '../hooks/useModal';

interface CreateAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Resolve true quando criou; o modal só fecha nesse caso */
  onCreate: (name: string, email: string, password: string) => Promise<boolean>;
}

const inputClass = "w-full bg-[#1a1a1a] border border-[#262626] rounded-xl px-4 py-3 placeholder:text-gray-500 focus:outline-none focus:border-yellow-400 transition-colors";
const labelClass = "block text-xs font-medium text-gray-400 uppercase tracking-wider mb-1.5 ml-1";

/** Só quem já está logado cria uma conta nova (não é cadastro público). */
export function CreateAccountModal({ isOpen, onClose, onCreate }: CreateAccountModalProps) {
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const dialogRef = useModal<HTMLDivElement>(isOpen, onClose);

  useEffect(() => {
    if (isOpen) {
      setForm({ name: '', email: '', password: '' });
      setError('');
    }
  }, [isOpen]);

  const updateField = (field: keyof typeof form, value: string) => {
    setForm(prev => ({ ...prev, [field]: value }));
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    if (!form.name.trim()) return setError('Informe o nome.');
    if (!form.email.trim()) return setError('Informe o e-mail.');
    if (form.password.length < 6) return setError('A senha deve ter pelo menos 6 caracteres.');

    setIsSaving(true);
    const created = await onCreate(form.name, form.email, form.password);
    setIsSaving(false);
    if (created) onClose();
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
            aria-labelledby="create-account-title"
            aria-describedby="create-account-desc"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="w-full sm:max-w-md bg-[#141414] border border-[#262626] rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl"
          >
            <div className="flex flex-col items-center text-center mb-6">
              <div className="w-14 h-14 bg-yellow-400 rounded-2xl flex items-center justify-center mb-3">
                <UserPlus className="text-black w-7 h-7" aria-hidden="true" />
              </div>
              <h2 id="create-account-title" className="text-lg font-bold font-display">Criar conta</h2>
              <p id="create-account-desc" className="text-sm text-gray-400 mt-1">
                Para outra pessoa entrar com o login dela. Você continua logado na sua conta.
              </p>
            </div>

            <form className="space-y-4" onSubmit={handleSubmit} noValidate>
              <div>
                <label htmlFor="new-account-name" className={labelClass}>Nome</label>
                <input
                  id="new-account-name"
                  autoFocus
                  autoComplete="off"
                  className={inputClass}
                  placeholder="Como a pessoa quer ser chamada"
                  value={form.name}
                  onChange={e => updateField('name', e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="new-account-email" className={labelClass}>E-mail</label>
                <input
                  id="new-account-email"
                  type="email"
                  autoComplete="off"
                  className={inputClass}
                  placeholder="email@exemplo.com"
                  value={form.email}
                  onChange={e => updateField('email', e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="new-account-password" className={labelClass}>Senha</label>
                <input
                  id="new-account-password"
                  type="password"
                  autoComplete="new-password"
                  className={cn(inputClass)}
                  placeholder="Mínimo de 6 caracteres"
                  value={form.password}
                  onChange={e => updateField('password', e.target.value)}
                />
              </div>

              {error && <p role="alert" className="text-sm text-rose-400">{error}</p>}

              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="submit"
                  disabled={isSaving}
                  className="w-full min-h-[44px] flex items-center justify-center gap-2 bg-yellow-400 hover:bg-yellow-500 disabled:opacity-60 disabled:cursor-wait text-black font-bold py-3 rounded-xl transition-all active:scale-[0.98]"
                >
                  {isSaving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  Criar conta
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full min-h-[44px] text-gray-400 hover:text-white text-sm transition-colors rounded-xl"
                >
                  Cancelar
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
