import { createPortal } from 'react-dom';
import { RefreshCw } from 'lucide-react';
import { useModal } from '../hooks/useModal';
import { ModalShell } from './ModalShell';
import { primaryButtonClass, secondaryButtonClass } from './ReconcileEntryCard';

/** Trocar os arquivos apaga a conferência em andamento: pergunta antes */
export function ReconcileSwapModal({ onConfirm, onClose }: { onConfirm: () => void; onClose: () => void }) {
  const dialogRef = useModal<HTMLDivElement>(true, onClose);
  return createPortal(
    <ModalShell isOpen dialogRef={dialogRef} onClose={onClose} titleId="reconcile-swap-title" title="Trocar as faturas?"
      description="O que você já incluiu no app continua lá." descriptionId="reconcile-swap-desc" icon={RefreshCw}>
      <div className="p-6 space-y-5">
        <p className="text-sm text-soft">As respostas e as compras ignoradas só nesta conferência serão perdidas.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <button type="button" onClick={onClose} className={secondaryButtonClass}>Continuar conferindo</button>
          <button type="button" onClick={onConfirm} className={primaryButtonClass}>Trocar as faturas</button>
        </div>
      </div>
    </ModalShell>,
    document.body,
  );
}
