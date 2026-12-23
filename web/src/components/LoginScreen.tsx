import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Loader2, ScanFace } from 'lucide-react';
import { motion } from 'motion/react';
import { cn } from '../lib/utils';
import { ApiError, api, isMockApi } from '../lib/api';
import type { Passkey } from '../hooks/usePasskey';
import { Session } from '../types';
import { AppLogo } from './AppLogo';

interface LoginScreenProps {
  onAuthenticated: (session: Session, withPasskey: boolean) => void;
  passkey: Passkey;
}

const inputClass = "w-full bg-raised border border-edge rounded-xl px-4 py-3 placeholder:text-muted focus:outline-none focus:border-accent transition-colors";
const labelClass = "block text-xs font-medium text-muted uppercase tracking-wider mb-1.5 ml-1";

// Cadastro não é público (só quem já está logado cria conta nova, em Mais → Criar conta).
export function LoginScreen({ onAuthenticated, passkey }: LoginScreenProps) {
  const [form, setForm] = useState({ email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Preenchido no modo offline e quando a API está em modo demonstração
  const [demoCredentials, setDemoCredentials] = useState<{ email: string; password: string } | null>(null);

  // Quem ativou a biometria neste aparelho vê primeiro ela; a senha continua a um toque
  const [prefersPassword, setPrefersPassword] = useState(false);
  const canUsePasskey = passkey.available && !!passkey.mark;
  const showPasskey = canUsePasskey && !prefersPassword;
  const switchTo = (password: boolean) => {
    setPrefersPassword(password);
    setError('');
  };

  useEffect(() => {
    api.getDemoCredentials().then(setDemoCredentials);
  }, []);

  const updateField = (field: keyof typeof form, value: string) => {
    setForm(prev => ({ ...prev, [field]: value }));
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.email.trim()) return setError('Informe seu e-mail.');
    if (!form.password) return setError('Informe sua senha.');

    setIsSubmitting(true);
    try {
      const session = await api.login(form.email, form.password);
      onAuthenticated(session, false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível entrar.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const enterWithPasskey = async () => {
    setError('');
    setIsSubmitting(true);
    try {
      onAuthenticated(await passkey.enter(), true);
    } catch (err) {
      // 401: a chave foi removida da conta, então o botão deixa de fazer sentido neste aparelho
      if (err instanceof ApiError && err.status === 401) passkey.remember(null);
      setError(err instanceof Error ? err.message : 'Não foi possível entrar.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center p-4 font-sans text-ink">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md bg-surface border border-line rounded-2xl p-8 shadow-2xl"
      >
        <div className="flex flex-col items-center mb-8">
          <AppLogo className="w-20 h-20 mb-4 rounded-[18px] shadow-lift" />
          <h1 className="text-2xl font-bold tracking-tighter font-display uppercase">Portal de Gastos</h1>
          <p className="text-muted text-sm mt-2">Controle Financeiro Pessoal</p>
        </div>

        {demoCredentials && !showPasskey && (
          <div className="mb-6 p-3 rounded-xl border border-info/30 bg-info/5 text-xs text-soft">
            <p className="font-bold text-info mb-1">
              {isMockApi ? 'Modo offline (sem API)' : 'Modo demonstração (sem MySQL)'}
            </p>
            <p>
              {isMockApi
                ? 'Os dados ficam só neste navegador. '
                : 'Os dados ficam na memória da API e somem quando ela é desligada. '}
              Use <strong className="text-ink">{demoCredentials.email}</strong> /{' '}
              <strong className="text-ink">{demoCredentials.password}</strong>.
            </p>
            <button
              type="button"
              onClick={() => {
                setForm({ email: demoCredentials.email, password: demoCredentials.password });
                setError('');
              }}
              className="mt-1 min-h-[44px] text-info font-bold underline underline-offset-2"
            >
              Preencher com o usuário de teste
            </button>
          </div>
        )}

        {showPasskey && (
          <div className="text-center">
            <p className="text-lg font-semibold">Olá, {passkey.mark?.name}!</p>
            {error && <p role="alert" className="mt-3 text-sm text-bad">{error}</p>}
            <button
              type="button"
              onClick={enterWithPasskey}
              disabled={isSubmitting}
              className="mt-5 w-full min-h-[56px] flex items-center justify-center gap-2.5 bg-accent-solid hover:bg-accent-solid-hover disabled:opacity-60 disabled:cursor-wait text-on-accent font-bold rounded-2xl transition-all active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {isSubmitting ? <Loader2 className="w-6 h-6 animate-spin" aria-hidden="true" /> : <ScanFace className="w-6 h-6" aria-hidden="true" />}
              Entrar com {passkey.device.method}
            </button>
            <button
              type="button"
              onClick={() => switchTo(true)}
              disabled={isSubmitting}
              className="mt-2 w-full min-h-[44px] text-sm text-soft hover:text-ink rounded-xl transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Usar e-mail e senha
            </button>
          </div>
        )}

        {!showPasskey && <form className="space-y-4" onSubmit={handleSubmit} noValidate>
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
                autoComplete="current-password"
                className={cn(inputClass, "pr-12")}
                placeholder="••••••••"
                value={form.password}
                onChange={e => updateField('password', e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShowPassword(s => !s)}
                aria-label={showPassword ? 'Esconder senha' : 'Mostrar senha'}
                className="absolute right-0.5 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center text-muted hover:text-ink rounded-lg"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && <p role="alert" className="text-sm text-bad">{error}</p>}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full flex items-center justify-center gap-2 bg-accent-solid hover:bg-accent-solid-hover disabled:opacity-60 disabled:cursor-wait text-on-accent font-bold py-3 rounded-xl transition-all transform active:scale-[0.98] mt-2"
          >
            {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            Entrar no Portal
          </button>
          {canUsePasskey && (
            <button
              type="button"
              onClick={() => switchTo(false)}
              className="w-full min-h-[44px] flex items-center justify-center gap-2 text-sm text-soft hover:text-ink rounded-xl transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <ScanFace className="w-4 h-4" aria-hidden="true" />
              Voltar para {passkey.device.method}
            </button>
          )}
        </form>}
      </motion.div>
    </div>
  );
}
