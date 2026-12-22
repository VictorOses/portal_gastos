import { ChevronLeft } from 'lucide-react';
import type { ReconcileViewProps } from './ReconcileView';

const linkClass = "min-h-[44px] flex items-center gap-1 -ml-1 pr-2 text-sm font-bold text-accent underline decoration-edge underline-offset-4 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";

/** Vínculos que a conciliação aprendeu: conferir e apagar */
export function ReconcileLinks({ state }: Pick<ReconcileViewProps, 'state'>) {
  return (
    <div className="max-w-xl mx-auto space-y-3">
      <button type="button" onClick={() => state.setShowLinks(false)} className={linkClass}>
        <ChevronLeft className="w-4 h-4" aria-hidden="true" />
        Voltar
      </button>
      <div>
        <h2 className="font-bold font-display text-lg">Vínculos salvos</h2>
        <p className="text-sm text-muted">Valem para todos os cartões. Apagar um vínculo não altera lançamentos já gravados.</p>
      </div>
      {state.links.length === 0 ? (
        <p className="p-4 bg-surface border border-line rounded-2xl text-sm text-muted">Nenhum vínculo ainda. Use "Vincular" em uma compra.</p>
      ) : (
        <ul className="space-y-2">
          {state.links.map(link => (
            <li key={link.id} className="flex items-center gap-3 p-3 bg-surface border border-line rounded-2xl">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold break-words">{link.description}</p>
                <p className="text-xs text-muted break-words">{link.ignore ? 'Ignorar sempre' : `No app: ${link.appName}`}</p>
              </div>
              <button type="button" onClick={() => link.id && void state.deleteLink(link.id)} aria-label={`Apagar vínculo de ${link.description}`}
                className="min-h-[44px] px-3 bg-raised border border-line hover:bg-line text-sm font-bold rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">
                Apagar
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
