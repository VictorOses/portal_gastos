import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Loader2, ShieldCheck, Trash2, UserPlus, Users } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { cn } from '../lib/utils';
import { useModal } from '../hooks/useModal';
import { ManagedUser } from '../types';
import { ModalShell } from './ModalShell';

interface UsersModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Quem está logado: não pode excluir a si mesmo */
  currentUserId: string;
  /** Troca a senha de quem está logado (abre o modal de Alterar senha) */
  onChangeOwnPassword: () => void;
}

type View =
  | { kind: 'list' }
  | { kind: 'create' }
  | { kind: 'reset'; user: ManagedUser; password?: string }
  | { kind: 'delete'; user: ManagedUser };

const inputClass = "w-full min-h-[44px] bg-raised border border-line rounded-xl px-4 py-3 placeholder:text-gray-400 focus:outline-none focus:border-accent transition-colors";
const labelClass = "block text-xs font-semibold text-gray-300 mb-1.5";
const primaryButton = "w-full min-h-[44px] flex items-center justify-center gap-2 bg-accent-solid hover:bg-accent-solid-hover disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold py-3 rounded-xl transition-all active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";
const secondaryButton = "w-full min-h-[44px] text-gray-300 hover:text-white text-sm transition-colors rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70";

/** Administração de contas (só administrador): lista, cria, redefine a senha e exclui. A API confere o perfil em cada ação. */
export function UsersModal({ isOpen, onClose, currentUserId, onChangeOwnPassword }: UsersModalProps) {
  const dialogRef = useModal<HTMLDivElement>(isOpen, onClose);
  const [view, setView] = useState<View>({ kind: 'list' });
  const [users, setUsers] = useState<ManagedUser[] | null>(null);
  const [loadError, setLoadError] = useState('');

  const load = useCallback(async () => {
    setLoadError('');
    try {
      setUsers(await api.listUsers());
    } catch (e) {
      setUsers([]);
      setLoadError(e instanceof Error ? e.message : 'Não foi possível carregar os usuários.');
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setView({ kind: 'list' });
    setUsers(null);
    void load();
  }, [isOpen, load]);

  const title = view.kind === 'create' ? 'Novo usuário'
    : view.kind === 'reset' ? 'Redefinir senha'
    : view.kind === 'delete' ? 'Excluir usuário'
    : 'Usuários';

  return (
    <ModalShell
      isOpen={isOpen}
      dialogRef={dialogRef}
      onClose={onClose}
      titleId="users-title"
      title={title}
      description={view.kind === 'list' ? 'Só administradores veem esta tela.' : undefined}
      descriptionId={view.kind === 'list' ? 'users-desc' : undefined}
      icon={Users}
    >
      <div className="p-6">
        {view.kind === 'list' && (
          <UserList
            users={users}
            loadError={loadError}
            currentUserId={currentUserId}
            onChangeOwnPassword={onChangeOwnPassword}
            onRetry={() => void load()}
            onCreate={() => setView({ kind: 'create' })}
            onReset={user => setView({ kind: 'reset', user })}
            onDelete={user => setView({ kind: 'delete', user })}
          />
        )}
        {view.kind === 'create' && (
          <CreateUserForm
            onCancel={() => setView({ kind: 'list' })}
            onCreated={async () => { setView({ kind: 'list' }); await load(); }}
          />
        )}
        {view.kind === 'reset' && (
          <ResetPassword
            user={view.user}
            password={view.password}
            onGenerated={password => setView({ kind: 'reset', user: view.user, password })}
            onDone={() => setView({ kind: 'list' })}
          />
        )}
        {view.kind === 'delete' && (
          <DeleteUser
            user={view.user}
            onCancel={() => setView({ kind: 'list' })}
            onDeleted={async () => { setView({ kind: 'list' }); await load(); }}
          />
        )}
      </div>
    </ModalShell>
  );
}

function UserList({ users, loadError, currentUserId, onChangeOwnPassword, onRetry, onCreate, onReset, onDelete }: {
  users: ManagedUser[] | null;
  loadError: string;
  currentUserId: string;
  onChangeOwnPassword: () => void;
  onRetry: () => void;
  onCreate: () => void;
  onReset: (user: ManagedUser) => void;
  onDelete: (user: ManagedUser) => void;
}) {
  return (
    <div className="space-y-4">
      <button type="button" onClick={onCreate} className={primaryButton}>
        <UserPlus className="w-4 h-4" aria-hidden="true" />
        Novo usuário
      </button>

      {users === null && (
        <p className="flex items-center justify-center gap-2 text-sm text-gray-400 py-6" role="status">
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Carregando usuários…
        </p>
      )}

      {loadError && (
        <div role="alert" className="text-sm text-rose-300 border border-rose-500/30 bg-rose-500/10 rounded-xl px-3 py-2">
          {loadError}{' '}
          <button type="button" onClick={onRetry} className="font-bold underline underline-offset-2">Tentar de novo</button>
        </div>
      )}

      {users !== null && !loadError && (
        <>
          <p className="text-xs text-gray-400">{users.length} {users.length === 1 ? 'usuário cadastrado' : 'usuários cadastrados'}</p>
          <ul className="space-y-2">
            {users.map(u => {
              const isSelf = u.id === currentUserId;
              return (
                <li key={u.id} className="bg-canvas border border-line rounded-2xl p-3.5 space-y-3">
                  <div className="flex items-center gap-3">
                    <div aria-hidden="true" className="w-10 h-10 shrink-0 rounded-full bg-indigo-500/15 text-indigo-200 font-bold flex items-center justify-center">
                      {u.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-bold break-words">
                        {u.name}
                        {u.isAdmin && (
                          <span className="ml-2 inline-flex items-center gap-1 align-middle text-[11px] font-bold text-emerald-300 bg-emerald-400/10 rounded-full px-2 py-0.5">
                            <ShieldCheck className="w-3 h-3" aria-hidden="true" /> admin
                          </span>
                        )}
                        {isSelf && <span className="ml-2 text-[11px] font-bold text-gray-400">você</span>}
                      </p>
                      <p className="text-xs text-gray-400 break-all">{u.email} · desde {new Date(u.createdAt).toLocaleDateString('pt-BR')}</p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    {/* Na própria linha a ação é trocar a SUA senha (pede a atual); nas dos outros, redefinir */}
                    <button
                      type="button"
                      onClick={() => (isSelf ? onChangeOwnPassword() : onReset(u))}
                      className="flex-1 min-h-[44px] rounded-xl border border-accent/60 text-sm font-bold text-accent-soft hover:bg-accent/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
                    >
                      {isSelf ? 'Alterar minha senha' : 'Redefinir senha'}
                    </button>
                    {/* Administradores (e a própria conta) não são excluídos por aqui: a API também recusa */}
                    {!u.isAdmin && !isSelf && (
                      <button
                        type="button"
                        onClick={() => onDelete(u)}
                        className="flex-1 min-h-[44px] rounded-xl border border-line bg-raised text-sm font-bold text-rose-300 hover:bg-rose-500/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/70"
                      >
                        Excluir
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-gray-400">Administradores não podem ser excluídos por aqui, nem a sua própria conta.</p>
        </>
      )}
    </div>
  );
}

function CreateUserForm({ onCancel, onCreated }: { onCancel: () => void; onCreated: () => Promise<void> }) {
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [isAdmin, setIsAdmin] = useState(false);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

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
    try {
      await api.register(form.name, form.email, form.password, isAdmin);
      toast.success(`Conta de ${form.name.trim().split(' ')[0]} criada.`, { description: 'Agora é só ela entrar com o login dela.' });
      await onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível criar a conta.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form className="space-y-4" onSubmit={handleSubmit} noValidate>
      <p className="text-xs text-gray-400">Só administradores criam contas. Não há cadastro público.</p>
      <div>
        <label htmlFor="new-user-name" className={labelClass}>Nome</label>
        <input id="new-user-name" autoFocus autoComplete="off" className={inputClass} placeholder="Como a pessoa quer ser chamada"
          value={form.name} onChange={e => updateField('name', e.target.value)} />
      </div>
      <div>
        <label htmlFor="new-user-email" className={labelClass}>E-mail</label>
        <input id="new-user-email" type="email" autoComplete="off" className={inputClass} placeholder="email@exemplo.com"
          value={form.email} onChange={e => updateField('email', e.target.value)} />
      </div>
      <div>
        <label htmlFor="new-user-password" className={labelClass}>Senha inicial</label>
        <input id="new-user-password" type="password" autoComplete="new-password" className={inputClass} placeholder="Mínimo de 6 caracteres"
          value={form.password} onChange={e => updateField('password', e.target.value)} />
      </div>

      <fieldset>
        <legend className={labelClass}>Perfil</legend>
        <div className="grid grid-cols-2 gap-2">
          {([
            { value: false, label: 'Usuário', hint: 'Usa só os próprios dados' },
            { value: true, label: 'Administrador', hint: 'Também gerencia usuários' },
          ] as const).map(option => (
            <label
              key={option.label}
              className={cn(
                "min-h-[44px] flex flex-col justify-center rounded-xl border px-3 py-2 cursor-pointer transition-colors focus-within:ring-2 focus-within:ring-accent/70",
                isAdmin === option.value ? "border-accent bg-accent/10" : "border-line bg-raised hover:border-zinc-600",
              )}
            >
              <input
                type="radio"
                name="new-user-role"
                className="sr-only"
                checked={isAdmin === option.value}
                onChange={() => setIsAdmin(option.value)}
              />
              <span className="text-sm font-bold">{option.label}</span>
              <span className="text-[11px] text-gray-400">{option.hint}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}

      <div className="flex flex-col gap-2 pt-1">
        <button type="submit" disabled={isSaving} className={primaryButton}>
          {isSaving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          Criar usuário
        </button>
        <button type="button" onClick={onCancel} className={secondaryButton}>Cancelar</button>
      </div>
    </form>
  );
}

function ResetPassword({ user, password, onGenerated, onDone }: {
  user: ManagedUser;
  password?: string;
  onGenerated: (password: string) => void;
  onDone: () => void;
}) {
  const [isWorking, setIsWorking] = useState(false);
  const [copied, setCopied] = useState(false);

  const generate = async () => {
    if (isWorking) return;
    setIsWorking(true);
    try {
      onGenerated(await api.resetUserPassword(user.id));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível redefinir a senha.');
    } finally {
      setIsWorking(false);
    }
  };

  const copy = async () => {
    if (!password) return;
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error('Não foi possível copiar. Selecione a senha e copie manualmente.');
    }
  };

  if (password) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-emerald-300" role="status">Senha de {user.name} redefinida. Passe esta senha para a pessoa:</p>
        <div className="flex items-center gap-2 bg-canvas border border-line rounded-xl pl-4 pr-1.5 py-1.5">
          <code className="flex-1 min-w-0 break-all text-lg font-bold tracking-wide select-all">{password}</code>
          <button type="button" onClick={() => void copy()}
            className="min-h-[44px] px-3 rounded-lg bg-raised hover:bg-zinc-700 text-sm font-bold flex items-center gap-1.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70">
            {copied ? <Check className="w-4 h-4" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
            {copied ? 'Copiado' : 'Copiar'}
          </button>
        </div>
        <p className="text-sm text-amber-200 bg-amber-400/10 border border-amber-400/30 rounded-xl px-3 py-2">
          Ela <b>não será mostrada de novo</b>. Peça para a pessoa trocar em <b>Alterar senha</b> no primeiro acesso.
        </p>
        <button type="button" onClick={onDone} className={primaryButton}>Concluir</button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-300"><b>{user.name}</b> · <span className="break-all">{user.email}</span></p>
      <p className="text-sm text-amber-200 bg-amber-400/10 border border-amber-400/30 rounded-xl px-3 py-2">
        A senha atual deixa de valer. O app gera uma senha temporária e mostra <b>uma única vez</b>. Quem já está logado continua logado até a sessão expirar (24 h).
      </p>
      <div className="flex flex-col gap-2">
        <button type="button" onClick={() => void generate()} disabled={isWorking} className={primaryButton}>
          {isWorking && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          Gerar nova senha
        </button>
        <button type="button" onClick={onDone} className={secondaryButton}>Cancelar</button>
      </div>
    </div>
  );
}

function DeleteUser({ user, onCancel, onDeleted }: { user: ManagedUser; onCancel: () => void; onDeleted: () => Promise<void> }) {
  const [typed, setTyped] = useState('');
  const [isWorking, setIsWorking] = useState(false);
  const matches = typed.trim().toLowerCase() === user.email.toLowerCase();

  const remove = async () => {
    if (!matches || isWorking) return;
    setIsWorking(true);
    try {
      await api.deleteUser(user.id);
      toast.success(`Usuário ${user.name} excluído.`);
      await onDeleted();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível excluir o usuário.');
    } finally {
      setIsWorking(false);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-300"><b>{user.name}</b> · <span className="break-all">{user.email}</span></p>
      <p role="alert" className="text-sm text-rose-200 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
        <b>Não dá para desfazer.</b> Apaga também todos os dados da pessoa: meses, lançamentos, cartões, tags, compras detectadas e a chave do atalho. Se precisar guardar algo, peça um backup antes.
      </p>
      <div>
        <label htmlFor="delete-user-confirm" className={labelClass}>Para confirmar, digite o e-mail: <b className="break-all">{user.email}</b></label>
        <input id="delete-user-confirm" autoFocus autoComplete="off" className={inputClass} placeholder="e-mail do usuário"
          value={typed} onChange={e => setTyped(e.target.value)} />
      </div>
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={() => void remove()}
          disabled={!matches || isWorking}
          className="w-full min-h-[44px] flex items-center justify-center gap-2 bg-rose-600 hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold py-3 rounded-xl transition-all active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
        >
          {isWorking ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Trash2 className="w-4 h-4" aria-hidden="true" />}
          Excluir definitivamente
        </button>
        <button type="button" onClick={onCancel} className={secondaryButton}>Cancelar</button>
      </div>
    </div>
  );
}
