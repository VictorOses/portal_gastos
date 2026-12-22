/**
 * Regras da tela de conciliação: como as compras são reunidas na lista e o que é gravado
 * quando o usuário inclui o que falta. Sem React, para ficar fácil de ler e conferir.
 */
import { InvoiceAnalysis, InvoiceGroup, InvoiceLinkInput, InvoicePurchase, InvoiceStatus, Transaction, TransactionDraft } from '../types';

/** Resposta do usuário para "é a mesma compra?" (vale só durante a conferência) */
export type Resolution = 'same' | 'other';

/** Categorias em que uma compra da fatura pode ser lançada */
export type InvoiceCategory = 'credit' | 'shared' | 'extra';

/** Um cartão da lista: uma compra sozinha ou várias reunidas */
export interface Entry {
  key: string;
  status: InvoiceStatus;
  purchases: InvoicePurchase[];
  /** Preenchido quando a API relacionou as compras a um lançamento do app */
  group?: InvoiceGroup;
}

export interface NewEntryForm {
  key: string;
  purchases: InvoicePurchase[];
  /** Só para várias compras: um grupo ou um lançamento para cada */
  mode: 'group' | 'split';
  name: string;
  category: InvoiceCategory;
  tagId: string;
}

export type ReconcileAction =
  | { type: 'add'; category: InvoiceCategory; draft: TransactionDraft; lines: number[]; links: InvoiceLinkInput[] }
  | { type: 'update'; id: string; draft: TransactionDraft; lines: number[]; links: InvoiceLinkInput[] };

const DESCRIPTION_MAX = 120;

const cents = (value: number) => Math.round(value * 100);
export const sumValues = (values: number[]) => values.reduce((total, v) => total + cents(v), 0) / 100;
export const shortDate = (date: string) => date.split('-').reverse().slice(0, 2).join('/');

/** O app só aceita datas dentro do mês: compra de fora entra no dia 01 */
export const dateInMonth = (date: string, monthKey: string) => date.startsWith(monthKey) ? date : `${monthKey}-01`;

/** Guarda a data original na descrição quando ela precisou mudar */
export function describe(description: string, date: string, monthKey: string) {
  const suffix = date.startsWith(monthKey) ? '' : ` (${shortDate(date)})`;
  return description.trim().slice(0, DESCRIPTION_MAX - suffix.length) + suffix;
}

