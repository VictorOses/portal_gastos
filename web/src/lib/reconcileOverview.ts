/** Contas do painel que reúne várias faturas. Sem React. */
import { addMonths, format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { differentValue, Entry, merchantKey, missingValue, Resolution, splitIgnored, sumValues, toEntries } from './reconcile';
import { CreditCard, InvoiceAnalysis } from '../types';

/** Uma fatura enviada: o resultado da conferência ou o motivo de não ter sido lida */
export interface Invoice {
  key: string;
  cardId: string;
  fileName: string;
  analysis?: InvoiceAnalysis;
  error?: string;
  resolutions: Record<number, Resolution>;
  /** Linhas ignoradas nesta importação */
  ignored: number[];
}

export type ReadInvoice = Invoice & { analysis: InvoiceAnalysis };

const normalize = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const GENERIC_WORDS = ['cartao', 'credito', 'card', 'fatura', 'de', 'do', 'da'];

/** Tenta descobrir o cartão pelo nome do arquivo ("Nubank_2026.csv" → "Nubank"); vazio se não der */
export function guessCard(fileName: string, cards: CreditCard[]) {
  const file = normalize(fileName);
  const matches = cards.filter(card => normalize(card.name)
    .split(/[^a-z0-9]+/)
    .some(word => word.length >= 2 && !GENERIC_WORDS.includes(word) && file.includes(word)));
  return matches.length === 1 ? matches[0].id : '';
}

export function summarize(invoice: ReadInvoice) {
  const { entries, ignored } = splitIgnored(toEntries(invoice.analysis, invoice.resolutions), invoice.ignored);
  const todo = entries.filter(e => e.status !== 'found');
  const count = (list: Entry[]) => list.reduce((total, e) => total + e.purchases.length, 0);
  // "É outra compra": o lançamento que parecia ser ela volta a não ter par na fatura
  const released = invoice.analysis.purchases.flatMap(p =>
    p.match && invoice.resolutions[p.line] === 'other' && differentValue({ key: '', status: p.status, purchases: [p] })
      ? [{ ...p.match, possibleDuplicate: false }] : []);
  return {
    todo,
    done: entries.filter(e => e.status === 'found'),
    ignored,
    onlyInApp: [...invoice.analysis.onlyInApp, ...released],
    total: invoice.analysis.summary.net,
    missing: sumValues(todo.map(missingValue)),
    all: count(entries),
    checked: count(entries) - count(todo),
  };
}

export interface Installment {
  key: string;
  description: string;
  cardId: string;
  value: number;
  installment: string;
  /** Parcelas que ainda vão cair depois desta fatura */
  remaining: number;
}

/** Parcelas que continuam nas próximas faturas, e quanto somam em cada um dos próximos meses */
export function forecastInstallments(invoices: ReadInvoice[], monthKey: string, months = 6) {
  const items: Installment[] = invoices.flatMap(invoice => invoice.analysis.purchases.flatMap(p => {
    const [current, total] = p.installment?.split('/').map(Number) ?? [];
    if (!current || !total || total <= current) return [];
    return [{
      key: `${invoice.key}-${p.line}`,
      description: p.description,
      cardId: invoice.cardId,
      value: p.value,
      installment: `${current}/${total}`,
      remaining: total - current,
    }];
  }));
  const start = parseISO(`${monthKey}-01`);
  const columns = Array.from({ length: months }, (_, i) => {
    const date = addMonths(start, i + 1);
    return {
      label: format(date, 'MMM', { locale: ptBR }),
      name: format(date, 'MMMM yyyy', { locale: ptBR }),
      value: sumValues(items.filter(item => item.remaining > i).map(item => item.value)),
    };
  });
  return { items: items.sort((a, b) => b.value - a.value), columns };
}

/** Lojas que mais pesaram, somando todas as faturas */
export function topMerchants(invoices: ReadInvoice[], limit = 6) {
  const merchants = new Map<string, { key: string; name: string; values: number[] }>();
  for (const invoice of invoices) {
    for (const purchase of invoice.analysis.purchases) {
      const key = merchantKey(purchase.description) || purchase.description;
      const merchant = merchants.get(key)
        ?? { key, name: purchase.description.replace(/[*#\s]*\d{3,}/g, '').trim() || purchase.description, values: [] };
      merchant.values.push(purchase.value);
      merchants.set(key, merchant);
    }
  }
  return [...merchants.values()]
    .map(m => ({ key: m.key, name: m.name, count: m.values.length, value: sumValues(m.values) }))
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
}
