import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import { Upload, Loader2, TriangleAlert, CircleCheck, FileSearch, LayoutGrid, List, Check } from 'lucide-react';
import { cn, formatCurrency, parseAmount } from '../lib/utils';
import type { useReconciliation } from '../hooks/useReconciliation';
import { useLocalStorageState } from '../hooks/useLocalStorageState';
import { Entry, entryTotal, InvoiceCategory, missingValue, ReconcileAction, shortDate, sumValues, toEntries } from '../lib/reconcile';
import { CreditCard, InvoiceAnalysis, InvoiceRefundKind, InvoiceStatus, MonthView, Tag, TransactionDraft } from '../types';
import { CurrencyInput } from './CurrencyInput';
import { ReconcileReviewModal } from './ReconcileReviewModal';

interface ReconcileViewProps {
  state: ReturnType<typeof useReconciliation>;
  cards: CreditCard[];
  monthKey: string;
  /** Ex.: "novembro 2026" */
  monthLabel: string;
  month: MonthView;
  tags: Tag[];
  onCreateTag: (name: string) => Promise<Tag | null>;
  /** Gravações: devolvem false se falhar (o erro já foi avisado) */
  onAdd: (category: InvoiceCategory, draft: TransactionDraft) => Promise<boolean>;
  onUpdate: (id: string, draft: TransactionDraft) => Promise<boolean>;
}

const VIEW_KEY = 'portal_gastos_conciliacao_exibicao';

/** Mesmo limite da API */
const MAX_CONTENT_LENGTH = 300_000;

const inputClass = "w-full min-h-[44px] bg-canvas border border-line rounded-xl px-4 py-2.5 text-sm placeholder:text-gray-400 focus:outline-none focus:border-accent transition-colors";
const labelClass = "block text-xs font-semibold text-gray-300 mb-1.5";
const primaryButtonClass = "min-h-[44px] min-w-[120px] px-3 bg-accent-solid hover:bg-accent-solid-hover disabled:opacity-60 text-white text-sm font-bold rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";
const smallButtonClass = "min-h-[44px] px-3 bg-raised border border-line hover:bg-zinc-800 disabled:opacity-60 text-sm font-bold rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";
const secondaryButtonClass = "w-full min-h-[44px] flex items-center justify-center gap-2 bg-raised border border-line hover:bg-zinc-800 font-bold text-sm px-4 rounded-xl transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";

const REFUND_LABELS: Record<InvoiceRefundKind, string> = {
  cancelled: 'Anulou a compra',
  suggested: 'Parece anular: confirme',
  partial: 'Estorno de parte da compra',
  unmatched: 'Sem compra nesta fatura',
};

/** CSV normalmente vem em UTF-8; se foi salvo de novo pelo Excel, costuma vir em Windows-1252 */
async function readCsv(file: File) {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

export function ReconcileView(props: ReconcileViewProps) {
  const { state, cards, monthLabel } = props;
  if (cards.length === 0) {
    return (
      <Panel monthLabel={monthLabel}>
        <p className="text-sm text-gray-300">Cadastre um cartão (menu → Cartões) para conferir uma fatura.</p>
      </Panel>
    );
  }
  if (state.result) {
    return <Result {...props} result={state.result} />;
  }
  return <UploadForm {...props} />;
}

const Panel: React.FC<{ monthLabel: string; children: React.ReactNode }> = ({ monthLabel, children }) => (
  <section className="max-w-xl mx-auto card-elevated bg-surface border border-line rounded-2xl p-6 space-y-4">
    <div>
      <h2 className="flex items-center gap-2 font-bold font-display text-lg">
        <FileSearch className="w-5 h-5 text-accent" aria-hidden="true" />
        Conciliação de fatura
      </h2>
      <p className="text-sm text-gray-400 mt-1">
        Fatura paga em <strong className="text-white capitalize">{monthLabel}</strong> (troque o mês no topo).
        Nada é gravado sem você confirmar.
      </p>
    </div>
    {children}
  </section>
);

function UploadForm({ state, cards, monthKey, monthLabel }: ReconcileViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const selectedCardId = cards.some(c => c.id === state.cardId) ? state.cardId : cards[0].id;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = e.target.files?.[0];
    // Permite escolher o mesmo arquivo de novo
    e.target.value = '';
    if (!chosen) return;
    state.setError('');
    const content = await readCsv(chosen).catch(() => null);
    if (content === null) return state.setError('Não foi possível ler o arquivo.');
    if (content.length > MAX_CONTENT_LENGTH) return state.setError('O arquivo é grande demais para uma fatura.');
    state.setFile({ name: chosen.name, content });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (state.isAnalyzing) return;
    if (!state.file) return state.setError('Escolha o arquivo CSV da fatura.');
    state.analyze({
      cardId: selectedCardId,
      monthKey,
      content: state.file.content,
      informedTotal: state.total ? parseAmount(state.total) : undefined,
    });
  };

  return (
    <Panel monthLabel={monthLabel}>
      <form className="space-y-4" onSubmit={handleSubmit} noValidate>
        <div>
          <label htmlFor="invoice-card" className={labelClass}>Cartão</label>
          <select id="invoice-card" className={inputClass} value={selectedCardId} onChange={e => state.setCardId(e.target.value)}>
            {cards.map(card => <option key={card.id} value={card.id}>{card.name}</option>)}
          </select>
        </div>

        <div>
          <label htmlFor="invoice-total" className={labelClass}>Total que o banco mostra (opcional)</label>
          <CurrencyInput id="invoice-total" inputMode="numeric" className={inputClass} value={state.total} onChange={state.setTotal} />
        </div>

        <div>
          <span className={labelClass}>Arquivo da fatura (.csv do Nubank ou do C6)</span>
          <button type="button" onClick={() => fileInputRef.current?.click()} className={secondaryButtonClass}>
            <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{state.file ? state.file.name : 'Escolher arquivo'}</span>
          </button>
          <input ref={fileInputRef} type="file" accept=".csv,text/csv" className="hidden" onChange={handleFileChange} />
        </div>

        {state.error && <p role="alert" className="text-sm text-rose-300">{state.error}</p>}

        <button
          type="submit"
          disabled={state.isAnalyzing}
          className="w-full min-h-[44px] flex items-center justify-center gap-2 bg-accent-solid hover:bg-accent-solid-hover disabled:opacity-60 disabled:cursor-wait text-white font-bold py-3 rounded-xl transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {state.isAnalyzing && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          {state.isAnalyzing ? 'Conferindo…' : 'Conferir'}
        </button>
      </form>
    </Panel>
  );
}