/** Mesma loja: ignora números e sinais que o banco acrescenta ("Metro*1", "Metro*2") */
export const merchantKey = (description: string) => description.toLowerCase().replace(/[\d*#]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Tira a data original que a conciliação acrescenta à descrição */
export const cleanName = (description: string) => description.replace(/\s*\(\d{2}\/\d{2}\)\s*$/, '').trim().slice(0, DESCRIPTION_MAX);

/** Descrições da fatura reunidas num cartão da lista, sem repetir */
export const entryDescriptions = (entry: Entry) => [...new Set(entry.purchases.map(p => p.description))];

const linksFor = (purchases: InvoicePurchase[], link: Omit<InvoiceLinkInput, 'description'>): InvoiceLinkInput[] =>
  [...new Set(purchases.map(p => p.description))].map(description => ({ ...link, description }));

export function toEntries({ purchases, groups }: InvoiceAnalysis, resolutions: Record<number, Resolution>): Entry[] {
  const resolved = purchases.map(p => {
    const answer = p.status === 'possible' ? resolutions[p.line] : undefined;
    if (!answer) return p;
    return answer === 'same'
      ? { ...p, status: 'found' as const }
      : { ...p, status: 'pending' as const, match: undefined, reason: undefined };
  });

  // Se o usuário disse que uma compra do grupo é outra, o agrupamento deixa de valer
  const validGroups = groups.filter(g => !g.lines.some(line => resolutions[line] === 'other'));
  const grouped = new Set(validGroups.flatMap(g => g.lines));

  const entries: Entry[] = validGroups.map(group => {
    const members = resolved.filter(p => group.lines.includes(p.line));
    const status: InvoiceStatus = group.type === 'partial' ? 'partial'
      : members.some(p => p.status === 'possible') ? 'possible' : 'found';
    return { key: `group-${group.id}`, status, purchases: members, group };
  });

  // Compras não registradas da mesma loja ficam num cartão só (parcelas não se juntam)
  const byMerchant = new Map<string, Entry>();
  for (const purchase of resolved) {
    if (grouped.has(purchase.line)) continue;
    const merge = purchase.status === 'pending' && !purchase.installment ? merchantKey(purchase.link?.appName ?? purchase.description) : '';
    const existing = merge ? byMerchant.get(merge) : undefined;
    if (existing) {
      existing.purchases.push(purchase);
      continue;
    }
    const entry: Entry = { key: `line-${purchase.line}`, status: purchase.status, purchases: [purchase] };
    if (merge) byMerchant.set(merge, entry);
    entries.push(entry);
  }

  return entries.sort((a, b) => (a.purchases[0]?.line ?? 0) - (b.purchases[0]?.line ?? 0));
}

/**
 * Separa o que o usuário mandou ignorar (vale só para a importação atual).
 * O que já está conferido não é afetado.
 */
export function splitIgnored(all: Entry[], ignoredLines: number[]) {
  const hidden = new Set(ignoredLines);
  const entries: Entry[] = [];
  const ignored: Entry[] = [];
  for (const entry of all) {
    const isHidden = (p: InvoicePurchase) => hidden.has(p.line) || !!p.link?.ignore;
    const out = entry.status === 'found' ? [] : entry.purchases.filter(isHidden);
    if (out.length === 0) entries.push(entry);
    else if (out.length === entry.purchases.length || entry.group) ignored.push(entry);
    else {
      // Compras novas se juntaram a uma já ignorada: só ela continua fora
      entries.push({ ...entry, purchases: entry.purchases.filter(p => !isHidden(p)) });
      ignored.push({ ...entry, key: `${entry.key}-ignored`, purchases: out });
    }
  }
  return { entries, ignored };
}

export const entryTotal = (entry: Entry) => sumValues(entry.purchases.map(p => p.value));

/** Quanto falta anotar */
export function missingValue(entry: Entry) {
  if (entry.status === 'pending') return entryTotal(entry);
  if (entry.status === 'partial') return Math.max(entry.group?.difference ?? 0, 0);
  return 0;
}

/**
 * Itens que faltam num grupo parcial. Se a API apontou exatamente quais compras faltam, entram elas;
 * senão, um item único com a diferença.
 */
export function missingItems(entry: Entry, monthKey: string) {
  const difference = missingValue(entry);
  const unmatched = entry.purchases.filter(p => p.status === 'partial');
  if (unmatched.length > 0 && cents(sumValues(unmatched.map(p => p.value))) === cents(difference)) {
    return unmatched.map(p => ({
      description: describe(p.description, p.date, monthKey),
      value: p.value,
      date: dateInMonth(p.date, monthKey),
    }));
  }
  return [{ description: 'Complemento da fatura', value: difference, date: `${monthKey}-01` }];
}

/**
 * Acrescenta ao lançamento o que falta; lançamento simples vira um grupo com o valor atual como primeiro item.
 * O que entra veio da fatura de `cardId`: se o cartão do grupo é outro (ou nenhum), o item leva o cartão dele.
 */
export function completeGroup(transaction: Transaction, entry: Entry, cardId: string, monthKey: string): ReconcileAction {
  const current = transaction.items?.length
    ? transaction.items.map(({ id: _id, ...item }) => item)
    : [{ description: transaction.description, value: transaction.value, date: transaction.date }];
  const ownCard = cardId === transaction.cardId ? undefined : cardId;
  const items = [...current, ...missingItems(entry, monthKey).map(i => ({ ...i, cardId: ownCard }))];
  return {
    type: 'update',
    id: transaction.id,
    lines: entry.purchases.map(p => p.line),
    links: linksFor(entry.purchases, { appName: cleanName(transaction.description), category: transaction.category, tagId: transaction.tagId }),
    draft: {
      description: transaction.description,
      value: sumValues(items.map(i => i.value)),
      date: transaction.date,
      cardId: transaction.cardId,
      tagId: transaction.tagId,
      recurring: transaction.recurring,
      items,
    },
  };
}

export function buildAdditions(forms: NewEntryForm[], cardId: string, monthKey: string): ReconcileAction[] {
  return forms.flatMap((form): ReconcileAction[] => {
    const base = { cardId, tagId: form.tagId || undefined, recurring: false };

    if (form.purchases.length > 1 && form.mode === 'group') {
      const items = form.purchases.map(p => ({
        description: describe(p.description, p.date, monthKey),
        value: p.value,
        date: dateInMonth(p.date, monthKey),
      }));
      return [{
        type: 'add',
        category: form.category,
        lines: form.purchases.map(p => p.line),
        links: linksFor(form.purchases, { appName: cleanName(form.name), category: form.category, tagId: base.tagId }),
        draft: {
          ...base,
          description: form.name.trim().slice(0, DESCRIPTION_MAX),
          value: sumValues(items.map(i => i.value)),
          date: items.map(i => i.date).sort()[0],
          items,
        },
      }];
    }

    return form.purchases.map(p => {
      const [current, total] = p.installment?.split('/').map(Number) ?? [];
      return {
        type: 'add' as const,
        category: form.category,
        lines: [p.line],
        links: linksFor([p], { appName: cleanName(form.name), category: form.category, tagId: base.tagId }),
        draft: {
          ...base,
          description: describe(form.name, p.date, monthKey),
          value: p.value,
          date: dateInMonth(p.date, monthKey),
          currentInstallment: current,
          totalInstallments: total,
        },
      };
    });
  });
}
