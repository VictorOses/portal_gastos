import React, { useState } from 'react';
import { ChevronRight, CircleCheck, Loader2, TriangleAlert } from 'lucide-react';
import { cn, formatCurrency } from '../lib/utils';
import { Entry, ReconcileAction, sumValues } from '../lib/reconcile';
import { forecastInstallments, Invoice, ReadInvoice, summarize, topMerchants } from '../lib/reconcileOverview';
import { Collapsed, EntryCard, IgnoredList, SimpleLine } from './ReconcileEntryCard';
import { ReconcileReviewModal } from './ReconcileReviewModal';
import type { ReconcileViewProps } from './ReconcileView';
import { ReconcileLinkModal } from './ReconcileLinkModal';
import { answerEntry, ignoreEntry, restoreEntry, saveActions } from './reconcileActions';
import { CardThumb } from './CardThumb';

interface ReconcileOverviewProps extends ReconcileViewProps {
  invoices: Invoice[];
  onOpen: (key: string) => void;
}

const linkClass = "min-h-[44px] px-2 text-sm font-bold text-accent-soft rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";
const chipClass = (active: boolean) => cn(
  "min-h-[44px] px-3 rounded-full border text-sm font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-accent",
  active ? "bg-accent/15 border-accent text-white" : "border-line text-gray-400",
);

