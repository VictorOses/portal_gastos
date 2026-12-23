import { useCallback, useState } from 'react';

/**
 * Pergunta antes de sair de um formulário alterado. `leave` executa a saída na hora se nada mudou;
 * senão mostra o aviso (`overlay`, dentro do ModalShell) e só sai se o usuário confirmar.
 */
export function useDiscardGuard() {
  const [isDirty, setDirty] = useState(false);
  const [pending, setPending] = useState<(() => void) | null>(null);

  const leave = useCallback((action: () => void) => {
    // Esc com o aviso aberto só fecha o aviso
    if (pending) setPending(null);
    else if (isDirty) setPending(() => action);
    else action();
  }, [isDirty, pending]);

  const reset = useCallback(() => {
    setDirty(false);
    setPending(null);
  }, []);

  const overlay = pending && (
    <div className="absolute inset-0 z-20 flex items-end bg-overlay" onClick={e => e.target === e.currentTarget && setPending(null)}>
      <div
        role="alertdialog"
        aria-labelledby="discard-title"
        aria-describedby="discard-text"
        className="sheet-in w-full bg-raised border-t border-edge rounded-t-3xl p-6 space-y-4"
        style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}
      >
        <div>
          <p id="discard-title" className="text-base font-bold font-display">Sair sem salvar?</p>
          <p id="discard-text" className="text-sm text-muted mt-1">O que você mudou neste lançamento será perdido.</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            autoFocus
            onClick={() => setPending(null)}
            className="flex-1 min-h-[48px] rounded-xl bg-accent-solid text-on-accent text-sm font-bold hover:bg-accent-solid-hover transition-colors"
          >
            Continuar editando
          </button>
          <button
            type="button"
            onClick={() => {
              const action = pending;
              reset();
              action();
            }}
            className="px-4 min-h-[48px] rounded-xl text-sm font-bold text-bad hover:bg-bad/10 transition-colors"
          >
            Descartar
          </button>
        </div>
      </div>
    </div>
  );

  return { leave, setDirty, reset, overlay };
}
