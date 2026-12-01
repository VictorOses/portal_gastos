import React, { useEffect, useRef, useState } from 'react';
import { KeyRound, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { cn } from '../lib/utils';
import { useModal } from '../hooks/useModal';
import { ModalShell } from './ModalShell';

interface ChangePasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type Campo = 'senhaAtual' | 'novaSenha' | 'confirmacao';
type Valores = Record<Campo, string>;
type Erros = Partial<Record<Campo, string>>;

const ORDEM_CAMPOS: Campo[] = ['senhaAtual', 'novaSenha', 'confirmacao'];
const MINIMO_SENHA = 8; // regra real do backend

const inputClass = "w-full min-h-[44px] bg-canvas border border-line rounded-xl px-4 py-3 placeholder:text-gray-400 focus:outline-none focus:border-accent transition-colors";
const labelClass = "block text-xs font-semibold text-gray-300 mb-1.5";

const NIVEIS_FORCA = [
  { rotulo: 'Fraca', texto: 'text-rose-300', barra: 'bg-rose-400' },
  { rotulo: 'Média', texto: 'text-amber-300', barra: 'bg-amber-400' },
  { rotulo: 'Forte', texto: 'text-emerald-300', barra: 'bg-emerald-400' },
] as const;

/**
 * Medidor só visual (não bloqueia o envio): comprimento + variedade de tipos de caractere.
 * Devolve o índice em NIVEIS_FORCA (0 = fraca, 1 = média, 2 = forte).
 */
function nivelForca(senha: string): number {
  const tipos = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(regex => regex.test(senha)).length;
  const pontosComprimento = senha.length >= 12 ? 2 : senha.length >= 8 ? 1 : 0;
  const pontosVariedade = tipos >= 3 ? 2 : tipos === 2 ? 1 : 0;
  const pontos = pontosComprimento + pontosVariedade;
  return pontos >= 4 ? 2 : pontos >= 2 ? 1 : 0;
}

function validarCampos(valores: Valores): Erros {
  const erros: Erros = {};
  if (!valores.senhaAtual) erros.senhaAtual = 'Informe a senha atual.';
  if (valores.novaSenha.length < MINIMO_SENHA) erros.novaSenha = `A nova senha deve ter pelo menos ${MINIMO_SENHA} caracteres.`;
  else if (valores.novaSenha === valores.senhaAtual) erros.novaSenha = 'A nova senha deve ser diferente da atual.';
  if (valores.confirmacao !== valores.novaSenha) erros.confirmacao = 'As senhas não coincidem.';
  return erros;
}

const VAZIO: Valores = { senhaAtual: '', novaSenha: '', confirmacao: '' };

/** Troca a senha da sessão atual. Só o backend decide a senha atual; aqui é validação de formulário. */
export function ChangePasswordModal({ isOpen, onClose }: ChangePasswordModalProps) {
  const [valores, setValores] = useState<Valores>(VAZIO);
  const [erros, setErros] = useState<Erros>({});
  const [isSaving, setIsSaving] = useState(false);

  const dialogRef = useModal<HTMLDivElement>(isOpen, onClose);
  const inputRefs = {
    senhaAtual: useRef<HTMLInputElement>(null),
    novaSenha: useRef<HTMLInputElement>(null),
    confirmacao: useRef<HTMLInputElement>(null),
  };

  useEffect(() => {
    if (isOpen) {
      setValores(VAZIO);
      setErros({});
    }
  }, [isOpen]);

  const atualizarCampo = (campo: Campo, valor: string) => {
    setValores(prev => ({ ...prev, [campo]: valor }));
    setErros(prev => ({ ...prev, [campo]: undefined }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const novosErros = validarCampos(valores);
    setErros(novosErros);
    const primeiroComErro = ORDEM_CAMPOS.find(campo => novosErros[campo]);
    if (primeiroComErro) {
      inputRefs[primeiroComErro].current?.focus();
      return;
    }

    setIsSaving(true);
    try {
      await api.alterarSenha(valores.senhaAtual, valores.novaSenha);
      toast.success('Senha alterada!', { description: 'Use a nova senha no próximo login.' });
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível alterar a senha.');
    } finally {
      setIsSaving(false);
    }
  };

  const forca = nivelForca(valores.novaSenha);
  const nivelAtual = NIVEIS_FORCA[forca];

  const descreverCampo = (campo: Campo, extra?: string) =>
    [erros[campo] ? `${campo}-erro` : null, extra].filter(Boolean).join(' ') || undefined;

  return (
    <ModalShell
      isOpen={isOpen}
      dialogRef={dialogRef}
      onClose={onClose}
      titleId="change-password-title"
      title="Alterar senha"
      description="Sua sessão continua aberta depois da troca."
      descriptionId="change-password-desc"
      icon={KeyRound}
    >
      <form className="p-6 space-y-4" onSubmit={handleSubmit} noValidate>
        <div>
          <label htmlFor="change-password-current" className={labelClass}>Senha atual</label>
          <input
            id="change-password-current"
            ref={inputRefs.senhaAtual}
            type="password"
            autoComplete="current-password"
            autoFocus
            aria-invalid={!!erros.senhaAtual}
            aria-describedby={descreverCampo('senhaAtual')}
            className={inputClass}
            value={valores.senhaAtual}
            onChange={e => atualizarCampo('senhaAtual', e.target.value)}
          />
          {erros.senhaAtual && (
            <p id="senhaAtual-erro" role="alert" className="text-sm text-rose-300 mt-1.5">{erros.senhaAtual}</p>
          )}
        </div>

        <div>
          <label htmlFor="change-password-new" className={labelClass}>Nova senha</label>
          <input
            id="change-password-new"
            ref={inputRefs.novaSenha}
            type="password"
            autoComplete="new-password"
            aria-invalid={!!erros.novaSenha}
            aria-describedby={descreverCampo('novaSenha', 'change-password-new-hint')}
            className={inputClass}
            value={valores.novaSenha}
            onChange={e => atualizarCampo('novaSenha', e.target.value)}
          />
          {valores.novaSenha ? (
            <div className="mt-2" aria-live="polite">
              <div className="flex gap-1.5" aria-hidden="true">
                {NIVEIS_FORCA.map((nivel, i) => (
                  <span
                    key={nivel.rotulo}
                    className={cn("h-1.5 flex-1 rounded-full transition-colors", i <= forca ? nivel.barra : "bg-line")}
                  />
                ))}
              </div>
              <p className={cn("text-xs font-semibold mt-1.5", nivelAtual.texto)}>
                Força da senha: {nivelAtual.rotulo}
              </p>
            </div>
          ) : null}
          <p id="change-password-new-hint" className="text-xs text-gray-400 mt-1.5">
            Mínimo de {MINIMO_SENHA} caracteres. Misture letras maiúsculas e minúsculas, números e símbolos para uma senha mais forte.
          </p>
          {erros.novaSenha && (
            <p id="novaSenha-erro" role="alert" className="text-sm text-rose-300 mt-1.5">{erros.novaSenha}</p>
          )}
        </div>

        <div>
          <label htmlFor="change-password-confirm" className={labelClass}>Confirmar nova senha</label>
          <input
            id="change-password-confirm"
            ref={inputRefs.confirmacao}
            type="password"
            autoComplete="new-password"
            aria-invalid={!!erros.confirmacao}
            aria-describedby={descreverCampo('confirmacao')}
            className={inputClass}
            value={valores.confirmacao}
            onChange={e => atualizarCampo('confirmacao', e.target.value)}
          />
          {erros.confirmacao && (
            <p id="confirmacao-erro" role="alert" className="text-sm text-rose-300 mt-1.5">{erros.confirmacao}</p>
          )}
        </div>

        <div className="flex flex-col gap-2 pt-1">
          <button
            type="submit"
            disabled={isSaving}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 bg-accent-solid hover:bg-accent-solid-hover disabled:opacity-60 disabled:cursor-wait text-white font-bold py-3 rounded-xl transition-all active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {isSaving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            {isSaving ? 'Salvando…' : 'Alterar senha'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[44px] text-gray-300 hover:text-white text-sm transition-colors rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            Cancelar
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