/** Painel que reúne as faturas enviadas */
export function ReconcileOverview({ state, cards, monthKey, monthLabel, month, tags, onCreateTag, onAdd, onUpdate, invoices, onOpen }: ReconcileOverviewProps) {
  const [filter, setFilter] = useState('');
  const [reviewing, setReviewing] = useState<{ invoice: ReadInvoice; entry: Entry } | null>(null);
  const [linking, setLinking] = useState<Entry | null>(null);
  // Enquanto a análise é refeita, os dados da tela podem estar velhos: não deixa incluir de novo
  const busy = state.isAnalyzing;

  const read = invoices.filter((i): i is ReadInvoice => !!i.analysis);
  const summaries = read.map(invoice => ({ invoice, ...summarize(invoice) }));
  const nameOf = (cardId: string) => cards.find(c => c.id === cardId)?.name ?? 'Cartão';

  const missing = sumValues(summaries.map(s => s.missing));
  const all = summaries.reduce((total, s) => total + s.all, 0);
  const checked = summaries.reduce((total, s) => total + s.checked, 0);
  const todoCount = summaries.reduce((total, s) => total + s.todo.length, 0);
  const ignored = summaries.flatMap(s => s.ignored.map(entry => ({
    key: `${s.invoice.key}-${entry.key}`,
    entry,
    source: nameOf(s.invoice.cardId),
    onRestore: () => restoreEntry(state, s.invoice.key, entry),
  })));

  const activeFilter = summaries.some(s => s.invoice.key === filter && s.todo.length > 0) ? filter : '';
  const pending = summaries
    .filter(s => !activeFilter || s.invoice.key === activeFilter)
    .flatMap(s => s.todo.map(entry => ({ invoice: s.invoice, entry })));

  return (
    <div className="max-w-5xl mx-auto space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 mr-auto">
          <h2 className="font-bold font-display text-lg capitalize">Faturas de {monthLabel}</h2>
          <p className="text-sm text-gray-400">{read.length} de {invoices.length} faturas lidas</p>
        </div>
        {busy && (
          <span role="status" className="flex items-center gap-1.5 text-xs text-gray-400">
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> Atualizando…
          </span>
        )}
        <button type="button" onClick={() => state.setShowLinks(true)} className={linkClass}>Vínculos ({state.links.length})</button>
        <button type="button" onClick={state.reset} className={linkClass}>Trocar</button>
      </div>

      <section className="card-elevated border border-accent/40 rounded-2xl p-5 bg-gradient-to-br from-indigo-950 to-surface">
        <p className="text-sm text-gray-300">Falta registrar{read.length < invoices.length && ' (só nas faturas lidas)'}</p>
        <p className="text-4xl font-bold font-display tabular-nums break-words">{formatCurrency(missing)}</p>
        <div role="progressbar" aria-label="Compras conferidas" aria-valuemin={0} aria-valuemax={all} aria-valuenow={checked} className="h-2 mt-3 mb-1.5 rounded-full bg-white/10 overflow-hidden">
          <div className="h-full rounded-full bg-emerald-300 transition-all" style={{ width: `${all ? checked / all * 100 : 0}%` }} />
        </div>
        <p className="text-xs text-gray-400">{checked} de {all} compras conferidas{ignored.length > 0 && ` · ${ignored.reduce((total, i) => total + i.entry.purchases.length, 0)} ignorada(s)`}</p>
        <dl className="grid grid-cols-3 gap-2 mt-4">
          {[
            ['Total das faturas', formatCurrency(sumValues(summaries.map(s => s.total)))],
            ['Já anotado', formatCurrency(sumValues(summaries.map(s => s.noted)))],
            ['Pendências', String(todoCount)],
          ].map(([label, value]) => (
            <div key={label} className="min-w-0 p-2.5 rounded-xl bg-white/5">
              <dt className="text-[11px] text-gray-400">{label}</dt>
              <dd className="text-sm font-bold tabular-nums break-words">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <ul className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(240px,1fr))]">
        {invoices.map(invoice => {
          const summary = summaries.find(s => s.invoice.key === invoice.key);
          if (!summary) {
            return (
              <li key={invoice.key} className="flex flex-col p-4 bg-surface border border-rose-400/40 rounded-2xl">
                <p className="font-bold break-words">{nameOf(invoice.cardId)}</p>
                <p className="text-xs text-gray-400 break-words">{invoice.fileName}</p>
                <p role="alert" className="mt-2 text-sm text-rose-300 break-words">{invoice.error}</p>
                <button type="button" onClick={state.edit} className={cn(linkClass, "self-start -ml-2 mt-auto")}>Corrigir e reenviar</button>
              </li>
            );
          }
          const { analysis } = summary.invoice;
          const mismatch = Math.abs(analysis.summary.difference ?? 0) >= 0.005;
          return (
            <li key={invoice.key} className="flex flex-col p-4 bg-surface border border-line rounded-2xl">
              <CardThumb name={nameOf(invoice.cardId)} className="mb-2" />
              <p className="font-bold break-words">{nameOf(invoice.cardId)}</p>
              <p className="text-xs text-gray-400">{analysis.bank}</p>
              <p className="mt-2 text-xl font-bold font-display tabular-nums">{formatCurrency(summary.total)}</p>
              <p className="text-xs text-gray-400">{summary.checked} de {summary.all} compras conferidas</p>
              <div className="h-1.5 mt-2 rounded-full bg-white/10 overflow-hidden" aria-hidden="true">
                <div className="h-full rounded-full bg-emerald-300" style={{ width: `${summary.all ? summary.checked / summary.all * 100 : 0}%` }} />
              </div>
              <p className={cn("mt-2 text-sm font-bold", summary.todo.length === 0 ? "text-emerald-300" : summary.missing > 0 ? "text-rose-300" : "text-amber-300")}>
                {summary.todo.length === 0 ? 'Conferida' : summary.missing > 0 ? `Falta ${formatCurrency(summary.missing)}` : 'Há compras para confirmar'}
              </p>
              {(analysis.genericReading || mismatch) && (
                <p className="flex items-start gap-1.5 mt-1 text-xs text-amber-300">
                  <TriangleAlert className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                  {mismatch ? `Diferença de ${formatCurrency(analysis.summary.difference!)} para o total informado` : 'Leitura genérica: confira com o PDF'}
                </p>
              )}
              <button type="button" onClick={() => onOpen(invoice.key)} className={cn(linkClass, "self-start flex items-center gap-1 -ml-2 mt-auto")}>
                Abrir fatura <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>

      <div className="grid gap-3 md:grid-cols-2 md:items-start">
        <div className="min-w-0 space-y-3">
          <Section title="O que falta registrar">
            {todoCount === 0 ? (
              <div className="py-4 text-center">
                <CircleCheck className="w-8 h-8 mx-auto text-emerald-300" aria-hidden="true" />
                <p className="font-bold mt-2">{read.length < invoices.length ? 'Nada pendente nas faturas lidas' : ignored.length > 0 ? 'Nada mais a resolver' : 'Tudo conferido'}</p>
              </div>
            ) : (
              <>
                <div role="group" aria-label="Filtrar por cartão" className="flex flex-wrap gap-1.5 mb-3">
                  <button type="button" aria-pressed={!activeFilter} onClick={() => setFilter('')} className={chipClass(!activeFilter)}>Todas ({todoCount})</button>
                  {summaries.filter(s => s.todo.length > 0).map(s => (
                    <button key={s.invoice.key} type="button" aria-pressed={activeFilter === s.invoice.key} onClick={() => setFilter(s.invoice.key)} className={chipClass(activeFilter === s.invoice.key)}>
                      {nameOf(s.invoice.cardId)} ({s.todo.length})
                    </button>
                  ))}
                </div>
                <ul className="flex flex-col gap-2">
                  {pending.map(({ invoice, entry }) => (
                    <EntryCard
                      key={`${invoice.key}-${entry.key}`}
                      source={nameOf(invoice.cardId)}
                      entry={entry}
                      isGrid={false}
                      busy={busy}
                      onReview={() => setReviewing({ invoice, entry })}
                      onIgnore={() => ignoreEntry(state, invoice.key, entry)}
                      onLink={() => setLinking(entry)}
                      onResolve={(answer, remember) => answerEntry(state, invoice.key, entry, answer, remember)}
                    />
                  ))}
                </ul>
                <p className="mt-3 text-xs text-gray-400">Para incluir várias de uma vez ou ver estornos e “só no app”, abra a fatura.</p>
              </>
            )}
          </Section>
          <IgnoredList items={ignored} />
          <Installments invoices={read} monthKey={monthKey} nameOf={nameOf} />
        </div>

        <div className="min-w-0 space-y-3">
          <Section title="Quanto cada cartão pesa">
            <Bars items={[...summaries].sort((a, b) => b.total - a.total).map(s => ({ key: s.invoice.key, label: nameOf(s.invoice.cardId), value: s.total }))} />
          </Section>
          <Section title="Onde você mais gastou">
            <Bars items={topMerchants(read).map(m => ({ key: m.key, label: m.count > 1 ? `${m.name} · ${m.count}x` : m.name, value: m.value }))} />
            <p className="mt-3 text-xs text-gray-400">Compras das faturas lidas, sem descontar estornos.</p>
          </Section>
        </div>
      </div>

      {linking && (
        <ReconcileLinkModal state={state} entry={linking} transactions={month.transactions} hiddenCategories={month.hiddenCategories} onClose={() => setLinking(null)} />
      )}

      {reviewing && (
        <ReconcileReviewModal
          entries={[reviewing.entry]}
          cardId={reviewing.invoice.cardId}
          monthKey={monthKey}
          transactions={month.transactions}
          hiddenCategories={month.hiddenCategories}
          sharedPercent={month.sharedPercent}
          tags={tags}
          onCreateTag={onCreateTag}
          onConfirm={(actions: ReconcileAction[]) => saveActions(actions, { state, onAdd, onUpdate }, lines => state.resolve(reviewing.invoice.key, lines, 'same'))}
          onClose={() => setReviewing(null)}
        />
      )}
    </div>
  );
}

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="bg-surface border border-line rounded-2xl p-4">
    <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-gray-400">{title}</h3>
    {children}
  </section>
);

/** Barras horizontais de uma só cor; nome e valor sempre escritos */
function Bars({ items }: { items: { key: string; label: string; value: number }[] }) {
  const max = Math.max(...items.map(i => i.value), 0);
  if (items.length === 0) return <p className="text-sm text-gray-400">Sem compras.</p>;
  return (
    <ul className="space-y-3">
      {items.map(item => (
        <li key={item.key}>
          <div className="flex justify-between gap-3 text-sm">
            <span className="min-w-0 break-words">{item.label}</span>
            <span className="font-bold tabular-nums whitespace-nowrap">{formatCurrency(item.value)}</span>
          </div>
          <div className="h-2 mt-1 rounded bg-white/5" aria-hidden="true">
            <div className="h-full rounded bg-accent" style={{ width: `${max > 0 ? Math.max(item.value, 0) / max * 100 : 0}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Installments({ invoices, monthKey, nameOf }: { invoices: ReadInvoice[]; monthKey: string; nameOf: (cardId: string) => string }) {
  const [chosen, setChosen] = useState(0);
  const { items, columns } = forecastInstallments(invoices, monthKey);
  const max = Math.max(...columns.map(c => c.value), 0);
  return (
    <Section title="Parcelas já comprometidas">
      {items.length === 0 ? <p className="text-sm text-gray-400">Nenhuma parcela continua nos próximos meses.</p> : (
        <>
          <p className="text-sm" aria-live="polite">
            <span className="capitalize">{columns[chosen].name}</span>: <strong className="tabular-nums">{formatCurrency(columns[chosen].value)}</strong>
          </p>
          <div className="grid grid-cols-6 gap-0.5 mt-2">
            {columns.map((column, i) => (
              <button key={column.name} type="button" aria-pressed={chosen === i} aria-label={`${column.name}: ${formatCurrency(column.value)}`}
                onClick={() => setChosen(i)} onMouseEnter={() => setChosen(i)}
                className="min-w-0 flex flex-col items-center rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">
                <span className="h-28 w-full flex flex-col justify-end items-center border-b border-line">
                  <span className="text-[10px] tabular-nums text-gray-300 whitespace-nowrap">{(i === 0 || i === columns.length - 1) && Math.round(column.value).toLocaleString('pt-BR')}</span>
                  <span className={cn("w-6 max-w-full rounded-t bg-accent", chosen !== i && "opacity-60")} style={{ height: `${max > 0 ? column.value / max * 80 : 0}%` }} />
                </span>
                <span className={cn("py-1.5 text-xs capitalize", chosen === i ? "text-white font-bold" : "text-gray-400")}>{column.label}</span>
              </button>
            ))}
          </div>
          <div className="mt-2">
            <Collapsed title={`Ver as parcelas (${items.length})`}>
              {items.map(item => (
                <li key={item.key}>
                  <SimpleLine title={item.description} value={item.value}
                    detail={`${nameOf(item.cardId)} · parcela ${item.installment} · ${item.remaining > 1 ? `faltam ${item.remaining}` : 'falta 1'}`} />
                </li>
              ))}
            </Collapsed>
          </div>
          <p className="mt-2 text-xs text-gray-400">Calculado só com as faturas enviadas.</p>
        </>
      )}
    </Section>
  );
}
