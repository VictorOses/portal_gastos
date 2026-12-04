import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { Resolution } from '../lib/reconcile';
import { guessCard, Invoice } from '../lib/reconcileOverview';
import { parseAmount } from '../lib/utils';
import { CreditCard, InvoiceAnalysis, InvoiceFile } from '../types';

export const MAX_INVOICES = 6;

/** Arquivo escolhido, ainda no formulário de envio */
export interface InvoiceDraft {
  key: string;
  file: InvoiceFile;
  cardId: string;
  /** Total que o banco mostra, como digitado */
  total: string;
}

interface Request {
  monthKey: string;
  drafts: InvoiceDraft[];
}

type Outcome = { analysis?: InvoiceAnalysis; error?: string };

let nextKey = 0;

/**
 * Estado da conciliação. Fica acima da aba para os arquivos e o resultado não se perderem ao navegar.
 * Nada é gravado: os arquivos ficam só na memória.
 *
 * @param active aba aberta
 * @param monthKey mês selecionado no topo
 * @param monthData muda quando o mês é alterado; a conferência é refeita para não mostrar dados velhos
 */
export function useReconciliation(active: boolean, monthKey: string, monthData: unknown) {
  const [drafts, setDrafts] = useState<InvoiceDraft[]>([]);
  const [request, setRequest] = useState<Request | null>(null);
  const [response, setResponse] = useState<{ request: Request; outcomes: Outcome[] } | null>(null);
  const [error, setError] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  /** Respostas a "é a mesma compra?", por fatura e linha */
  const [resolutions, setResolutions] = useState<Record<string, Record<number, Resolution>>>({});
  /** Fatura aberta em detalhe; vazio mostra o painel */
  const [openKey, setOpenKey] = useState('');

  const isCurrent = request?.monthKey === monthKey;

  useEffect(() => {
    if (!active || !request || !isCurrent) return;
    let cancelled = false;
    setIsAnalyzing(true);
    // A pequena espera evita refazer tudo a cada item quando vários são gravados em sequência
    const timer = setTimeout(async () => {
      const outcomes = await Promise.all(request.drafts.map(async (draft): Promise<Outcome> => {
        try {
          const informedTotal = draft.total ? parseAmount(draft.total) : undefined;
          return { analysis: await api.analyzeInvoice(draft.cardId, request.monthKey, draft.file, informedTotal) };
        } catch (err) {
          return { error: err instanceof Error ? err.message : 'Não foi possível conferir a fatura.' };
        }
      }));
      if (cancelled) return;
      setIsAnalyzing(false);
      if (outcomes.every(o => o.error)) {
        // Nada foi lido: volta ao formulário, mantendo os arquivos
        setError(outcomes.map((o, i) => outcomes.length > 1 ? `${request.drafts[i].file.name}: ${o.error}` : o.error).join('\n'));
        setRequest(null);
        setResponse(null);
      } else {
        setResponse({ request, outcomes });
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      setIsAnalyzing(false);
    };
  }, [active, request, isCurrent, monthData]);

  /** Só vale para o mês selecionado */
  const invoices: Invoice[] | null = isCurrent && response && response.request === request
    ? response.request.drafts.map((draft, i) => ({
      key: draft.key,
      cardId: draft.cardId,
      fileName: draft.file.name,
      ...response.outcomes[i],
      resolutions: resolutions[draft.key] ?? {},
    }))
    : null;

  const clearResult = () => {
    setRequest(null);
    setResponse(null);
    setError('');
    setResolutions({});
    setOpenKey('');
  };

  return {
    drafts,
    error, setError,
    isAnalyzing,
    invoices,
    openKey, setOpenKey,
    addFiles: (files: InvoiceFile[], cards: CreditCard[]) => setDrafts(current => {
      const next = [...current];
      for (const file of files.slice(0, Math.max(MAX_INVOICES - current.length, 0))) {
        const guess = cards.length === 1 ? cards[0].id : guessCard(file.name, cards);
        const cardId = next.some(d => d.cardId === guess) ? '' : guess;
        next.push({ key: `invoice-${++nextKey}`, file, cardId, total: '' });
      }
      return next;
    }),
    updateDraft: (key: string, patch: Partial<Pick<InvoiceDraft, 'cardId' | 'total'>>) =>
      setDrafts(current => current.map(d => d.key === key ? { ...d, ...patch } : d)),
    removeDraft: (key: string) => setDrafts(current => current.filter(d => d.key !== key)),
    resolve: (key: string, lines: number[], answer: Resolution) =>
      setResolutions(current => ({
        ...current,
        [key]: { ...current[key], ...Object.fromEntries(lines.map(line => [line, answer])) },
      })),
    analyze: () => {
      clearResult();
      setRequest({ monthKey, drafts });
    },
    /** Volta ao envio com os mesmos arquivos, para corrigir cartão ou total */
    edit: clearResult,
    reset: () => {
      clearResult();
      setDrafts([]);
    },
  };
}
