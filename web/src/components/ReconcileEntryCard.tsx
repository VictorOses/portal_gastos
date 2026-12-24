import React, { useState } from 'react';
import { Check, ChevronRight, X } from 'lucide-react';
import { cn, formatCurrency } from '../lib/utils';
import { cardBrand } from '../lib/cardBrand';
import { differentValue, Entry, entryTotal, shortDate } from '../lib/reconcile';

const focusClass = "focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";
export const primaryButtonClass = `min-h-[44px] px-3 bg-accent-solid hover:bg-accent-solid-hover disabled:opacity-60 text-on-accent text-sm font-bold rounded-xl ${focusClass}`;
export const secondaryButtonClass = `min-h-[44px] px-3 bg-raised border border-line hover:bg-line disabled:opacity-60 text-sm font-bold rounded-xl ${focusClass}`;
export const linkClass = `min-h-[44px] px-2 text-sm font-bold text-accent underline decoration-edge underline-offset-4 rounded-lg ${focusClass}`;
export const listClass = "bg-surface border border-line rounded-2xl divide-y divide-line overflow-hidden";

/** Nome do cartão, com a cor do banco ao lado */
export const CardName: React.FC<{ name: string }> = ({ name }) => (
  <>
    <span className="inline-block w-2.5 h-2.5 mr-1.5 rounded-[3px] ring-1 ring-inset ring-white/20" style={{ background: cardBrand(name).background }} aria-hidden="true" />
    {name}
  </>
);

export const entryTitle = (entry: Entry) => entry.group?.description ?? entry.purchases[0].description;

function Where({ cardName, entry }: { cardName: string; entry: Entry }) {
  const [first] = entry.purchases;
  return (
    <span className="block text-xs text-muted break-words">
      <CardName name={cardName} /> · {entry.purchases.length > 1 ? `${entry.purchases.length} compras` : shortDate(first.date)}
      {first.installment && ` · parcela ${first.installment}`}
    </span>
  );
}

function Purchases({ entry }: { entry: Entry }) {
  if (entry.purchases.length < 2) return null;
  return (
    <ul className="space-y-1">
      {entry.purchases.map(p => (
        <li key={p.line} className="flex justify-between gap-2 text-xs text-muted">
          <span className="min-w-0 break-words">{shortDate(p.date)} · {p.description}</span>
          <span className="tabular-nums whitespace-nowrap">{formatCurrency(p.value)}</span>
        </li>
      ))}
    </ul>
  );
}

interface EntryProps {
  cardName: string;
  entry: Entry;
  busy: boolean;
  onIgnore: () => void;
  onLink: () => void;
}

interface QuestionCardProps extends EntryProps {
  onUpdateValue: () => void;
  onComplete: () => void;
  onResolve: (answer: 'same' | 'other', remember: boolean) => void;
}

