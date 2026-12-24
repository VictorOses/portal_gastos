import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, CircleCheck, Ellipsis, Loader2, TriangleAlert } from 'lucide-react';
import { cn, formatCurrency } from '../lib/utils';
import { differentValue, missingValue, SourcedEntry, sumValues } from '../lib/reconcile';
import { Invoice, ReadInvoice, summarize } from '../lib/reconcileOverview';
import { InvoiceRefundKind } from '../types';
import { CardThumb } from './CardThumb';
import { answerEntry, ignoreEntry, removeFromApp, restoreEntry, saveActions, updateValue } from './reconcileActions';
import { ReconcileCharts } from './ReconcileCharts';
import { DoneRow, IgnoredList, linkClass, listClass, PendingRow, primaryButtonClass, QuestionCard, SimpleLine } from './ReconcileEntryCard';
import { ReconcileLinkModal } from './ReconcileLinkModal';
import { ReconcileOnlyInApp } from './ReconcileOnlyInApp';
import { ReconcileReviewModal } from './ReconcileReviewModal';
import { ReconcileSwapModal } from './ReconcileSwapModal';
import type { ReconcileViewProps } from './ReconcileView';

interface ReconcileOverviewProps extends ReconcileViewProps {
  invoices: Invoice[];
}

type Tab = 'todo' | 'done' | 'only';

const REFUND_LABELS: Record<InvoiceRefundKind, string> = {
  cancelled: 'anulou a compra',
  suggested: 'parece anular: confirme',
  partial: 'estorno de parte da compra',
  unmatched: 'sem compra nesta fatura',
};

const focusClass = "focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";
const keyOf = ({ invoiceKey, entry }: SourcedEntry) => `${invoiceKey}-${entry.key}`;
/** Valor diferente vem primeiro, depois as confirmações e os grupos que não batem */
const questionOrder = ({ entry }: SourcedEntry) => differentValue(entry) ? 0 : entry.status === 'possible' ? 1 : 2;

