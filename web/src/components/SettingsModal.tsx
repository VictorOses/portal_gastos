import { Settings } from 'lucide-react';
import { useModal } from '../hooks/useModal';
import { ModalShell } from './ModalShell';
import { CaptureKeySettings } from './CaptureKeySettings';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/** Configurações da conta. Hoje: o atalho do iPhone que avisa as compras (chave e passo a passo). */
export function SettingsModal({ isOpen, onClose }: SettingsModalProps) {
  const dialogRef = useModal<HTMLDivElement>(isOpen, onClose);

  return (
    <ModalShell
      isOpen={isOpen}
      dialogRef={dialogRef}
      onClose={onClose}
      titleId="settings-title"
      title="Configurações"
      icon={Settings}
    >
      <div className="p-6 space-y-6">
        <section aria-labelledby="settings-shortcut" className="space-y-3">
          <div>
            <h3 id="settings-shortcut" className="text-sm font-bold font-display">Atalho do iPhone</h3>
            <p className="text-xs text-gray-400 mt-0.5">
              Avisa suas compras assim que o banco notifica. Elas aparecem no sino, para você revisar antes de contar no mês.
            </p>
          </div>
          {/* Só existe com a janela aberta: o texto da chave some ao fechar */}
          {isOpen && <CaptureKeySettings />}
        </section>
      </div>
    </ModalShell>
  );
}
