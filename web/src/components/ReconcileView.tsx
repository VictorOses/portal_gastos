import React, { useRef, useState } from 'react';
import { Upload, Loader2, TriangleAlert, CircleCheck, CircleX, FileSearch } from 'lucide-react';
import { cn, formatCurrency, parseAmount } from '../lib/utils';
import type { useReconciliation } from '../hooks/useReconciliation';
import { CreditCard, InvoiceAnalysis, InvoiceGroup, InvoicePurchase, InvoiceRefundKind, InvoiceStatus } from '../types';
import { CurrencyInput } from './CurrencyInput';

interface ReconcileViewProps {
  state: ReturnType<typeof useReconciliation>;
  cards: CreditCard[];
  monthKey: string;
  /** Ex.: "novembro 2026" */
  monthLabel: string;
}

/** Mesmo limite da API */
const MAX_CONTENT_LENGTH = 300_000;

const inputClass = "w-full min-h-[44px] bg-canvas border border-line rounded-xl px-4 py-2.5 text-sm placeholder:text-gray-400 focus:outline-none focus:border-accent transition-colors";
const labelClass = "block text-xs font-semibold text-gray-300 mb-1.5";
const secondaryButtonClass = "w-full min-h-[44px] flex items-center justify-center gap-2 bg-raised border border-line hover:bg-zinc-800 font-bold text-sm px-4 rounded-xl transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";

const REFUND_LABELS: Record<InvoiceRefundKind, string> = {
  cancelled: 'Anulou a compra',
  suggested: 'Parece anular: confirme',
  partial: 'Estorno de parte da compra',
  unmatched: 'Sem compra nesta fatura',
};

const STATUS: Record<InvoiceStatus, { label: string; tone: string; icon: typeof CircleCheck }> = {
  found: { label: 'Encontrado', tone: 'text-emerald-300 bg-emerald-400/10', icon: CircleCheck },
  pending: { label: 'Não registrado', tone: 'text-rose-300 bg-rose-400/10', icon: CircleX },
  possible: { label: 'Confira', tone: 'text-amber-300 bg-amber-400/10', icon: TriangleAlert },
  partial: { label: 'Parcial', tone: 'text-amber-300 bg-amber-400/10', icon: TriangleAlert },
};

type Filter = 'all' | 'pending' | 'attention' | 'found';

const FILTERS: { id: Filter; label: string; matches: (status: InvoiceStatus) => boolean }[] = [
  { id: 'all', label: 'Todos', matches: () => true },
  { id: 'pending', label: 'Pendentes', matches: s => s === 'pending' },
  { id: 'attention', label: 'Atenção', matches: s => s === 'possible' || s === 'partial' },
  { id: 'found', label: 'Encontrados', matches: s => s === 'found' },
];

/** Uma linha da lista: uma compra sozinha ou várias reunidas em um agrupamento */
interface Entry {
  key: string;
  status: InvoiceStatus;
  purchases: InvoicePurchase[];
  group?: InvoiceGroup;
}

function toEntries({ purchases, groups }: InvoiceAnalysis): Entry[] {
  const grouped = new Set(groups.flatMap(g => g.lines));
  const entries: Entry[] = groups.map(group => {
    const members = purchases.filter(p => group.lines.includes(p.line));
    const status: InvoiceStatus = group.type === 'partial' ? 'partial'
      : members.some(p => p.status === 'possible') ? 'possible' : 'found';
    return { key: `group-${group.id}`, status, purchases: members, group };
  });
  for (const purchase of purchases) {
    if (!grouped.has(purchase.line)) entries.push({ key: `line-${purchase.line}`, status: purchase.status, purchases: [purchase] });
  }
  return entries.sort((a, b) => (a.purchases[0]?.line ?? 0) - (b.purchases[0]?.line ?? 0));
}

