import React, { useEffect, useState } from 'react';
import { UserPlus, Loader2 } from 'lucide-react';
import { useModal } from '../hooks/useModal';
import { ModalShell } from './ModalShell';

interface CreateAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Resolve true quando criou; o modal só fecha nesse caso */
  onCreate: (name: string, email: string, password: string) => Promise<boolean>;
}

const inputClass = "w-full min-h-[44px] bg-raised border border-line rounded-xl px-4 py-3 placeholder:text-gray-400 focus:outline-none focus:border-accent transition-colors";
const labelClass = "block text-xs font-semibold text-gray-300 mb-1.5";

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
    <ModalShell
      isOpen={isOpen}
      dialogRef={dialogRef}
      onClose={onClose}
      titleId="create-account-title"
      title="Criar conta"
      description="Para outra pessoa entrar com o login dela. Você continua logado na sua conta."
      descriptionId="create-account-desc"
      icon={UserPlus}
    >
      <form className="p-6 space-y-4" onSubmit={handleSubmit} noValidate>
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
            className={inputClass}
            placeholder="Mínimo de 6 caracteres"
            value={form.password}
            onChange={e => updateField('password', e.target.value)}
          />
        </div>

        {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}

        <div className="flex flex-col gap-2 pt-1">
          <button
            type="submit"
            disabled={isSaving}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 bg-accent-solid hover:bg-accent-solid-hover disabled:opacity-60 disabled:cursor-wait text-white font-bold py-3 rounded-xl transition-all active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {isSaving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            Criar conta
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[44px] text-gray-300 hover:text-white text-sm transition-colors rounded-xl"
          >
            Cancelar
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