const SECTIONS: { status: InvoiceStatus; title: string }[] = [
  { status: 'pending', title: 'Não registrados' },
  { status: 'partial', title: 'Grupos incompletos' },
  { status: 'possible', title: 'Confira' },
];

function Result({ state, cards, monthKey, monthLabel, month, tags, onCreateTag, onAdd, onUpdate, result }: ReconcileViewProps & { result: InvoiceAnalysis }) {
  const [tab, setTab] = useState<'todo' | 'done'>('todo');
  const [view, setView] = useLocalStorageState<'grid' | 'list'>(VIEW_KEY, 'grid');
  const [selected, setSelected] = useState<string[]>([]);
  const [reviewing, setReviewing] = useState<Entry[] | null>(null);

  const { summary, refunds, onlyInApp } = result;
  const cardName = cards.find(c => c.id === result.cardId)?.name ?? result.bank;
  const entries = toEntries(result, state.resolutions);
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
    const saved: ReconcileAction[] = [];
    for (const action of actions) {
      const ok = action.type === 'add' ? await onAdd(action.category, action.draft) : await onUpdate(action.id, action.draft);
      if (!ok) break;
      saved.push(action);
    }
    // O que acabou de ser incluído já está confirmado, mesmo que o usuário tenha mudado o nome
    state.resolve(saved.flatMap(a => a.lines), 'same');
    setSelected([]);
    if (saved.length === actions.length) {
      toast.success(actions[0]?.type === 'update' ? 'Grupo completado!' : 'Incluído no app!');
    } else if (saved.length > 0) {
      toast.warning(`Só ${saved.length} de ${actions.length} lançamentos foram gravados.`);
    }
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
      onResolve={answer => state.resolve(entry.purchases.filter(p => p.status === 'possible').map(p => p.line), answer)}
    />
  );

  return (
    <div className={cn("max-w-4xl mx-auto space-y-3", chosen.length > 0 && "pb-20")}>
      <div className="flex items-center gap-3">
        <div className="min-w-0 mr-auto">
          <h2 className="font-bold font-display text-lg capitalize">Fatura de {monthLabel}</h2>
          <p className="text-sm text-gray-400 truncate">{cardName} · {result.bank}</p>
        </div>
        {busy && (
          <span role="status" className="flex items-center gap-1.5 text-xs text-gray-400">
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> Atualizando…
          </span>
        )}
        <button type="button" onClick={state.reset} className="min-h-[44px] px-2 text-sm font-bold text-accent-soft rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">
          Trocar
        </button>
      </div>

      <section className="card-elevated border border-accent/40 rounded-2xl p-5 bg-gradient-to-br from-indigo-950 to-surface">
        <p className="text-sm text-gray-300">Falta registrar</p>
        <p className="text-4xl font-bold font-display tabular-nums break-words">{formatCurrency(missing)}</p>
        <div role="progressbar" aria-label="Compras conferidas" aria-valuemin={0} aria-valuemax={all} aria-valuenow={checked} className="h-2 mt-3 mb-1.5 rounded-full bg-white/10 overflow-hidden">
          <div className="h-full rounded-full bg-emerald-300 transition-all" style={{ width: `${all ? checked / all * 100 : 0}%` }} />
        </div>
        <div className="flex flex-wrap justify-between gap-x-3 text-xs text-gray-400">
          <span>{checked} de {all} compras conferidas</span>
          <span className="tabular-nums">Total {formatCurrency(summary.net)}</span>
        </div>
      </section>

      {summary.difference !== undefined && (
        <p className={cn("flex items-start gap-2 text-sm", totalMatches ? "text-emerald-300" : "text-amber-300")}>
          {totalMatches
            ? <CircleCheck className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            : <TriangleAlert className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />}
          {totalMatches ? 'Bate com o total que você informou.' : `Diferença de ${formatCurrency(summary.difference)} para o total informado.`}
        </p>
      )}

      <div role="group" aria-label="O que mostrar" className="grid grid-cols-2 gap-1 p-1 bg-surface border border-line rounded-2xl">
        {([['todo', `Resolver (${todo.length})`], ['done', `Conferidas (${done.length})`]] as const).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}
            className={cn("min-h-[44px] rounded-xl text-sm font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-accent", tab === id ? "bg-raised text-white" : "text-gray-400")}>
            {label}
          </button>
        ))}
      </div>

      <div role="group" aria-label="Modo de exibição" className="flex justify-end gap-1">
        {([['grid', 'Grade', LayoutGrid], ['list', 'Lista', List]] as const).map(([id, label, Icon]) => (
          <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}
            className={cn("min-h-[44px] flex items-center gap-1.5 px-3 rounded-xl border text-sm font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-accent", view === id ? "bg-accent/15 border-accent text-white" : "border-line text-gray-400")}>
            <Icon className="w-4 h-4" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      {tab === 'todo' && todo.length === 0 && (
        <div className="bg-surface border border-line rounded-2xl p-8 text-center">
          <CircleCheck className="w-8 h-8 mx-auto text-emerald-300" aria-hidden="true" />
          <p className="font-bold mt-2">Fatura toda conferida</p>
          <p className="text-sm text-gray-400">Nada ficou sem anotar.</p>
        </div>
      )}

      {tab === 'todo' && SECTIONS.map(section => {
        const items = todo.filter(e => e.status === section.status);
        if (items.length === 0) return null;
        return (
          <section key={section.status}>
            <h3 className="flex justify-between gap-3 px-0.5 mt-4 mb-2 text-xs font-bold uppercase tracking-wider text-gray-400">
              <span>{section.title} · {items.length}</span>
              <span className="tabular-nums">{formatCurrency(sumValues(items.map(e => e.status === 'possible' ? entryTotal(e) : missingValue(e))))}</span>
            </h3>
            <ul className={listClass}>{items.map(renderCard)}</ul>
          </section>
        );
      })}

      {tab === 'done' && (done.length === 0
        ? <p className="text-sm text-gray-400 text-center py-6">Nada conferido ainda.</p>
        : <ul className={listClass}>{done.map(renderCard)}</ul>)}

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
          <div className="max-w-md mx-auto flex items-center gap-3 p-2.5 pl-4 rounded-2xl bg-indigo-950 border border-accent shadow-lift">
            <p className="flex-1 text-sm">
              <strong>{chosen.length} selecionada{chosen.length > 1 ? 's' : ''}</strong>
              <span className="block tabular-nums">{formatCurrency(sumValues(chosen.map(missingValue)))}</span>
            </p>
            <button type="button" disabled={busy} onClick={() => setReviewing(chosen)} className={primaryButtonClass}>Incluir no app</button>
          </div>
        </div>,
        document.body,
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
}

interface EntryCardProps {
  entry: Entry;
  isGrid: boolean;
  busy: boolean;
  isSelected: boolean;
  onToggle: () => void;
  onReview: () => void;
  onResolve: (answer: 'same' | 'other') => void;
}

const EntryCard: React.FC<EntryCardProps> = ({ entry, isGrid, busy, isSelected, onToggle, onReview, onResolve }) => {
  const { status, purchases, group } = entry;
  const [first] = purchases;
  const title = group?.description ?? first.description;
  const total = entryTotal(entry);
  const when = purchases.length > 1 ? `${purchases.length} compras` : shortDate(first.date);
  const match = first.match;

  const selector = status === 'pending' && (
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

const Collapsed: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <details className="bg-surface border border-line rounded-2xl px-4">
    <summary className="min-h-[44px] flex items-center cursor-pointer text-sm font-bold">{title}</summary>
    <ul className="divide-y divide-line border-t border-line">{children}</ul>
  </details>
);

function SimpleLine({ title, value, detail }: { title: string; value: number; detail: string }) {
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
