import React, { useEffect, useRef, useState } from 'react';
import { FileSearch, Upload, Loader2, TriangleAlert, CircleCheck } from 'lucide-react';
import { api } from '../lib/api';
import { cn, formatCurrency, parseAmount } from '../lib/utils';
import { useModal } from '../hooks/useModal';
import { CreditCard, InvoiceAnalysis, InvoicePurchase, InvoiceRefundKind } from '../types';
import { CurrencyInput } from './CurrencyInput';
import { ModalShell } from './ModalShell';

interface InvoiceCheckModalProps {
  isOpen: boolean;
  onClose: () => void;
  cards: CreditCard[];
  /** Mês aberto na tela (yyyy-MM), usado como sugestão de mês da fatura */
  monthKey: string;
}

/** Mesmo limite da API */
const MAX_CONTENT_LENGTH = 300_000;

const inputClass = "w-full min-h-[44px] bg-canvas border border-line rounded-xl px-4 py-2.5 text-sm placeholder:text-gray-400 focus:outline-none focus:border-accent transition-colors";
const labelClass = "block text-xs font-semibold text-gray-300 mb-1.5";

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

const shortDate = (date: string) => date.split('-').reverse().slice(0, 2).join('/');

export function InvoiceCheckModal({ isOpen, onClose, cards, monthKey }: InvoiceCheckModalProps) {
  const dialogRef = useModal<HTMLDivElement>(isOpen, onClose);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [cardId, setCardId] = useState('');
  const [month, setMonth] = useState(monthKey);
  const [total, setTotal] = useState('');
  const [file, setFile] = useState<{ name: string; content: string } | null>(null);
  const [error, setError] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState<InvoiceAnalysis | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setCardId('');
    setMonth(monthKey);
    setTotal('');
    setFile(null);
    setError('');
    setResult(null);
  }, [isOpen, monthKey]);

  const selectedCardId = cardId || cards[0]?.id || '';

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = e.target.files?.[0];
    // Permite escolher o mesmo arquivo de novo
    e.target.value = '';
    if (!chosen) return;
    setError('');
    const content = await readCsv(chosen).catch(() => null);
    if (content === null) return setError('Não foi possível ler o arquivo.');
    if (content.length > MAX_CONTENT_LENGTH) return setError('O arquivo é grande demais para uma fatura.');
    setFile({ name: chosen.name, content });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isAnalyzing) return;
    if (!/^\d{4}-\d{2}$/.test(month)) return setError('Informe o mês da fatura (AAAA-MM).');
    if (!file) return setError('Escolha o arquivo CSV da fatura.');

    setError('');
    setIsAnalyzing(true);
    try {
      setResult(await api.analyzeInvoice(selectedCardId, month, file.content, total ? parseAmount(total) : undefined));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível conferir a fatura.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <ModalShell
      isOpen={isOpen}
      dialogRef={dialogRef}
      onClose={onClose}
      titleId="invoice-modal-title"
      title="Conferir fatura"
      description="Compare o CSV do Nubank ou do C6 com o que está anotado. Nada é gravado."
      descriptionId="invoice-modal-desc"
      icon={FileSearch}
      size="lg"
    >
      {cards.length === 0 ? (
        <p className="p-6 text-sm text-gray-300">Cadastre um cartão (menu → Cartões) para conferir uma fatura.</p>
      ) : result ? (
        <InvoiceResult result={result} onBack={() => setResult(null)} />
      ) : (
        <form className="p-6 space-y-4" onSubmit={handleSubmit} noValidate>
          <div>
            <label htmlFor="invoice-card" className={labelClass}>Cartão</label>
            <select id="invoice-card" className={inputClass} value={selectedCardId} onChange={e => setCardId(e.target.value)}>
              {cards.map(card => <option key={card.id} value={card.id}>{card.name}</option>)}
            </select>
          </div>

          <div>
            <label htmlFor="invoice-month" className={labelClass}>Mês em que a fatura é paga</label>
            <input
              id="invoice-month"
              type="month"
              className={cn(inputClass, "[color-scheme:dark]")}
              value={month}
              onChange={e => setMonth(e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="invoice-total" className={labelClass}>Total que o banco mostra (opcional)</label>
            <CurrencyInput id="invoice-total" inputMode="numeric" className={inputClass} value={total} onChange={setTotal} />
          </div>

          <div>
            <span className={labelClass}>Arquivo da fatura (.csv)</span>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full min-h-[44px] flex items-center justify-center gap-2 bg-raised border border-line hover:border-zinc-700 hover:bg-zinc-800 font-bold text-sm py-3 px-4 rounded-xl transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{file ? file.name : 'Escolher arquivo'}</span>
            </button>
            <input ref={fileInputRef} type="file" accept=".csv,text/csv" className="hidden" onChange={handleFileChange} />
          </div>

          {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}

          <button
            type="submit"
            disabled={isAnalyzing}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 bg-accent-solid hover:bg-accent-solid-hover disabled:opacity-60 disabled:cursor-wait text-white font-bold py-3 rounded-xl transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {isAnalyzing && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            {isAnalyzing ? 'Conferindo…' : 'Conferir'}
          </button>
        </form>
      )}
    </ModalShell>
  );
}

function InvoiceResult({ result, onBack }: { result: InvoiceAnalysis; onBack: () => void }) {
  const { summary, purchases, refunds, onlyInApp } = result;
  const byStatus = (status: InvoicePurchase['status']) => purchases.filter(p => p.status === status);
  const pending = byStatus('pending');
  const possible = byStatus('possible');
  const found = byStatus('found');
  const totalMatches = summary.difference !== undefined && Math.abs(summary.difference) < 0.005;

  return (
    <div className="p-6 space-y-5">
      <div className="space-y-2">
        <p className="text-sm text-gray-300">
          {result.bank} · total lido <strong className="text-white tabular-nums">{formatCurrency(summary.net)}</strong>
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
      </div>

      <dl className="grid grid-cols-2 gap-3">
        <SummaryValue label="Saldo do mês hoje" value={summary.balance} />
        <SummaryValue label="Se anotar os pendentes" value={summary.balanceWithPending} highlight />
        <SummaryValue label="Encontrado" value={summary.found} />
        <SummaryValue label="Pendente" value={summary.pending} />
      </dl>

      <PurchaseList title="Pendentes" tone="text-rose-300" items={pending} empty="Nenhuma compra pendente." />
      {possible.length > 0 && <PurchaseList title="Possíveis, confira" tone="text-amber-300" items={possible} />}

      {refunds.length > 0 && (
        <section>
          <h3 className="text-sm font-bold mb-2">Estornos ({refunds.length})</h3>
          <ul className="divide-y divide-line border border-line rounded-xl">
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
          <ul className="divide-y divide-line border border-line rounded-xl">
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

      {found.length > 0 && (
        <details>
          <summary className="min-h-[44px] flex items-center cursor-pointer text-sm font-bold text-emerald-300">
            Encontradas ({found.length})
          </summary>
          <ul className="divide-y divide-line border border-line rounded-xl">
            {found.map(p => <PurchaseRow key={p.line} purchase={p} />)}
          </ul>
        </details>
      )}

      <button
        type="button"
        onClick={onBack}
        className="w-full min-h-[44px] bg-raised border border-line hover:bg-zinc-800 font-bold text-sm rounded-xl transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        Conferir outra fatura
      </button>
    </div>
  );
}

function SummaryValue({ label, value, highlight }: { label: string; value: number; highlight?: boolean }) {
  return (
    <div className={cn("min-w-0 border rounded-xl p-3", highlight ? "border-accent/40 bg-accent/10" : "border-line bg-canvas")}>
      <dt className="text-xs text-gray-400">{label}</dt>
      <dd className="text-base font-bold tabular-nums break-words">{formatCurrency(value)}</dd>
    </div>
  );
}

function PurchaseList({ title, tone, items, empty }: { title: string; tone: string; items: InvoicePurchase[]; empty?: string }) {
  return (
    <section>
      <h3 className={cn("text-sm font-bold mb-2", tone)}>{title} ({items.length})</h3>
      {items.length === 0
        ? <p className="text-sm text-gray-400">{empty}</p>
        : (
          <ul className="divide-y divide-line border border-line rounded-xl">
            {items.map(p => <PurchaseRow key={p.line} purchase={p} />)}
          </ul>
        )}
    </section>
  );
}

const PurchaseRow: React.FC<{ purchase: InvoicePurchase }> = ({ purchase }) => {
  const { match } = purchase;
  return (
    <Row
      title={purchase.description}
      value={purchase.value}
      detail={[shortDate(purchase.date), purchase.installment && `parcela ${purchase.installment}`, purchase.reason].filter(Boolean).join(' · ')}
      extra={match && `No app: ${match.description} · ${formatCurrency(match.value)} · ${shortDate(match.date)}`}
    />
  );
};

interface RowProps {
  title: string;
  value: number;
  detail: string;
  extra?: string;
}

const Row: React.FC<RowProps> = ({ title, value, detail, extra }) => (
  <li className="flex items-start justify-between gap-3 px-3 py-2.5">
    <div className="min-w-0">
      <p className="text-sm break-words">{title}</p>
      <p className="text-xs text-gray-400">{detail}</p>
      {extra && <p className="text-xs text-gray-300 break-words">{extra}</p>}
    </div>
    <span className="text-sm font-bold tabular-nums whitespace-nowrap">{formatCurrency(value)}</span>
  </li>
);
