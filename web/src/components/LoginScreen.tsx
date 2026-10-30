import React, { useEffect, useState } from 'react';
import { Wallet, Eye, EyeOff, Loader2 } from 'lucide-react';
import { motion } from 'motion/react';
import { cn } from '../lib/utils';
import { api, isMockApi } from '../lib/api';
import { Session } from '../types';

interface LoginScreenProps {
  onAuthenticated: (session: Session) => void;
}

type Mode = 'login' | 'register';

const inputClass = "w-full bg-[#1a1a1a] border border-[#262626] rounded-xl px-4 py-3 placeholder:text-gray-500 focus:outline-none focus:border-yellow-400 transition-colors";
const labelClass = "block text-xs font-medium text-gray-400 uppercase tracking-wider mb-1.5 ml-1";

export function LoginScreen({ onAuthenticated }: LoginScreenProps) {
  const [mode, setMode] = useState<Mode>('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Preenchido no modo offline e quando a API está em modo demonstração
  const [demoCredentials, setDemoCredentials] = useState<{ email: string; password: string } | null>(null);

  useEffect(() => {
    api.getDemoCredentials().then(setDemoCredentials);
  }, []);

  const updateField = (field: keyof typeof form, value: string) => {
    setForm(prev => ({ ...prev, [field]: value }));
    setError('');
  };

  const switchMode = (next: Mode) => {
    setMode(next);
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'register' && !form.name.trim()) return setError('Informe seu nome.');
    if (!form.email.trim()) return setError('Informe seu e-mail.');
    if (mode === 'register' && form.password.length < 6) return setError('A senha deve ter pelo menos 6 caracteres.');
    if (!form.password) return setError('Informe sua senha.');

    setIsSubmitting(true);
    try {
      const session = mode === 'login'
        ? await api.login(form.email, form.password)
        : await api.register(form.name, form.email, form.password);
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível entrar.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center p-4 font-sans text-white">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md bg-[#141414] border border-[#262626] rounded-2xl p-8 shadow-2xl"
      >
        <div className="flex flex-col items-center mb-8">
          <div className="w-16 h-16 bg-yellow-400 rounded-2xl flex items-center justify-center mb-4 shadow-[0_0_20px_rgba(250,204,21,0.3)]">
            <Wallet className="text-black w-8 h-8" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold tracking-tighter font-display uppercase">Portal de Gastos</h1>
          <p className="text-gray-400 text-[11px] font-bold uppercase tracking-[0.2em] mt-2">Controle Financeiro Pessoal</p>
        </div>

        {demoCredentials && (
          <div className="mb-6 p-3 rounded-xl border border-sky-400/30 bg-sky-400/5 text-xs text-gray-300">
            <p className="font-bold text-sky-300 mb-1">
              {isMockApi ? 'Modo offline (sem API)' : 'Modo demonstração (sem MySQL)'}
            </p>
            <p>
              {isMockApi
                ? 'Os dados ficam só neste navegador. '
                : 'Os dados ficam na memória da API e somem quando ela é desligada. '}
              Use <strong className="text-white">{demoCredentials.email}</strong> /{' '}
              <strong className="text-white">{demoCredentials.password}</strong> ou crie uma conta.
            </p>
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setForm({ name: '', email: demoCredentials.email, password: demoCredentials.password });
                setError('');
              }}
              className="mt-2 text-sky-300 hover:text-sky-200 font-bold underline underline-offset-2"
            >
              Preencher com o usuário de teste
            </button>
          </div>
        )}

        <div role="tablist" aria-label="Acesso" className="grid grid-cols-2 bg-[#0a0a0a] border border-[#262626] rounded-xl p-1 mb-6">
          {(['login', 'register'] as const).map(m => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => switchMode(m)}
              className={cn(
                "py-2 rounded-lg text-sm font-bold transition-colors",
                mode === m ? "bg-yellow-400 text-black" : "text-gray-400 hover:text-white"
              )}
            >
              {m === 'login' ? 'Entrar' : 'Criar conta'}
            </button>
          ))}
        </div>

        <form className="space-y-4" onSubmit={handleSubmit} noValidate>
          {mode === 'register' && (
            <div>
              <label htmlFor="auth-name" className={labelClass}>Nome</label>
              <input
                id="auth-name"
                autoComplete="name"
                className={inputClass}
                placeholder="Como quer ser chamado"
                value={form.name}
                onChange={e => updateField('name', e.target.value)}
              />
            </div>
          )}
          <div>
            <label htmlFor="auth-email" className={labelClass}>E-mail</label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              className={inputClass}
              placeholder="seu@email.com"
              value={form.email}
              onChange={e => updateField('email', e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="auth-password" className={labelClass}>Senha</label>
            <div className="relative">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                className={cn(inputClass, "pr-12")}
                placeholder={mode === 'register' ? 'Mínimo de 6 caracteres' : '••••••••'}
                value={form.password}
                onChange={e => updateField('password', e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShowPassword(s => !s)}
                aria-label={showPassword ? 'Esconder senha' : 'Mostrar senha'}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-gray-400 hover:text-white rounded-lg"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && <p role="alert" className="text-sm text-rose-400">{error}</p>}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full flex items-center justify-center gap-2 bg-yellow-400 hover:bg-yellow-500 disabled:opacity-60 disabled:cursor-wait text-black font-bold py-3 rounded-xl transition-all transform active:scale-[0.98] mt-2"
          >
            {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            {mode === 'login' ? 'Entrar no Portal' : 'Criar minha conta'}
          </button>
        </form>
      </motion.div>
    </div>
  );
}
