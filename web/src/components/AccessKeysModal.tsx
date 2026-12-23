import React, { useEffect, useState } from 'react';
import { Loader2, Monitor, ScanFace, Smartphone, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useModal } from '../hooks/useModal';
import type { Passkey } from '../hooks/usePasskey';
import { api } from '../lib/api';
import { AccessKey, User } from '../types';
import { ModalShell } from './ModalShell';

interface AccessKeysModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User;
  passkey: Passkey;
}

const PHONES = ['iPhone', 'iPad', 'Android'];

const when = (iso: string) => {
  const date = new Date(iso);
  return date.toDateString() === new Date().toDateString() ? 'hoje' : `em ${date.toLocaleDateString('pt-BR')}`;
};

const errorMessage = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);

/** Mais → Entrar sem senha: aparelhos que entram com a biometria. Ativar pede a senha; quem decide é a API. */
export function AccessKeysModal({ isOpen, onClose, user, passkey }: AccessKeysModalProps) {
  const { available, device, mark, remember } = passkey;
  const [keys, setKeys] = useState<AccessKey[] | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const dialogRef = useModal<HTMLDivElement>(isOpen, onClose);

  const mine = mark?.userId === user.id ? mark : null;

  const refresh = async () => {
    try {
      const list = await api.getAccessKeys();
      setKeys(list);
      // Removido por outro aparelho: a tela de entrada daqui não pode continuar oferecendo
      if (mine && (mine.credential ? !list.some(k => k.credential === mine.credential) : list.length === 0)) remember(null);
    } catch (e) {
      setKeys([]);
      setError(errorMessage(e, 'Não foi possível carregar os aparelhos.'));
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setKeys(null);
    setRemoving(null);
    setPassword('');
    setError('');
    void refresh();
  }, [isOpen]);

  const enable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    if (!password) return setError('Informe sua senha.');
    setIsSaving(true);
    setError('');
    try {
      await passkey.enable(user, password);
      setPassword('');
      toast.success('Pronto, ativado!', { description: 'Na próxima vez, é só um toque.' });
      setKeys(await api.getAccessKeys());
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível ativar.'));
    } finally {
      setIsSaving(false);
    }
  };

  const remove = async (key: AccessKey) => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      await api.removeAccessKey(key.id);
      if (key.credential === mine?.credential) remember(null);
      setKeys(prev => (prev ?? []).filter(k => k.id !== key.id));
      setRemoving(null);
      toast.success('Aparelho removido', { description: 'Nele, agora só se entra com a senha.' });
    } catch (err) {
      toast.error(errorMessage(err, 'Não foi possível remover.'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <ModalShell
      isOpen={isOpen}
      dialogRef={dialogRef}
      onClose={onClose}
      titleId="access-keys-title"
      title="Entrar sem senha"
      description={keys?.length ? 'Aparelhos que entram só com a biometria.' : 'Use a biometria do aparelho no lugar da senha.'}
      descriptionId="access-keys-desc"
      icon={ScanFace}
    >
      <div className="p-6 space-y-5" style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}>
        {!keys && <p role="status" className="flex items-center gap-2 text-sm text-muted"><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />Carregando…</p>}

        {!!keys?.length && (
          <ul className="rounded-2xl border border-line divide-y divide-line">
            {keys.map(key => {
              const Icon = PHONES.includes(key.device) ? Smartphone : Monitor;
              return (
                <li key={key.id} className="p-3">
                  <div className="flex items-center gap-3">
                    <Icon className="w-5 h-5 ml-1 text-accent shrink-0" aria-hidden="true" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold">
                        {key.device}
                        {key.credential === mine?.credential && <span className="font-normal text-muted"> · este aparelho</span>}
                      </p>
                      <p className="text-xs text-muted mt-0.5">{key.lastUsedAt ? `Usado ${when(key.lastUsedAt)}` : `Ativado ${when(key.createdAt)}`}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setRemoving(removing === key.id ? null : key.id)}
                      aria-label={`Remover ${key.device}`}
                      aria-expanded={removing === key.id}
                      className="w-11 h-11 flex items-center justify-center rounded-xl text-muted hover:text-bad hover:bg-bad/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                  {removing === key.id && (
                    <div className="mt-2 p-3 rounded-xl bg-raised">
                      <p className="text-sm text-soft">Remover este aparelho? Para entrar nele, será preciso usar a senha.</p>
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        <button type="button" onClick={() => setRemoving(null)} className="min-h-[44px] rounded-xl border border-edge text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">Manter</button>
                        <button type="button" onClick={() => remove(key)} disabled={isSaving} className="min-h-[44px] rounded-xl border border-bad/50 text-bad text-sm font-semibold disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">Remover</button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {keys && !mine && available && (
          <form onSubmit={enable} noValidate>
            <label htmlFor="access-key-password" className="block text-sm font-semibold">Ativar neste aparelho</label>
            <p id="access-key-hint" className="text-xs text-muted mt-1 mb-2">Confirme sua senha uma vez, para ter certeza de que é você.</p>
            <input
              id="access-key-password"
              type="password"
              autoComplete="current-password"
              placeholder="Sua senha"
              value={password}
              aria-describedby="access-key-hint"
              aria-invalid={!!error}
              onChange={e => {
                setPassword(e.target.value);
                setError('');
              }}
              className="w-full min-h-[44px] bg-canvas border border-edge rounded-xl px-4 py-3 placeholder:text-muted focus:outline-none focus:border-accent transition-colors"
            />
            <button
              type="submit"
              disabled={isSaving}
              className="mt-3 w-full min-h-[48px] flex items-center justify-center gap-2 bg-accent-solid hover:bg-accent-solid-hover disabled:opacity-60 disabled:cursor-wait text-on-accent font-bold rounded-xl transition-all active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {isSaving ? <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" /> : <ScanFace className="w-5 h-5" aria-hidden="true" />}
              Ativar {device.method}
            </button>
          </form>
        )}
        {keys && !mine && !available && (
          <p className="text-sm text-soft">Este aparelho não tem biometria nem PIN disponível para o navegador.</p>
        )}
        {error && <p role="alert" className="text-sm text-bad">{error}</p>}

        <p className="text-xs text-muted leading-relaxed">O Portal não recebe nem guarda o seu rosto. Quem confere é o aparelho, e ele só avisa que é você.</p>
      </div>
    </ModalShell>
  );
}
