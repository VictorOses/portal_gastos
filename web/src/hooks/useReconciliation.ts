import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { Resolution } from '../lib/reconcile';
import { InvoiceAnalysis } from '../types';

export interface InvoiceRequest {
  cardId: string;
  monthKey: string;
  content: string;
  informedTotal?: number;
}

/**
 * Estado da conciliação. Fica acima da aba para o arquivo e o resultado não se perderem ao navegar.
 * Nada é gravado: o CSV fica só na memória.
 *
 * @param active aba aberta
 * @param monthKey mês selecionado no topo
 * @param monthData muda quando o mês é alterado; a conferência é refeita para não mostrar dados velhos
 */
export function useReconciliation(active: boolean, monthKey: string, monthData: unknown) {
  const [cardId, setCardId] = useState('');
  const [total, setTotal] = useState('');
  const [file, setFile] = useState<{ name: string; content: string } | null>(null);
  const [request, setRequest] = useState<InvoiceRequest | null>(null);
  const [result, setResult] = useState<InvoiceAnalysis | null>(null);
  const [error, setError] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  /** Respostas a "é a mesma compra?", por linha da fatura */
  const [resolutions, setResolutions] = useState<Record<number, Resolution>>({});

  const isCurrent = request?.monthKey === monthKey;

  useEffect(() => {
    if (!active || !request || !isCurrent) return;
    let cancelled = false;
    setIsAnalyzing(true);
    api.analyzeInvoice(request.cardId, request.monthKey, request.content, request.informedTotal)
      .then(analysis => {
        if (!cancelled) setResult(analysis);
      })
      .catch(err => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Não foi possível conferir a fatura.');
        setRequest(null);
        setResult(null);
      })
      .finally(() => {
        if (!cancelled) setIsAnalyzing(false);
      });
    return () => {
      cancelled = true;
      setIsAnalyzing(false);
    };
  }, [active, request, isCurrent, monthData]);

  return {
    cardId, setCardId,
    total, setTotal,
    file, setFile,
    error, setError,
    isAnalyzing,
    /** Só vale para o mês selecionado */
    result: isCurrent && result?.monthKey === monthKey ? result : null,
    resolutions,
    resolve: (lines: number[], answer: Resolution) =>
      setResolutions(current => ({ ...current, ...Object.fromEntries(lines.map(line => [line, answer])) })),
    analyze: (next: InvoiceRequest) => {
      setError('');
      setResult(null);
      setResolutions({});
      setRequest(next);
    },
    reset: () => {
      setRequest(null);
      setResult(null);
      setFile(null);
      setTotal('');
      setError('');
      setResolutions({});
    },
  };
}
