import { toast } from 'sonner';
import { cleanName, Entry, entryDescriptions, ReconcileAction, Resolution } from '../lib/reconcile';
import { InvoiceLinkInput } from '../types';
import type { ReconcileViewProps } from './ReconcileView';

type State = ReconcileViewProps['state'];

/** Grava na ordem, para na primeira falha e avisa o resultado. Depois guarda os vínculos do que foi gravado */
export async function saveActions(
  actions: ReconcileAction[],
  { state, onAdd, onUpdate }: Pick<ReconcileViewProps, 'state' | 'onAdd' | 'onUpdate'>,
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
  const links = saved.flatMap(a => a.links);
  if (links.length > 0) await state.saveLinks(links);
}

const linesOf = (entry: Entry) => entry.purchases.map(p => p.line);

/** Resposta a "é a mesma compra?"; se for e o usuário quiser, o nome do app é lembrado */
export function answerEntry(state: State, invoiceKey: string, entry: Entry, answer: Resolution, remember: boolean) {
  const possible = entry.purchases.filter(p => p.status === 'possible');
  state.resolve(invoiceKey, possible.map(p => p.line), answer);
  if (answer !== 'same' || !remember) return;
  const links: InvoiceLinkInput[] = possible.flatMap(p => p.match ? [{ description: p.description, appName: cleanName(p.match.description) }] : []);
  if (links.length > 0) void state.saveLinks(links);
}

/** Tira da lista só nesta importação, com opção de desfazer ou de ignorar sempre */
export function ignoreEntry(state: State, invoiceKey: string, entry: Entry) {
  state.ignore(invoiceKey, linesOf(entry));
  toast('Ignorado só nesta importação', {
    duration: 8000,
    action: { label: 'Desfazer', onClick: () => state.restore(invoiceKey, linesOf(entry)) },
    cancel: {
      label: 'Ignorar sempre',
      onClick: () => void state.saveLinks(entryDescriptions(entry).map(description => ({ description, ignore: true })), 'Vai ser ignorado sempre'),
    },
  });
}

export const isAlwaysIgnored = (entry: Entry) => entry.purchases.some(p => p.link?.ignore);

/** Volta o item para a lista; se estava como "ignorar sempre", isso também é desfeito */
export function restoreEntry(state: State, invoiceKey: string, entry: Entry) {
  state.restore(invoiceKey, linesOf(entry));
  const links = entry.purchases.flatMap(p => p.link?.ignore ? [p.link] : []);
  // O vínculo que existia antes volta a valer; sem ele, o registro é apagado
  const kept = links.filter(l => l.appName);
  const removed = [...new Set(links.filter(l => !l.appName && l.id).map(l => l.id!))];
  if (kept.length > 0) void state.saveLinks(kept.map(l => ({ ...l, ignore: false })));
  removed.forEach(id => void state.deleteLink(id));
}
