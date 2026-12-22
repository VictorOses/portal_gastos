import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, TriangleAlert, CircleCheck, LayoutGrid, List, ChevronLeft } from 'lucide-react';
import { cn, formatCurrency } from '../lib/utils';
import { useLocalStorageState } from '../hooks/useLocalStorageState';
import { Entry, entryTotal, missingValue, ReconcileAction, Resolution, shortDate, splitIgnored, sumValues, toEntries } from '../lib/reconcile';
import type { ReadInvoice } from '../lib/reconcileOverview';
import { InvoiceRefundKind, InvoiceStatus } from '../types';
import { Collapsed, EntryCard, IgnoredList, primaryButtonClass, SimpleLine } from './ReconcileEntryCard';
import { ReconcileReviewModal } from './ReconcileReviewModal';
import type { ReconcileViewProps } from './ReconcileView';
import { ReconcileLinkModal } from './ReconcileLinkModal';
import { answerEntry, ignoreEntry, restoreEntry, saveActions } from './reconcileActions';
import { CardThumb } from './CardThumb';

const VIEW_KEY = 'portal_gastos_conciliacao_exibicao';

const REFUND_LABELS: Record<InvoiceRefundKind, string> = {
  cancelled: 'Anulou a compra',
  suggested: 'Parece anular: confirme',
  partial: 'Estorno de parte da compra',
  unmatched: 'Sem compra nesta fatura',
};

const SECTIONS: { status: InvoiceStatus; title: string }[] = [
  { status: 'pending', title: 'Não registrados' },
  { status: 'partial', title: 'Grupos incompletos' },
  { status: 'possible', title: 'Confira' },
];

interface ReconcileDetailProps extends ReconcileViewProps {
  invoice: ReadInvoice;
  /** Presente quando há mais de uma fatura: volta ao painel */
  onBack?: () => void;
}