/** CSV normalmente vem em UTF-8; se foi salvo de novo pelo Excel, costuma vir em Windows-1252 */
async function readCsv(file: File) {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

const shortDate = (date: string) => date.split('-').reverse().slice(0, 2).join('/');

export function ReconcileView({ state, cards, monthKey, monthLabel }: ReconcileViewProps) {
  if (cards.length === 0) {
    return (
      <Panel monthLabel={monthLabel}>
        <p className="text-sm text-gray-300">Cadastre um cartão (menu → Cartões) para conferir uma fatura.</p>
      </Panel>
    );
  }
  if (state.result) {
    const cardName = cards.find(c => c.id === state.result!.cardId)?.name ?? state.result.bank;
    return <Result result={state.result} title={`${cardName} · ${monthLabel}`} isRefreshing={state.isAnalyzing} onReset={state.reset} />;
  }
  return <UploadForm state={state} cards={cards} monthKey={monthKey} monthLabel={monthLabel} />;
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
        Nada é gravado.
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

interface ResultProps {
  result: InvoiceAnalysis;
  title: string;
  isRefreshing: boolean;
  onReset: () => void;
}

function Result({ result, title, isRefreshing, onReset }: ResultProps) {
  const [filter, setFilter] = useState<Filter>('all');
  const { summary, refunds, onlyInApp } = result;
  const entries = toEntries(result);
  const countOf = (id: Filter) => entries
    .filter(e => FILTERS.find(f => f.id === id)!.matches(e.status))
    .reduce((sum, e) => sum + e.purchases.length, 0);
  const visible = entries.filter(e => FILTERS.find(f => f.id === filter)!.matches(e.status));
  const toRegister = summary.pending + summary.groupShortfall;
  const totalMatches = summary.difference !== undefined && Math.abs(summary.difference) < 0.005;

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 mr-auto">
          <h2 className="font-bold font-display text-lg">Conciliação de fatura</h2>
          <p className="text-sm text-gray-400 capitalize">{title}</p>
        </div>
        <span role="status" className="flex items-center gap-1.5 text-xs font-bold text-emerald-300 bg-emerald-400/10 rounded-full px-3 py-1.5">
          {isRefreshing
            ? <><Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> Atualizando…</>
            : <><CircleCheck className="w-3.5 h-3.5" aria-hidden="true" /> Análise concluída</>}
        </span>
      </div>

      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Counter label="Encontrados" value={countOf('found')} tone="text-emerald-300" />
        <Counter label="Não registrados" value={countOf('pending')} tone="text-rose-300" />
        <Counter label="Atenção" value={countOf('attention')} tone="text-amber-300" />
        <Counter label="Total na fatura" value={countOf('all')} />
      </dl>

      <p className="text-sm text-gray-300">
        Total lido <strong className="text-white tabular-nums">{formatCurrency(summary.net)}</strong>
        {summary.ignoredPayments > 0 && ' · pagamento da fatura ignorado'}
      </p>
      {summary.difference !== undefined && (
        <p className={cn("flex items-start gap-2 text-sm", totalMatches ? "text-emerald-300" : "text-amber-300")}>
          {totalMatches
            ? <CircleCheck className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            : <TriangleAlert className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />}
          {totalMatches
            ? 'Bate com o total que você informou.'
            : `Diferença de ${formatCurrency(summary.difference)} para o total informado.`}
        </p>
      )}

      <div role="group" aria-label="Filtrar compras" className="flex gap-2 overflow-x-auto pb-1">
        {FILTERS.map(f => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={cn(
              "min-h-[44px] px-4 rounded-xl text-sm font-bold whitespace-nowrap border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent",
              filter === f.id ? "bg-accent/15 border-accent/40 text-accent-soft" : "bg-surface border-line text-gray-400 hover:text-white"
            )}
          >
            {f.label} ({countOf(f.id)})
          </button>
        ))}
      </div>

      {visible.length === 0
        ? <p className="text-sm text-gray-400">Nenhuma compra neste filtro.</p>
        : (
          <ul className="divide-y divide-line bg-surface border border-line rounded-2xl">
            {visible.map(entry => <EntryRow key={entry.key} entry={entry} />)}
          </ul>
        )}

      <dl className="card-elevated bg-surface border border-accent/40 rounded-2xl p-4 space-y-2">
        <Amount label="Pendente de cadastro" value={toRegister} strong />
        {summary.groupShortfall > 0 && <Amount label="sendo diferença em agrupamentos" value={summary.groupShortfall} />}
        <Amount label="Saldo do mês hoje" value={summary.balance} />
        <Amount label="Saldo se anotar o que falta" value={summary.balanceWithPending} strong />
      </dl>

      {refunds.length > 0 && (
        <section>
          <h3 className="text-sm font-bold mb-2">Estornos ({refunds.length})</h3>
          <ul className="divide-y divide-line bg-surface border border-line rounded-2xl">
            {refunds.map(refund => (
              <Row
                key={refund.line}
                title={refund.description}
                value={-refund.value}
                detail={[
                  REFUND_LABELS[refund.kind],
                  refund.purchaseDescription && `${refund.purchaseDescription} (${formatCurrency(refund.purchaseValue ?? 0)})`,
                  refund.remaining !== 0 && `sobra ${formatCurrency(refund.remaining)}`,
                ].filter(Boolean).join(' · ')}
              />
            ))}
          </ul>
        </section>
      )}

      {onlyInApp.length > 0 && (
        <section>
          <h3 className="text-sm font-bold mb-2">Só no app ({onlyInApp.length})</h3>
          <p className="text-xs text-gray-400 mb-2">Anotados neste cartão e mês, mas ausentes da fatura.</p>
          <ul className="divide-y divide-line bg-surface border border-line rounded-2xl">
            {onlyInApp.map((item, i) => (
              <Row
                key={i}
                title={item.description}
                value={item.value}
                detail={`${shortDate(item.date)}${item.possibleDuplicate ? ' · possível duplicidade' : ''}`}
              />
            ))}
          </ul>
        </section>
      )}

      <button type="button" onClick={onReset} className={secondaryButtonClass}>Conferir outra fatura</button>
    </div>
  );
}

