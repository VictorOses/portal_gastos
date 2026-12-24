import { toast } from 'sonner';
import {
  cleanName, correctValue, differentValue, draftOf, entryDescriptions, entryTotal, ReconcileAction, Resolution, SourcedEntry, sourcedPurchases, withoutItem,
} from '../lib/reconcile';
import { formatCurrency } from '../lib/utils';
import { InvoiceLinkInput, InvoiceMatch } from '../types';
import type { ReconcileViewProps } from './ReconcileView';

type State = ReconcileViewProps['state'];
type Context = Pick<ReconcileViewProps, 'state' | 'month' | 'onAdd' | 'onUpdate' | 'onRemove'>;

const UNDO_MS = 8000;
const GONE = 'Este lançamento mudou ou não está mais no mês.';

const linesOf = ({ entry }: SourcedEntry) => entry.purchases.map(p => p.line);
const inInvoice = (source: SourcedEntry) => linesOf(source).map(line => ({ invoiceKey: source.invoiceKey, line }));

/**
 * Grava na ordem, para na primeira falha e avisa o resultado. Depois guarda os vínculos do que foi gravado.
 * O Desfazer volta tudo junto: lançamentos, respostas da conferência e vínculos.
 */
export async function saveActions(actions: ReconcileAction[], { state, month, onAdd, onUpdate, onRemove }: Context, message?: { title: string; description: string }) {
  const known = new Set(month.transactions.map(t => t.id));
  const saved: ReconcileAction[] = [];
  const steps: (() => Promise<boolean>)[] = [];
  for (const action of actions) {
    if (action.type === 'add') {
      const updated = await onAdd(action.category, action.draft);
      if (!updated) break;
      const added = updated.transactions.find(t => !known.has(t.id));
      updated.transactions.forEach(t => known.add(t.id));
      if (added) steps.unshift(() => onRemove(added.id));
    } else {
      const previous = month.transactions.find(t => t.id === action.id);
      if (!await onUpdate(action.id, action.draft)) break;
      if (previous) steps.unshift(() => onUpdate(previous.id, draftOf(previous)));
    }
    saved.push(action);
  }
  // O erro já foi avisado
  if (saved.length === 0) return;

  // O que acabou de ser incluído já está confirmado, mesmo que o usuário tenha mudado o nome
  const lines = saved.flatMap(a => a.lines);
  const forgetAnswers = state.resolve(lines, 'same');
  const links = saved.flatMap(a => a.links);
  const linked = links.length > 0 ? state.saveLinks(links) : undefined;

  const undo = async () => {
    for (const step of steps) {
      // Para na primeira falha (já avisada): a conferência é refeita e mostra como ficou
      if (!await step()) return;
    }
    forgetAnswers();
    await (await linked)?.();
  };
  const action = { label: 'Desfazer', onClick: () => void undo() };
  if (saved.length < actions.length) {
    toast.warning(`Só ${saved.length} de ${actions.length} lançamentos foram gravados.`, { duration: UNDO_MS, action });
  } else if (message) {
    toast.success(message.title, { description: message.description, duration: UNDO_MS, action });
  } else {
    toast.success(actions[0].type === 'update' ? 'Grupo completado!' : lines.length > 1 ? `${lines.length} compras incluídas!` : 'Incluído no app!', { duration: UNDO_MS, action });
  }
  await linked;
}

/** Mesma compra, com outro valor no app: passa a valer o da fatura */
export async function updateValue(context: Context, source: SourcedEntry) {
  const match = differentValue(source.entry);
  const transaction = match && context.month.transactions.find(t => t.id === match.transactionId);
  const value = entryTotal(source.entry);
  const draft = transaction && correctValue(transaction, match, value);
  if (!draft) return void toast.error(GONE);
  await saveActions(
    [{ type: 'update', id: transaction.id, draft, lines: inInvoice(source), links: [] }],
    context,
    { title: 'Valor atualizado!', description: `${match.description} · ${formatCurrency(match.value)} → ${formatCurrency(value)}` },
  );
}

/** Tira do app o que não veio na fatura; de um grupo, só o item */
export async function removeFromApp({ month, onAdd, onUpdate, onRemove }: Context, match: InvoiceMatch) {
  const transaction = month.transactions.find(t => t.id === match.transactionId);
  if (!transaction || (match.itemId && !transaction.items?.some(i => i.id === match.itemId))) return void toast.error(GONE);
  const rest = match.itemId ? withoutItem(transaction, match.itemId) : null;
  if (!await (rest ? onUpdate(transaction.id, rest) : onRemove(transaction.id))) return;
  toast('Excluído do app', {
    description: `${match.description} · ${formatCurrency(match.value)}`,
    duration: UNDO_MS,
    action: {
      label: 'Desfazer',
      onClick: () => void (rest ? onUpdate(transaction.id, draftOf(transaction)) : onAdd(transaction.category, draftOf(transaction))),
    },
  });
}

/** Resposta a "é a mesma compra?"; se for e o usuário quiser, o nome do app é lembrado */
export async function answerEntry(state: State, source: SourcedEntry, answer: Resolution, remember: boolean) {
  const possible = source.entry.purchases.filter(p => p.status === 'possible');
  const forgetAnswers = state.resolve(possible.map(p => ({ invoiceKey: source.invoiceKey, line: p.line })), answer);
  const links: InvoiceLinkInput[] = answer === 'same' && remember
    ? possible.flatMap(p => p.match ? [{ description: p.description, appName: cleanName(p.match.description) }] : [])
    : [];
  const linked = links.length > 0 ? state.saveLinks(links) : undefined;
  toast.success(answer === 'same' ? 'Compra conferida!' : 'Certo, é outra compra', {
    description: answer === 'same' ? undefined : 'Foi para as não registradas.',
    duration: UNDO_MS,
    action: {
      label: 'Desfazer',
      onClick: async () => {
        forgetAnswers();
        await (await linked)?.();
      },
    },
  });
}

/** Tira da lista só nesta importação, com opção de desfazer ou de ignorar sempre */
export function ignoreEntry(state: State, source: SourcedEntry) {
  state.ignore(source.invoiceKey, linesOf(source));
  toast('Ignorado só nesta importação', {
    duration: UNDO_MS,
    action: { label: 'Desfazer', onClick: () => state.restore(source.invoiceKey, linesOf(source)) },
    cancel: {
      label: 'Ignorar sempre',
      onClick: () => void state.saveLinks(entryDescriptions(source.entry).map(description => ({ description, ignore: true })), 'Vai ser ignorado sempre'),
    },
  });
}

/** Volta o item para a lista; se estava como "ignorar sempre", isso também é desfeito */
export function restoreEntry(state: State, source: SourcedEntry) {
  state.restore(source.invoiceKey, linesOf(source));
  const links = sourcedPurchases(source).flatMap(p => p.link?.ignore ? [p.link] : []);
  // O vínculo que existia antes volta a valer; sem ele, o registro é apagado
  const kept = links.filter(l => l.appName);
  const removed = [...new Set(links.filter(l => !l.appName && l.id).map(l => l.id!))];
  if (kept.length > 0) void state.saveLinks(kept.map(l => ({ ...l, ignore: false })));
  removed.forEach(id => void state.deleteLink(id));
}
