import { toast } from 'sonner';
import type { Entry, ReconcileAction } from '../lib/reconcile';
import type { ReconcileViewProps } from './ReconcileView';

export const possibleLines = (entry: Entry) => entry.purchases.filter(p => p.status === 'possible').map(p => p.line);

/** Grava na ordem, para na primeira falha e avisa o resultado */
export async function saveActions(
  actions: ReconcileAction[],
  { onAdd, onUpdate }: Pick<ReconcileViewProps, 'onAdd' | 'onUpdate'>,
  confirm: (lines: number[]) => void,
) {
  const saved: ReconcileAction[] = [];
  for (const action of actions) {
    const ok = action.type === 'add' ? await onAdd(action.category, action.draft) : await onUpdate(action.id, action.draft);
    if (!ok) break;
    saved.push(action);
  }
  // O que acabou de ser incluído já está confirmado, mesmo que o usuário tenha mudado o nome
  confirm(saved.flatMap(a => a.lines));
  if (saved.length === actions.length) {
    toast.success(actions[0]?.type === 'update' ? 'Grupo completado!' : 'Incluído no app!');
  } else if (saved.length > 0) {
    toast.warning(`Só ${saved.length} de ${actions.length} lançamentos foram gravados.`);
  }
}