/** O que precisa de uma resposta: valor diferente, "é a mesma compra?" ou grupo que não bate */
export const QuestionCard: React.FC<QuestionCardProps> = ({ cardName, entry, busy, onUpdateValue, onComplete, onResolve, onIgnore, onLink }) => {
  const [remember, setRemember] = useState(true);
  const { group } = entry;
  const { match, reason } = entry.purchases[0];
  const different = differentValue(entry);
  const difference = group?.difference ?? 0;
  const title = entryTitle(entry);
  const tag = different ? 'Valor diferente'
    : entry.status === 'possible' ? 'É a mesma?'
    : difference > 0 ? `Faltam ${formatCurrency(difference)}` : `Sobram ${formatCurrency(Math.abs(difference))} no app`;
  const appValue = different?.value ?? (entry.status === 'partial' ? group?.appTotal : undefined);

  return (
    <li className="relative flex flex-col min-w-0 p-4 bg-surface border border-line rounded-2xl">
      <button type="button" onClick={onIgnore} aria-label={`Ignorar ${title}`} title="Ignorar nesta importação"
        className={cn("absolute top-1 right-1 w-11 h-11 flex items-center justify-center rounded-xl text-muted hover:text-ink hover:bg-raised", focusClass)}>
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
      <p className="pr-9 text-sm font-bold text-warn">{tag}</p>
      <div className="flex items-start justify-between gap-3 mt-0.5">
        <div className="min-w-0">
          <p className="font-bold break-words">{title}</p>
          <Where cardName={cardName} entry={entry} />
        </div>
        {appValue === undefined && <span className="mt-0.5 font-bold tabular-nums whitespace-nowrap">{formatCurrency(entryTotal(entry))}</span>}
      </div>

      {appValue !== undefined ? (
        <div className="flex items-center gap-3 mt-3 px-3 py-2 rounded-xl bg-canvas text-xs text-muted">
          <p className="flex-1 min-w-0">{group ? 'Grupo no app' : 'No app'}<strong className="block text-base text-ink tabular-nums whitespace-nowrap">{formatCurrency(appValue)}</strong></p>
          <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
          <p className="flex-1 min-w-0">Na fatura<strong className="block text-base text-warn tabular-nums whitespace-nowrap">{formatCurrency(entryTotal(entry))}</strong></p>
        </div>
      ) : (
        <div className="mt-2 text-sm text-soft break-words">
          {match && <p>No app: “{match.description}” · {formatCurrency(match.value)}</p>}
          {reason && <p className="text-xs text-muted">{reason}</p>}
        </div>
      )}
      {different && different.description !== title && <p className="mt-1.5 text-xs text-muted break-words">No app: “{different.description}”</p>}

      {entry.purchases.length > 1 && (
        <details>
          <summary className="min-h-[44px] flex items-center cursor-pointer text-xs font-bold text-muted">Ver as {entry.purchases.length} compras</summary>
          <Purchases entry={entry} />
        </details>
      )}

      {entry.status === 'possible' && !different && (
        <label className="flex items-center gap-2 min-h-[44px] text-xs text-soft cursor-pointer">
          <input type="checkbox" className="w-5 h-5 shrink-0 accent-accent-solid" checked={remember} onChange={e => setRemember(e.target.checked)} />
          Lembrar este vínculo
        </label>
      )}

      <div className="grid grid-cols-2 gap-2 mt-auto pt-3">
        {different ? (
          <>
            <button type="button" disabled={busy} onClick={onUpdateValue} className={primaryButtonClass}>Atualizar valor</button>
            <button type="button" disabled={busy} onClick={() => onResolve('other', false)} className={secondaryButtonClass}>É outra compra</button>
          </>
        ) : entry.status === 'possible' ? (
          <>
            <button type="button" disabled={busy} onClick={() => onResolve('same', remember)} className={primaryButtonClass}>Sim, é a mesma</button>
            <button type="button" disabled={busy} onClick={() => onResolve('other', false)} className={secondaryButtonClass}>Não, é outra</button>
          </>
        ) : (
          <>
            {difference > 0 && <button type="button" disabled={busy} onClick={onComplete} className={primaryButtonClass}>Completar grupo</button>}
            <button type="button" disabled={busy} onClick={onLink} className={secondaryButtonClass}>Vincular</button>
          </>
        )}
      </div>
    </li>
  );
};

interface PendingRowProps extends EntryProps {
  isSelected: boolean;
  isOpen: boolean;
  onToggle: () => void;
  onOpen: () => void;
  onInclude: () => void;
}

