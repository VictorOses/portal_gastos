import React from 'react';
import { Check } from 'lucide-react';
import { cn, formatCurrency } from '../lib/utils';
import { Entry, entryTotal, shortDate } from '../lib/reconcile';

export const primaryButtonClass = "min-h-[44px] min-w-[120px] px-3 bg-accent-solid hover:bg-accent-solid-hover disabled:opacity-60 text-white text-sm font-bold rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";
const smallButtonClass = "min-h-[44px] px-3 bg-raised border border-line hover:bg-zinc-800 disabled:opacity-60 text-sm font-bold rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";

interface EntryCardProps {
  /** Cartão de origem, no painel com várias faturas */
  source?: string;
  entry: Entry;
  isGrid: boolean;
  busy: boolean;
  isSelected?: boolean;
  /** Sem ele o cartão não pode ser marcado */
  onToggle?: () => void;
  onReview: () => void;
  onResolve: (answer: 'same' | 'other') => void;
}

export const EntryCard: React.FC<EntryCardProps> = ({ source, entry, isGrid, busy, isSelected = false, onToggle, onReview, onResolve }) => {
  const { status, purchases, group } = entry;
  const [first] = purchases;
  const title = group?.description ?? first.description;
  const total = entryTotal(entry);
  const when = purchases.length > 1 ? `${purchases.length} compras` : shortDate(first.date);
  const match = first.match;

  const selector = status === 'pending' && onToggle && (
    <button type="button" role="checkbox" aria-checked={isSelected} aria-label={`Selecionar ${title}`} onClick={onToggle}
      className="w-11 h-11 -m-2.5 mr-0 flex items-center justify-center shrink-0 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">
      <span className={cn("w-[22px] h-[22px] flex items-center justify-center rounded-md border-2", isSelected ? "bg-accent-solid border-accent-solid" : "border-zinc-600")}>
        {isSelected && <Check className="w-4 h-4" aria-hidden="true" />}
      </span>
    </button>
  );

  const badge = {
    pending: { text: 'Não registrado', tone: 'text-rose-300 bg-rose-400/10' },
    partial: {
      text: (group?.difference ?? 0) > 0 ? `Faltam ${formatCurrency(group!.difference)}` : `Sobram no app ${formatCurrency(Math.abs(group?.difference ?? 0))}`,
      tone: 'text-amber-300 bg-amber-400/10',
    },
    possible: { text: 'É a mesma compra?', tone: 'text-amber-300 bg-amber-400/10' },
    found: { text: 'Conferido', tone: 'text-emerald-300 bg-emerald-400/10' },
  }[status];

  return (
    <li className={cn("flex flex-col min-w-0 p-3 bg-surface border rounded-2xl transition-colors", isSelected ? "border-accent bg-accent/5" : "border-line")}>
      <div className={cn("flex items-start gap-2", isGrid && "flex-wrap")}>
        {selector}
        <span className={cn("font-bold tabular-nums whitespace-nowrap", isGrid ? "ml-auto" : "order-last")}>{formatCurrency(total)}</span>
        <div className={cn("min-w-0", isGrid ? "order-last basis-full mt-1" : "flex-1")}>
          {source && <p className="text-[11px] font-bold uppercase tracking-wider text-accent-soft break-words">{source}</p>}
          <p className="text-sm font-bold break-words">{title}</p>
          <p className="text-xs text-gray-400">{when}{first.installment && ` · parcela ${first.installment}`}</p>
          {status === 'partial' && group && <p className="text-xs text-gray-400">No app: {formatCurrency(group.appTotal)}</p>}
          {status === 'possible' && match && <p className="text-xs text-gray-300 break-words">No app: “{match.description}” · {formatCurrency(match.value)}</p>}
          {status === 'possible' && first.reason && <p className="text-xs text-gray-400">{first.reason}</p>}
          {status === 'found' && (group || match) && <p className="text-xs text-gray-400 break-words">No app: {group?.description ?? match?.description}</p>}
          <span className={cn("inline-block mt-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold", badge.tone)}>{badge.text}</span>
        </div>
      </div>

      {purchases.length > 1 && (
        <details>
          <summary className="min-h-[36px] flex items-center cursor-pointer text-xs font-bold text-gray-400">Ver as {purchases.length} compras</summary>
          <ul className="space-y-1">
            {purchases.map(p => (
              <li key={p.line} className="flex flex-wrap justify-between gap-x-2 text-xs text-gray-400">
                <span className="min-w-0 break-words">{shortDate(p.date)} · {p.description}</span>
                <span className="tabular-nums whitespace-nowrap">{formatCurrency(p.value)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {status !== 'found' && (
        <div className={cn("flex gap-2 mt-auto pt-2.5", isGrid ? "flex-col" : "justify-end")}>
          {status === 'pending' && <button type="button" disabled={busy} onClick={onReview} className={primaryButtonClass}>Incluir</button>}
          {status === 'partial' && (group?.difference ?? 0) > 0 && <button type="button" disabled={busy} onClick={onReview} className={primaryButtonClass}>Completar o grupo</button>}
          {status === 'possible' && (
            <>
              <button type="button" disabled={busy} onClick={() => onResolve('same')} className={smallButtonClass}>Sim, é a mesma</button>
              <button type="button" disabled={busy} onClick={() => onResolve('other')} className={smallButtonClass}>Não, é outra</button>
            </>
          )}
        </div>
      )}
    </li>
  );
};

export const Collapsed: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <details className="bg-surface border border-line rounded-2xl px-4">
    <summary className="min-h-[44px] flex items-center cursor-pointer text-sm font-bold">{title}</summary>
    <ul className="divide-y divide-line border-t border-line">{children}</ul>
  </details>
);

export function SimpleLine({ title, value, detail }: { title: string; value: number; detail: string }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p className="text-sm break-words">{title}</p>
        <p className="text-xs text-gray-400">{detail}</p>
      </div>
      <span className="text-sm font-bold tabular-nums whitespace-nowrap">{formatCurrency(value)}</span>
    </div>
  );
}
