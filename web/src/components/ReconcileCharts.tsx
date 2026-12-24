import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn, formatCurrency } from '../lib/utils';
import { forecastInstallments, ReadInvoice, topMerchants } from '../lib/reconcileOverview';
import { Collapsed, SimpleLine } from './ReconcileEntryCard';

interface ReconcileChartsProps {
  invoices: ReadInvoice[];
  monthKey: string;
  nameOf: (cardId: string) => string;
}

/** Para onde foi o dinheiro das faturas. Fica recolhido: a conferência vem primeiro */
export function ReconcileCharts({ invoices, monthKey, nameOf }: ReconcileChartsProps) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <section className="bg-surface border border-line rounded-2xl">
      <h3>
        <button type="button" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}
          className="w-full min-h-[52px] flex items-center justify-between gap-2 px-4 text-sm font-bold rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">
          Resumo das faturas
          <ChevronDown className={cn("w-5 h-5 text-muted transition-transform", isOpen && "rotate-180")} aria-hidden="true" />
        </button>
      </h3>
      {isOpen && (
        <div className="px-4 pb-4 space-y-5">
          <Section title="Quanto cada cartão pesa">
            <Bars items={[...invoices].sort((a, b) => b.analysis.summary.net - a.analysis.summary.net).map(i => ({ key: i.key, label: nameOf(i.cardId), value: i.analysis.summary.net }))} />
          </Section>
          <Section title="Onde você mais gastou">
            <Bars items={topMerchants(invoices).map(m => ({ key: m.key, label: m.count > 1 ? `${m.name} · ${m.count}x` : m.name, value: m.value }))} />
            <p className="mt-3 text-xs text-muted">Compras das faturas lidas, sem descontar estornos.</p>
          </Section>
          <Installments invoices={invoices} monthKey={monthKey} nameOf={nameOf} />
        </div>
      )}
    </section>
  );
}

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div>
    <h4 className="mb-3 text-sm font-bold text-soft">{title}</h4>
    {children}
  </div>
);

/** Barras horizontais de uma só cor; nome e valor sempre escritos */
function Bars({ items }: { items: { key: string; label: string; value: number }[] }) {
  const max = Math.max(...items.map(i => i.value), 0);
  if (items.length === 0) return <p className="text-sm text-muted">Sem compras.</p>;
  return (
    <ul className="space-y-3">
      {items.map(item => (
        <li key={item.key}>
          <div className="flex justify-between gap-3 text-sm">
            <span className="min-w-0 break-words">{item.label}</span>
            <span className="font-bold tabular-nums whitespace-nowrap">{formatCurrency(item.value)}</span>
          </div>
          <div className="h-2 mt-1 rounded bg-ink/5" aria-hidden="true">
            <div className="h-full rounded bg-accent" style={{ width: `${max > 0 ? Math.max(item.value, 0) / max * 100 : 0}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Installments({ invoices, monthKey, nameOf }: ReconcileChartsProps) {
  const [chosen, setChosen] = useState(0);
  const { items, columns } = forecastInstallments(invoices, monthKey);
  const max = Math.max(...columns.map(c => c.value), 0);
  return (
    <Section title="Parcelas já comprometidas">
      {items.length === 0 ? <p className="text-sm text-muted">Nenhuma parcela continua nos próximos meses.</p> : (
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
                  <span className="text-[11px] tabular-nums text-soft whitespace-nowrap">{(i === 0 || i === columns.length - 1) && Math.round(column.value).toLocaleString('pt-BR')}</span>
                  <span className={cn("w-6 max-w-full rounded-t bg-accent", chosen !== i && "opacity-60")} style={{ height: `${max > 0 ? column.value / max * 80 : 0}%` }} />
                </span>
                <span className={cn("py-1.5 text-xs capitalize", chosen === i ? "text-ink font-bold" : "text-muted")}>{column.label}</span>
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
          <p className="mt-2 text-xs text-muted">Calculado só com as faturas enviadas.</p>
        </>
      )}
    </Section>
  );
}