/** Resultado da conferência: o que falta em todas as faturas enviadas, numa lista só */
export function ReconcileOverview(props: ReconcileOverviewProps) {
  const { state, cards, monthKey, monthLabel, month, tags, onCreateTag, invoices } = props;
  const [filter, setFilter] = useState('');
  const [tab, setTab] = useState<Tab>('todo');
  const [selected, setSelected] = useState<string[]>([]);
  const [openRow, setOpenRow] = useState('');
  const [reviewing, setReviewing] = useState<SourcedEntry[] | null>(null);
  const [linking, setLinking] = useState<SourcedEntry | null>(null);
  const [isSwapping, setIsSwapping] = useState(false);
  // Enquanto a análise é refeita, os dados da tela podem estar velhos: não deixa incluir de novo
  const busy = state.isAnalyzing;

  const nameOf = (cardId: string) => cards.find(c => c.id === cardId)?.name ?? 'Cartão';
  const summaries = invoices
    .filter((i): i is ReadInvoice => !!i.analysis)
    .map(invoice => ({ invoice, cardName: nameOf(invoice.cardId), ...summarize(invoice) }));
  const isSingle = invoices.length === 1;
  const shown = summaries.some(s => s.invoice.key === filter) ? summaries.filter(s => s.invoice.key === filter) : summaries;
  const isFiltered = shown.length < summaries.length;

  const sourced = (list: typeof summaries, pick: 'todo' | 'done' | 'ignored'): SourcedEntry[] =>
    list.flatMap(s => s[pick].map(entry => ({ entry, invoiceKey: s.invoice.key, cardId: s.invoice.cardId })));
  const todo = sourced(shown, 'todo');
  const pending = todo.filter(s => s.entry.status === 'pending');
  const questions = todo.filter(s => s.entry.status !== 'pending').sort((a, b) => questionOrder(a) - questionOrder(b));
  const done = sourced(shown, 'done');
  const ignored = sourced(shown, 'ignored');
  const refunds = shown.flatMap(s => s.invoice.analysis.refunds.map(refund => ({ refund, key: `${s.invoice.key}-${refund.line}`, cardName: s.cardName })));
  const onlyInApp = shown.flatMap(s => s.onlyInApp.map(item => ({ ...item, cardName: s.cardName })));
  const duplicates = onlyInApp.filter(i => i.possibleDuplicate).length;

  const missing = sumValues(shown.map(s => s.missing));
  const all = shown.reduce((total, s) => total + s.all, 0);
  const checked = shown.reduce((total, s) => total + s.checked, 0);
  // A seleção vale para todos os cartões, mesmo com o filtro ligado
  const chosen = sourced(summaries, 'todo').filter(s => s.entry.status === 'pending' && selected.includes(keyOf(s)));
  const isAllSelected = pending.every(s => selected.includes(keyOf(s)));

  const toggle = (key: string) => setSelected(current => current.includes(key) ? current.filter(k => k !== key) : [...current, key]);
  const toggleAll = () => {
    const keys = pending.map(keyOf);
    setSelected(current => isAllSelected ? current.filter(k => !keys.includes(k)) : [...new Set([...current, ...keys])]);
  };

  return (
    <div className={cn("max-w-5xl mx-auto space-y-3", chosen.length > 0 && "pb-20")}>
      <div className="flex items-center gap-2">
        <h2 className="min-w-0 mr-auto font-bold font-display text-xl">{isSingle ? 'Fatura' : 'Faturas'} de {monthLabel}</h2>
        {busy && (
          <span role="status" className="flex items-center gap-1.5 text-xs text-muted">
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> Atualizando…
          </span>
        )}
        <OptionsMenu options={[
          { label: `Vínculos salvos (${state.links.length})`, onSelect: () => state.setShowLinks(true) },
          { label: isSingle ? 'Trocar a fatura' : 'Trocar as faturas', onSelect: () => setIsSwapping(true) },
        ]} />
      </div>

      <div className="grid gap-3 lg:gap-x-6 lg:grid-cols-[320px_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
        <section className="self-start card-elevated bg-surface border border-line rounded-2xl p-4">
          <div className="px-1">
            <p className="text-sm text-soft">
              Falta registrar{isFiltered ? ` no ${shown[0].cardName}` : summaries.length < invoices.length && ' (só nas faturas lidas)'}
            </p>
            <p className="text-4xl font-bold font-display tabular-nums whitespace-nowrap">{formatCurrency(missing)}</p>
            <div role="progressbar" aria-label="Compras conferidas" aria-valuemin={0} aria-valuemax={all} aria-valuenow={checked} className="h-2 mt-3 mb-1.5 rounded-full bg-ink/10 overflow-hidden">
              <div className="h-full rounded-full bg-ok transition-all" style={{ width: `${all ? checked / all * 100 : 0}%` }} />
            </div>
            <p className="text-xs text-muted">{checked} de {all} compras conferidas</p>
          </div>
          <ul className="mt-3 pt-2 border-t border-line space-y-1">
            {invoices.map(invoice => {
              const summary = summaries.find(s => s.invoice.key === invoice.key);
              return (
                <li key={invoice.key}>
                  {summary ? (
                    <InvoiceRow
                      summary={summary}
                      isActive={isFiltered && filter === invoice.key}
                      onToggle={summaries.length > 1 ? () => setFilter(current => current === invoice.key ? '' : invoice.key) : undefined}
                    />
                  ) : (
                    <div className="p-2">
                      <p className="text-sm font-bold break-words">{nameOf(invoice.cardId)}</p>
                      <p className="text-xs text-muted break-words">{invoice.fileName}</p>
                      <p role="alert" className="mt-1 text-sm text-bad break-words">{invoice.error}</p>
                      <button type="button" onClick={state.edit} className={cn(linkClass, "-ml-2")}>Corrigir e reenviar</button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <div className="min-w-0 space-y-3 lg:col-start-2 lg:row-start-1 lg:row-span-2">
          <div role="group" aria-label="O que mostrar" className="flex gap-0.5 p-1 bg-surface border border-line rounded-2xl">
            {([['todo', 'Resolver', todo.length], ['done', 'Conferidas', done.length], ['only', 'Só no app', onlyInApp.length]] as const).map(([id, label, count]) => (
              <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}
                className={cn("flex-auto min-h-[44px] px-1 rounded-xl text-[13px] sm:text-sm font-bold whitespace-nowrap", focusClass, tab === id ? "bg-raised text-ink ring-1 ring-inset ring-edge/60" : "text-muted")}>
                {label} ({count})
              </button>
            ))}
          </div>

          {tab === 'todo' && (
            <>
              {duplicates > 0 && (
                <button type="button" onClick={() => setTab('only')} className={cn("w-full min-h-[48px] flex items-center gap-2.5 px-4 py-2 rounded-xl bg-warn/10 text-left text-sm", focusClass)}>
                  <TriangleAlert className="w-4 h-4 shrink-0 text-warn" aria-hidden="true" />
                  <span className="flex-1">{duplicates > 1 ? `${duplicates} gastos parecem repetidos no app` : '1 gasto parece repetido no app'}</span>
                  <ChevronRight className="w-4 h-4 shrink-0 text-muted" aria-hidden="true" />
                </button>
              )}

              {todo.length === 0 && (
                <div className="bg-surface border border-line rounded-2xl p-8 text-center">
                  <CircleCheck className="w-8 h-8 mx-auto text-ok" aria-hidden="true" />
                  <p className="font-bold mt-2">
                    {ignored.length > 0 ? 'Nada mais a resolver'
                      : isFiltered ? `${shown[0].cardName}: tudo conferido`
                      : summaries.length < invoices.length ? 'Nada pendente nas faturas lidas' : 'Tudo conferido'}
                  </p>
                  <p className="text-sm text-muted">{ignored.length > 0 ? 'O que você ignorou está logo abaixo.' : 'Nada ficou sem anotar.'}</p>
                </div>
              )}

              {questions.length > 0 && (
                <section>
                  <h3 className="min-h-[36px] flex items-center px-1 text-sm font-bold text-soft">Precisam de resposta · {questions.length}</h3>
                  <ul className="grid gap-2 sm:grid-cols-[repeat(auto-fill,minmax(290px,1fr))]">
                    {questions.map(source => (
                      <QuestionCard
                        key={keyOf(source)}
                        cardName={nameOf(source.cardId)}
                        entry={source.entry}
                        busy={busy}
                        onUpdateValue={() => void updateValue(props, source)}
                        onComplete={() => setReviewing([source])}
                        onResolve={(answer, remember) => void answerEntry(state, source, answer, remember)}
                        onIgnore={() => ignoreEntry(state, source)}
                        onLink={() => setLinking(source)}
                      />
                    ))}
                  </ul>
                </section>
              )}

              {pending.length > 0 && (
                <section>
                  <div className="flex items-center justify-between gap-2 pl-1">
                    <h3 className="text-sm font-bold text-soft">Não registradas · {pending.length}</h3>
                    <button type="button" onClick={toggleAll} className={linkClass}>{isAllSelected ? 'Desmarcar todas' : 'Marcar todas'}</button>
                  </div>
                  <ul className={listClass}>
                    {pending.map(source => {
                      const key = keyOf(source);
                      return (
                        <PendingRow
                          key={key}
                          cardName={nameOf(source.cardId)}
                          entry={source.entry}
                          busy={busy}
                          isSelected={selected.includes(key)}
                          isOpen={openRow === key}
                          onToggle={() => toggle(key)}
                          onOpen={() => setOpenRow(current => current === key ? '' : key)}
                          onInclude={() => setReviewing([source])}
                          onIgnore={() => ignoreEntry(state, source)}
                          onLink={() => setLinking(source)}
                        />
                      );
                    })}
                  </ul>
                </section>
              )}

              <IgnoredList items={ignored.map(source => ({
                key: keyOf(source), entry: source.entry, cardName: nameOf(source.cardId), onRestore: () => restoreEntry(state, source),
              }))} />
            </>
          )}

          {tab === 'done' && (
            <>
              {done.length === 0
                ? <p className="py-6 text-center text-sm text-muted">Nada conferido ainda.</p>
                : <ul className={listClass}>{done.map(source => <DoneRow key={keyOf(source)} cardName={nameOf(source.cardId)} entry={source.entry} />)}</ul>}
              {refunds.length > 0 && (
                <section>
                  <h3 className="min-h-[36px] flex items-center px-1 text-sm font-bold text-soft">Estornos · {refunds.length}</h3>
                  <ul className={listClass}>
                    {refunds.map(({ refund, key, cardName }) => (
                      <li key={key} className="px-4">
                        <SimpleLine
                          title={refund.description}
                          value={-refund.value}
                          detail={[
                            cardName,
                            REFUND_LABELS[refund.kind],
                            refund.purchaseDescription && `${refund.purchaseDescription} (${formatCurrency(refund.purchaseValue ?? 0)})`,
                            refund.remaining !== 0 && `sobra ${formatCurrency(refund.remaining)}`,
                          ].filter(Boolean).join(' · ')}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}

          {tab === 'only' && <ReconcileOnlyInApp items={onlyInApp} busy={busy} onRemove={item => removeFromApp(props, item)} />}
        </div>

        <div className="min-w-0 self-start lg:col-start-1 lg:row-start-2">
          <ReconcileCharts invoices={summaries.map(s => s.invoice)} monthKey={monthKey} nameOf={nameOf} />
        </div>
      </div>

      {tab === 'todo' && chosen.length > 0 && !reviewing && createPortal(
        <div className="fixed inset-x-0 z-40 px-3 bottom-[calc(env(safe-area-inset-bottom)+92px)] lg:bottom-6">
          <div className="max-w-md mx-auto flex items-center gap-3 p-2.5 pl-4 rounded-2xl bg-raised border border-accent shadow-lift">
            <p className="flex-1 text-sm" aria-live="polite">
              <strong>{chosen.length} marcada{chosen.length > 1 && 's'}</strong>
              <span className="block tabular-nums">{formatCurrency(sumValues(chosen.map(s => missingValue(s.entry))))}</span>
            </p>
            <button type="button" disabled={busy} onClick={() => setReviewing(chosen)} className={primaryButtonClass}>Incluir no app</button>
          </div>
        </div>,
        document.body,
      )}

      {isSwapping && <ReconcileSwapModal onConfirm={state.reset} onClose={() => setIsSwapping(false)} />}

      {linking && (
        <ReconcileLinkModal state={state} entry={linking.entry} transactions={month.transactions} hiddenCategories={month.hiddenCategories} onClose={() => setLinking(null)} />
      )}

      {reviewing && (
        <ReconcileReviewModal
          entries={reviewing}
          monthKey={monthKey}
          transactions={month.transactions}
          hiddenCategories={month.hiddenCategories}
          sharedPercent={month.sharedPercent}
          tags={tags}
          onCreateTag={onCreateTag}
          onConfirm={async actions => {
            await saveActions(actions, props);
            const included = reviewing.map(keyOf);
            setSelected(current => current.filter(k => !included.includes(k)));
          }}
          onClose={() => setReviewing(null)}
        />
      )}
    </div>
  );
}

type Summary = { invoice: ReadInvoice; cardName: string } & ReturnType<typeof summarize>;

/** Uma fatura no resumo; com várias, tocar mostra só as compras dela */
function InvoiceRow({ summary, isActive, onToggle }: { summary: Summary; isActive: boolean; onToggle?: () => void }) {
  const { analysis } = summary.invoice;
  const { difference } = analysis.summary;
  const isMismatch = difference !== undefined && Math.abs(difference) >= 0.005;
  const content = (
    <>
      <CardThumb name={summary.cardName} size="sm" className="w-9" />
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-bold break-words">{summary.cardName}</span>
        <span className="block text-xs text-muted">{summary.checked} de {summary.all} conferidas</span>
      </span>
      <span className={cn("text-sm font-bold tabular-nums whitespace-nowrap", summary.todo.length === 0 ? "text-ok" : summary.missing > 0 ? "text-bad" : "text-warn")}>
        {summary.todo.length === 0 ? 'Conferida' : summary.missing > 0 ? formatCurrency(summary.missing) : 'Confirmar'}
      </span>
    </>
  );
  const rowClass = "w-full min-h-[52px] flex items-center gap-3 px-2 py-1.5 rounded-xl text-left";
  return (
    <>
      {onToggle
        ? <button type="button" aria-pressed={isActive} onClick={onToggle} className={cn(rowClass, "transition-colors", focusClass, isActive ? "bg-accent/15 ring-1 ring-inset ring-accent" : "hover:bg-raised")}>{content}</button>
        : <div className={rowClass}>{content}</div>}
      {(analysis.genericReading || isMismatch) && (
        <p className="flex items-start gap-1.5 px-2 pb-1.5 text-xs text-warn">
          <TriangleAlert className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            {isMismatch && `Diferença de ${formatCurrency(difference)} para o total informado: pode faltar ou sobrar compra. `}
            {analysis.genericReading && 'Leitura genérica: confira com o PDF antes de incluir.'}
          </span>
        </p>
      )}
    </>
  );
}

function OptionsMenu({ options }: { options: { label: string; onSelect: () => void }[] }) {
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const closeOutside = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setIsOpen(false);
    };
    const closeOnEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setIsOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEsc);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEsc);
    };
  }, [isOpen]);

  return (
    <div ref={ref} className="relative shrink-0">
      <button ref={buttonRef} type="button" aria-label="Mais opções da conferência" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}
        className={cn("w-11 h-11 flex items-center justify-center rounded-xl text-soft hover:bg-raised", focusClass)}>
        <Ellipsis className="w-5 h-5" aria-hidden="true" />
      </button>
      {isOpen && (
        <ul className="absolute right-0 top-12 z-30 w-60 p-1.5 bg-surface border border-edge rounded-2xl shadow-lift">
          {options.map(option => (
            <li key={option.label}>
              <button type="button" className={cn("w-full min-h-[44px] px-3 text-left text-sm font-bold rounded-xl hover:bg-raised", focusClass)}
                onClick={() => {
                  setIsOpen(false);
                  option.onSelect();
                }}>
                {option.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