const Counter: React.FC<{ label: string; value: number; tone?: string }> = ({ label, value, tone }) => (
  <div className="min-w-0 bg-surface border border-line rounded-xl p-3">
    <dt className="text-xs text-gray-400">{label}</dt>
    <dd className={cn("text-2xl font-bold tabular-nums", tone)}>{value}</dd>
  </div>
);

const Amount: React.FC<{ label: string; value: number; strong?: boolean }> = ({ label, value, strong }) => (
  <div className="flex items-baseline justify-between gap-3">
    <dt className={cn("text-sm", strong ? "font-bold" : "text-gray-400")}>{label}</dt>
    <dd className={cn("tabular-nums whitespace-nowrap", strong ? "text-lg font-bold" : "text-sm text-gray-300")}>{formatCurrency(value)}</dd>
  </div>
);

const purchaseDetail = (p: InvoicePurchase) =>
  [shortDate(p.date), p.installment && `parcela ${p.installment}`, p.reason].filter(Boolean).join(' · ');

const EntryRow: React.FC<{ entry: Entry }> = ({ entry }) => {
  const { group, purchases, status } = entry;

  if (!group) {
    const [purchase] = purchases;
    const { match } = purchase;
    return (
      <Row
        status={status}
        title={purchase.description}
        value={purchase.value}
        detail={purchaseDetail(purchase)}
        extra={match && `No app: ${match.description} · ${formatCurrency(match.value)} · ${shortDate(match.date)}`}
      />
    );
  }

  return (
    <Row
      status={status}
      title={group.description}
      value={group.invoiceTotal}
      detail={`${purchases.length} compras na fatura`}
      extra={group.type === 'partial'
        ? `No app: ${formatCurrency(group.appTotal)} · ${group.difference > 0 ? 'faltam' : 'sobram no app'} ${formatCurrency(Math.abs(group.difference))}`
        : `A soma confere com o app: ${formatCurrency(group.appTotal)}`}
    >
      <details>
        <summary className="min-h-[44px] flex items-center cursor-pointer text-xs font-bold text-gray-300">Ver compras</summary>
        <ul className="space-y-1 pb-1">
          {purchases.map(p => (
            <li key={p.line} className="flex justify-between gap-3 text-xs text-gray-400">
              <span className="min-w-0 break-words">{shortDate(p.date)} · {p.description}</span>
              <span className="tabular-nums whitespace-nowrap">{formatCurrency(p.value)}</span>
            </li>
          ))}
        </ul>
      </details>
    </Row>
  );
};

interface RowProps {
  title: string;
  value: number;
  detail: string;
  extra?: string;
  status?: InvoiceStatus;
  children?: React.ReactNode;
}

const Row: React.FC<RowProps> = ({ title, value, detail, extra, status, children }) => {
  const badge = status && STATUS[status];
  return (
    <li className="px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm break-words">{title}</p>
          <p className="text-xs text-gray-400">{detail}</p>
          {extra && <p className="text-xs text-gray-300 break-words">{extra}</p>}
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0">
          <span className="text-sm font-bold tabular-nums whitespace-nowrap">{formatCurrency(value)}</span>
          {badge && (
            <span className={cn("flex items-center gap-1 text-[11px] font-bold rounded-full px-2 py-0.5", badge.tone)}>
              <badge.icon className="w-3 h-3" aria-hidden="true" />
              {badge.label}
            </span>
          )}
        </div>
      </div>
      {children}
    </li>
  );
};
