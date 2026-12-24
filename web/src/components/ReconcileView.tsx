import React from 'react';
import { FileSearch } from 'lucide-react';
import type { useReconciliation } from '../hooks/useReconciliation';
import { Category, CreditCard, MonthView, Tag, TransactionDraft } from '../types';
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
  /** Gravações: devolvem o mês atualizado (ou true); null ou false se falhar (o erro já foi avisado) */
  onAdd: (category: Category, draft: TransactionDraft) => Promise<MonthView | null>;
  onUpdate: (id: string, draft: TransactionDraft) => Promise<boolean>;
  onRemove: (id: string) => Promise<boolean>;
}

/** Escolhe a tela: envio dos arquivos, resultado da conferência ou vínculos salvos */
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
  return <ReconcileOverview {...props} invoices={state.invoices} />;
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
