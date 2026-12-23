import React from 'react';
import { FileSearch } from 'lucide-react';
import type { useReconciliation } from '../hooks/useReconciliation';
import type { InvoiceCategory } from '../lib/reconcile';
import type { ReadInvoice } from '../lib/reconcileOverview';
import { CreditCard, MonthView, Tag, TransactionDraft } from '../types';
import { ReconcileDetail } from './ReconcileDetail';
import { ReconcileLinks } from './ReconcileLinks';
import { ReconcileOverview } from './ReconcileOverview';
import { ReconcileUpload } from './ReconcileUpload';

export interface ReconcileViewProps {
  state: ReturnType<typeof useReconciliation>;
  cards: CreditCard[];
  /** Cartão de onde a conferência foi aberta: sugerido para o primeiro arquivo */
  startCardId?: string;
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

/** Escolhe a tela: envio dos arquivos, painel com todas as faturas ou uma fatura aberta */
export function ReconcileView(props: ReconcileViewProps) {
  const { state, cards, monthLabel } = props;
  if (cards.length === 0) {
    return (
      <Panel monthLabel={monthLabel}>
        <p className="text-sm text-soft">Cadastre um cartão para conferir uma fatura.</p>
      </Panel>
    );
  }
  if (state.showLinks) return <ReconcileLinks state={state} />;
  if (!state.invoices) return <ReconcileUpload {...props} />;

  const show = (key: string) => {
    state.setOpenKey(key);
    window.scrollTo(0, 0);
  };
  const single = state.invoices.length === 1;
  const open = state.invoices.find((i): i is ReadInvoice => !!i.analysis && (single || i.key === state.openKey));
  if (open) {
    return <ReconcileDetail key={open.key} {...props} invoice={open} onBack={single ? undefined : () => show('')} />;
  }
  return <ReconcileOverview {...props} invoices={state.invoices} onOpen={show} />;
}

export const Panel: React.FC<{ monthLabel: string; children: React.ReactNode }> = ({ monthLabel, children }) => (
  <section className="max-w-xl lg:max-w-none mx-auto card-elevated bg-surface border border-line rounded-2xl p-6 space-y-4">
    <div>
      <h2 className="flex items-center gap-2 font-bold font-display text-lg">
        <FileSearch className="w-5 h-5 text-accent" aria-hidden="true" />
        Conferir fatura
      </h2>
      <p className="text-sm text-muted mt-1">
        Faturas pagas em <strong className="text-ink capitalize">{monthLabel}</strong> (troque o mês no topo).
        Nada é gravado sem você confirmar.
      </p>
    </div>
    {children}
  </section>
);