/** Compra não registrada: a caixa marca para incluir várias; tocar no resto abre as opções */
export const PendingRow: React.FC<PendingRowProps> = ({ cardName, entry, busy, isSelected, isOpen, onToggle, onOpen, onInclude, onIgnore, onLink }) => {
  const title = entryTitle(entry);
  const link = entry.purchases[0].link?.appName;
  return (
    <li className={cn("transition-colors", isSelected && "bg-accent/10")}>
      <div className="flex">
        <button type="button" role="checkbox" aria-checked={isSelected} aria-label={`Marcar ${title}`} onClick={onToggle}
          className={cn("w-12 min-h-[56px] flex items-center justify-center shrink-0 rounded-xl focus-visible:ring-inset", focusClass)}>
          <span className={cn("w-[22px] h-[22px] flex items-center justify-center rounded-md border-2", isSelected ? "bg-accent-solid border-accent-solid text-on-accent" : "border-edge")}>
            {isSelected && <Check className="w-4 h-4" aria-hidden="true" />}
          </span>
        </button>
        <button type="button" aria-expanded={isOpen} onClick={onOpen}
          className={cn("flex-1 min-w-0 min-h-[56px] flex items-center gap-3 py-2 pr-4 text-left rounded-xl focus-visible:ring-inset", focusClass)}>
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-bold break-words">{title}</span>
            <Where cardName={cardName} entry={entry} />
          </span>
          <span className="text-sm font-bold tabular-nums whitespace-nowrap">{formatCurrency(entryTotal(entry))}</span>
        </button>
      </div>
      {isOpen && (
        <div className="px-4 pb-3 space-y-3">
          {link && <p className="text-xs text-muted break-words">Vínculo: {link}</p>}
          <Purchases entry={entry} />
          <div className="grid grid-cols-3 gap-2">
            <button type="button" disabled={busy} onClick={onInclude} className={cn(primaryButtonClass, "px-1")}>Incluir</button>
            <button type="button" disabled={busy} onClick={onLink} className={cn(secondaryButtonClass, "px-1")}>Vincular</button>
            <button type="button" disabled={busy} onClick={onIgnore} className={cn(secondaryButtonClass, "px-1")}>Ignorar</button>
          </div>
        </div>
      )}
    </li>
  );
};

/** Compra (ou grupo) já conferida */
export const DoneRow: React.FC<{ cardName: string; entry: Entry }> = ({ cardName, entry }) => {
  const title = entry.purchases[0].description;
  const inApp = entry.group?.description ?? entry.purchases[0].match?.description;
  return (
    <li className="px-4 py-2.5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-bold break-words">{title}</p>
          <Where cardName={cardName} entry={entry} />
          {inApp && inApp !== title && <p className="text-xs text-muted break-words">No app: {inApp}</p>}
        </div>
        <span className="text-sm font-bold tabular-nums whitespace-nowrap">{formatCurrency(entryTotal(entry))}</span>
      </div>
      {entry.purchases.length > 1 && (
        <details>
          <summary className="min-h-[44px] flex items-center cursor-pointer text-xs font-bold text-muted">Ver as {entry.purchases.length} compras</summary>
          <Purchases entry={entry} />
        </details>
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

export function SimpleLine({ title, value, detail }: { title: string; value: number; detail: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p className="text-sm break-words">{title}</p>
        <p className="text-xs text-muted">{detail}</p>
      </div>
      <span className="text-sm font-bold tabular-nums whitespace-nowrap">{formatCurrency(value)}</span>
    </div>
  );
}

interface IgnoredItem {
  key: string;
  entry: Entry;
  cardName: string;
  onRestore: () => void;
}

export const IgnoredList: React.FC<{ items: IgnoredItem[] }> = ({ items }) => items.length === 0 ? null : (
  <Collapsed title={`Ignoradas (${items.length})`}>
    {items.map(({ key, entry, cardName, onRestore }) => (
      <li key={key} className="flex items-center gap-2">
        <div className="flex-1 min-w-0">
          <SimpleLine
            title={entryTitle(entry)}
            value={entryTotal(entry)}
            detail={[cardName, entry.purchases.some(p => p.link?.ignore) && 'sempre', entry.purchases.length > 1 ? `${entry.purchases.length} compras` : shortDate(entry.purchases[0].date)].filter(Boolean).join(' · ')}
          />
        </div>
        <button type="button" onClick={onRestore} className={linkClass}>Restaurar</button>
      </li>
    ))}
  </Collapsed>
);
