import { useState } from 'react';
import { Loader2, ScanFace } from 'lucide-react';
import { toast } from 'sonner';
import { useModal } from '../hooks/useModal';
import type { Passkey } from '../hooks/usePasskey';
import { markInvited } from '../lib/passkey';
import { User } from '../types';
import { ModalShell } from './ModalShell';

interface AccessKeyInviteProps {
  isOpen: boolean;
  onClose: () => void;
  user: User;
  passkey: Passkey;
}

/** Convite para ativar a biometria, logo depois de entrar com a senha. Aparece uma vez por aparelho. */
export function AccessKeyInvite({ isOpen, onClose, user, passkey }: AccessKeyInviteProps) {
  const [isSaving, setIsSaving] = useState(false);
  const { method } = passkey.device;

  const dismiss = () => {
    if (isSaving) return;
    markInvited();
    onClose();
  };
  const dialogRef = useModal<HTMLDivElement>(isOpen, dismiss);

  const enable = async () => {
    setIsSaving(true);
    try {
      await passkey.enable(user);
      toast.success('Pronto, ativado!', { description: 'Na próxima vez, é só um toque.' });
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível ativar.', { description: 'Tente de novo, ou ative depois em Mais.' });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <ModalShell isOpen={isOpen} dialogRef={dialogRef} onClose={dismiss} titleId="access-key-invite-title" title={`Entrar com ${method}?`} icon={ScanFace}>
      <div className="p-6" style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}>
        <p className="text-sm text-soft leading-relaxed">
          Na próxima vez, você entra com um toque, sem digitar e-mail e senha. A senha continua valendo como reserva.
        </p>
        <button
          type="button"
          onClick={enable}
          disabled={isSaving}
          className="mt-5 w-full min-h-[48px] flex items-center justify-center gap-2 bg-accent-solid hover:bg-accent-solid-hover disabled:opacity-60 disabled:cursor-wait text-on-accent font-bold rounded-xl transition-all active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {isSaving ? <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" /> : <ScanFace className="w-5 h-5" aria-hidden="true" />}
          Ativar {method}
        </button>
        <button
          type="button"
          onClick={dismiss}
          disabled={isSaving}
          className="mt-1 w-full min-h-[44px] text-soft hover:text-ink text-sm rounded-xl transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Agora não
        </button>
      </div>
    </ModalShell>
  );
}