/** Conferência de uma fatura */
export const ReconcileDetail: React.FC<ReconcileDetailProps> = ({ state, cards, monthKey, monthLabel, month, tags, onCreateTag, onAdd, onUpdate, invoice, onBack }) => {
  const result = invoice.analysis;
  const resolve = (lines: number[], answer: Resolution) => state.resolve(invoice.key, lines, answer);
  const [tab, setTab] = useState<'todo' | 'done'>('todo');
  const [view, setView] = useLocalStorageState<'grid' | 'list'>(VIEW_KEY, 'grid');
  const [selected, setSelected] = useState<string[]>([]);
  const [reviewing, setReviewing] = useState<Entry[] | null>(null);
  const [linking, setLinking] = useState<Entry | null>(null);

  const { summary, refunds, onlyInApp } = result;
  const cardName = cards.find(c => c.id === result.cardId)?.name ?? result.bank;
  const { entries, ignored } = splitIgnored(toEntries(result, invoice.resolutions), invoice.ignored);
  const todo = entries.filter(e => e.status !== 'found');
  const done = entries.filter(e => e.status === 'found');
  const count = (list: Entry[]) => list.reduce((total, e) => total + e.purchases.length, 0);
  const all = count(entries);
  const checked = count(done);
  const missing = sumValues(todo.map(missingValue));
  const chosen = todo.filter(e => e.status === 'pending' && selected.includes(e.key));
  const totalMatches = summary.difference !== undefined && Math.abs(summary.difference) < 0.005;
  // Enquanto a análise é refeita, os dados da tela podem estar velhos: não deixa incluir de novo
  const busy = state.isAnalyzing;

  const save = async (actions: ReconcileAction[]) => {
    await saveActions(actions, { state, onAdd, onUpdate }, lines => resolve(lines, 'same'));
    setSelected([]);
  };

  const listClass = view === 'grid' ? "grid gap-2 grid-cols-[repeat(auto-fill,minmax(150px,1fr))]" : "flex flex-col gap-2";
  const renderCard = (entry: Entry) => (
    <EntryCard
      key={entry.key}
      entry={entry}
      isGrid={view === 'grid'}
      busy={busy}
      isSelected={selected.includes(entry.key)}
      onToggle={() => setSelected(current => current.includes(entry.key) ? current.filter(k => k !== entry.key) : [...current, entry.key])}
      onReview={() => setReviewing([entry])}
      onIgnore={() => ignoreEntry(state, invoice.key, entry)}
      onLink={() => setLinking(entry)}
      onResolve={(answer, remember) => answerEntry(state, invoice.key, entry, answer, remember)}
    />
  );

  return (
    <div className={cn("max-w-4xl mx-auto space-y-3", chosen.length > 0 && "pb-20")}>
      {onBack && (
        <button type="button" onClick={onBack} className="min-h-[44px] flex items-center gap-1 -ml-1 pr-2 text-sm font-bold text-accent underline decoration-edge underline-offset-4 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">
          <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          Todas as faturas
        </button>
      )}

      <div className="flex items-center gap-3">
        <CardThumb name={cardName} />
        <div className="min-w-0 mr-auto">
          <h2 className="font-bold font-display text-lg capitalize">Fatura de {monthLabel}</h2>
          <p className="text-sm text-muted truncate">{cardName} · {result.bank}</p>
        </div>
        {busy && (
          <span role="status" className="flex items-center gap-1.5 text-xs text-muted">
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> Atualizando…
          </span>
        )}
        <button type="button" onClick={() => state.setShowLinks(true)} className="min-h-[44px] px-2 text-sm font-bold text-accent underline decoration-edge underline-offset-4 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">
          Vínculos ({state.links.length})
        </button>
        {!onBack && (
          <button type="button" onClick={state.reset} className="min-h-[44px] px-2 text-sm font-bold text-accent underline decoration-edge underline-offset-4 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">
            Trocar
          </button>
        )}
      </div>

      <section className="card-elevated border border-accent/40 rounded-2xl p-5 bg-gradient-to-br from-accent/15 to-surface">
        <p className="text-sm text-soft">Falta registrar</p>
        <p className="text-4xl font-bold font-display tabular-nums break-words">{formatCurrency(missing)}</p>
        <div role="progressbar" aria-label="Compras conferidas" aria-valuemin={0} aria-valuemax={all} aria-valuenow={checked} className="h-2 mt-3 mb-1.5 rounded-full bg-ink/10 overflow-hidden">
          <div className="h-full rounded-full bg-ok transition-all" style={{ width: `${all ? checked / all * 100 : 0}%` }} />
        </div>
        <div className="flex flex-wrap justify-between gap-x-3 text-xs text-muted">
          <span>{checked} de {all} compras conferidas{ignored.length > 0 && ` · ${count(ignored)} ignorada(s)`}</span>
          <span className="tabular-nums">Total {formatCurrency(summary.net)}</span>
        </div>
      </section>

      {result.genericReading && (
        <p role="alert" className="flex items-start gap-2 p-3 rounded-xl border border-warn/40 bg-warn/10 text-sm text-warn">
          <TriangleAlert className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            Leitura genérica: confira cada compra com o PDF antes de incluir
            {totalMatches ? '.' : ', porque o total lido não bateu e pode faltar ou sobrar linha.'}
          </span>
        </p>
      )}

      {summary.difference !== undefined && (
        <p className={cn("flex items-start gap-2 text-sm", totalMatches ? "text-ok" : "text-warn")}>
          {totalMatches
            ? <CircleCheck className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            : <TriangleAlert className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />}
          {totalMatches ? 'Bate com o total que você informou.' : `Diferença de ${formatCurrency(summary.difference)} para o total informado.`}
        </p>
      )}

      <div role="group" aria-label="O que mostrar" className="grid grid-cols-2 gap-1 p-1 bg-surface border border-line rounded-2xl">
        {([['todo', `Resolver (${todo.length})`], ['done', `Conferidas (${done.length})`]] as const).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}
            className={cn("min-h-[44px] rounded-xl text-sm font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-accent", tab === id ? "bg-raised text-ink" : "text-muted")}>
            {label}
          </button>
        ))}
      </div>

      <div role="group" aria-label="Modo de exibição" className="flex justify-end gap-1">
        {([['grid', 'Grade', LayoutGrid], ['list', 'Lista', List]] as const).map(([id, label, Icon]) => (
          <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}
            className={cn("min-h-[44px] flex items-center gap-1.5 px-3 rounded-xl border text-sm font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-accent", view === id ? "bg-accent/15 border-accent text-ink" : "border-line text-muted")}>
            <Icon className="w-4 h-4" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      {tab === 'todo' && todo.length === 0 && (
        <div className="bg-surface border border-line rounded-2xl p-8 text-center">
          <CircleCheck className="w-8 h-8 mx-auto text-ok" aria-hidden="true" />
          <p className="font-bold mt-2">{ignored.length > 0 ? 'Nada mais a resolver' : 'Fatura toda conferida'}</p>
          <p className="text-sm text-muted">{ignored.length > 0 ? 'O que você ignorou está logo abaixo.' : 'Nada ficou sem anotar.'}</p>
        </div>
      )}

      {tab === 'todo' && SECTIONS.map(section => {
        const items = todo.filter(e => e.status === section.status);
        if (items.length === 0) return null;
        return (
          <section key={section.status}>
            <h3 className="flex justify-between gap-3 px-0.5 mt-4 mb-2 text-xs font-bold uppercase tracking-wider text-muted">
              <span>{section.title} · {items.length}</span>
              <span className="tabular-nums">{formatCurrency(sumValues(items.map(e => e.status === 'possible' ? entryTotal(e) : missingValue(e))))}</span>
            </h3>
            <ul className={listClass}>{items.map(renderCard)}</ul>
          </section>
        );
      })}

      {tab === 'done' && (done.length === 0
        ? <p className="text-sm text-muted text-center py-6">Nada conferido ainda.</p>
        : <ul className={listClass}>{done.map(renderCard)}</ul>)}

      <IgnoredList items={ignored.map(entry => ({ key: entry.key, entry, onRestore: () => restoreEntry(state, invoice.key, entry) }))} />

      {refunds.length > 0 && (
        <Collapsed title={`Estornos (${refunds.length})`}>
          {refunds.map(refund => (
            <li key={refund.line}>
              <SimpleLine
                title={refund.description}
                value={-refund.value}
                detail={[
                  REFUND_LABELS[refund.kind],
                  refund.purchaseDescription && `${refund.purchaseDescription} (${formatCurrency(refund.purchaseValue ?? 0)})`,
                  refund.remaining !== 0 && `sobra ${formatCurrency(refund.remaining)}`,
                ].filter(Boolean).join(' · ')}
              />
            </li>
          ))}
        </Collapsed>
      )}

      {onlyInApp.length > 0 && (
        <Collapsed title={`Só no app (${onlyInApp.length})`}>
          {onlyInApp.map((item, i) => (
            <li key={i}>
              <SimpleLine title={item.description} value={item.value} detail={`${shortDate(item.date)}${item.possibleDuplicate ? ' · possível duplicidade' : ''}`} />
            </li>
          ))}
        </Collapsed>
      )}

      {tab === 'todo' && chosen.length > 0 && createPortal(
        <div className="fixed inset-x-0 z-40 px-3" style={{ bottom: 'calc(env(safe-area-inset-bottom) + 92px)' }}>
          <div className="max-w-md mx-auto flex items-center gap-3 p-2.5 pl-4 rounded-2xl bg-raised border border-accent shadow-lift">
            <p className="flex-1 text-sm">
              <strong>{chosen.length} selecionada{chosen.length > 1 ? 's' : ''}</strong>
              <span className="block tabular-nums">{formatCurrency(sumValues(chosen.map(missingValue)))}</span>
            </p>
            <button type="button" disabled={busy} onClick={() => setReviewing(chosen)} className={primaryButtonClass}>Incluir no app</button>
          </div>
        </div>,
        document.body,
      )}

      {linking && (
        <ReconcileLinkModal state={state} entry={linking} transactions={month.transactions} hiddenCategories={month.hiddenCategories} onClose={() => setLinking(null)} />
      )}

      {reviewing && (
        <ReconcileReviewModal
          entries={reviewing}
          cardId={result.cardId}
          monthKey={monthKey}
          transactions={month.transactions}
          hiddenCategories={month.hiddenCategories}
          sharedPercent={month.sharedPercent}
          tags={tags}
          onCreateTag={onCreateTag}
          onConfirm={save}
          onClose={() => setReviewing(null)}
        />
      )}
    </div>
  );
};
