import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import type { InvoiceLine, Resolution } from '../lib/reconcile';
import { guessCard, Invoice } from '../lib/reconcileOverview';
import { parseAmount } from '../lib/utils';
import { CreditCard, InvoiceAnalysis, InvoiceFile, InvoiceLink, InvoiceLinkInput } from '../types';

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

type Answers = Record<string, Record<number, Resolution>>;

/** Sem resposta = a linha volta a perguntar */
function withAnswers(current: Answers, changes: (InvoiceLine & { answer?: Resolution })[]) {
  const next = { ...current };
  for (const { invoiceKey, line, answer } of changes) {
    const { [line]: _previous, ...others } = next[invoiceKey] ?? {};
    next[invoiceKey] = answer ? { ...others, [line]: answer } : others;
  }
  return next;
}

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
  const [resolutions, setResolutions] = useState<Answers>({});
  /** Linhas ignoradas, por fatura. Dura enquanto o arquivo estiver carregado */
  const [ignored, setIgnored] = useState<Record<string, number[]>>({});
  /** Vínculos salvos */
  const [links, setLinks] = useState<InvoiceLink[]>([]);
  /** Vínculos que valem só para esta importação */
  const [temporaryLinks, setTemporaryLinks] = useState<InvoiceLinkInput[]>([]);
  /** Muda quando os vínculos mudam, para buscar a lista e conferir de novo */
  const [linksVersion, setLinksVersion] = useState(0);
  const [showLinks, setShowLinks] = useState(false);

  const isCurrent = request?.monthKey === monthKey;

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    api.getInvoiceLinks()
      .then(list => {
        if (!cancelled) setLinks(list);
      })
      .catch(() => {
        // A conferência mostra o erro da API; aqui a lista só fica como estava
      });
    return () => {
      cancelled = true;
    };
  }, [active, linksVersion]);

  useEffect(() => {
    if (!active || !request || !isCurrent) return;
    let cancelled = false;
    setIsAnalyzing(true);
    // A pequena espera evita refazer tudo a cada item quando vários são gravados em sequência
    const timer = setTimeout(async () => {
      const outcomes = await Promise.all(request.drafts.map(async (draft): Promise<Outcome> => {
        try {
          const informedTotal = draft.total ? parseAmount(draft.total) : undefined;
          return { analysis: await api.analyzeInvoice(draft.cardId, request.monthKey, draft.file, informedTotal, temporaryLinks) };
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
  }, [active, request, isCurrent, monthData, linksVersion, temporaryLinks]);

  /** Só vale para o mês selecionado */
  const invoices: Invoice[] | null = isCurrent && response && response.request === request
    ? response.request.drafts.map((draft, i) => ({
      key: draft.key,
      cardId: draft.cardId,
      fileName: draft.file.name,
      ...response.outcomes[i],
      resolutions: resolutions[draft.key] ?? {},
      ignored: ignored[draft.key] ?? [],
    }))
    : null;

  /** Executa a mudança nos vínculos e confere as faturas de novo */
  const changeLinks = async (change: () => Promise<void>, success?: string) => {
    try {
      await change();
      if (success) toast.success(success);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível salvar o vínculo.');
    } finally {
      setLinksVersion(v => v + 1);
    }
  };

  const forgetIgnored = (key: string) => setIgnored(current => ({ ...current, [key]: [] }));

  const clearResult = () => {
    setRequest(null);
    setResponse(null);
    setError('');
    setResolutions({});
  };

  return {
    drafts,
    error, setError,
    isAnalyzing,
    invoices,
    links,
    showLinks, setShowLinks,
    /** Devolve como desfazer: volta o vínculo que a loja tinha antes, ou apaga o que foi criado */
    saveLinks: async (next: InvoiceLinkInput[], success?: string) => {
      const saved: InvoiceLink[] = [];
      await changeLinks(async () => {
        for (const link of next) saved.push(await api.saveInvoiceLink(link));
      }, success);
      return () => changeLinks(async () => {
        // Duas descrições da mesma loja gravam um vínculo só
        for (const link of new Map(saved.map(l => [l.id, l])).values()) {
          const before = links.find(l => l.id === link.id);
          if (before) await api.saveInvoiceLink(before);
          else if (link.id) await api.deleteInvoiceLink(link.id);
        }
      });
    },
    deleteLink: (id: string) => changeLinks(() => api.deleteInvoiceLink(id)),
    linkOnce: (next: InvoiceLinkInput[]) => setTemporaryLinks(current => [
      ...current.filter(l => !next.some(n => n.description === l.description)),
      ...next,
    ]),
    addFiles: (files: InvoiceFile[], cards: CreditCard[], suggestedCardId = '') => setDrafts(current => {
      const next = [...current];
      for (const file of files.slice(0, Math.max(MAX_INVOICES - current.length, 0))) {
        const guess = cards.length === 1 ? cards[0].id : guessCard(file.name, cards) || suggestedCardId;
        const cardId = next.some(d => d.cardId === guess) ? '' : guess;
        next.push({ key: `invoice-${++nextKey}`, file, cardId, total: '' });
      }
      return next;
    }),
    updateDraft: (key: string, patch: Partial<Pick<InvoiceDraft, 'cardId' | 'total'>>) => {
      // Outro total pode mudar a leitura do arquivo, e as linhas ignoradas deixariam de corresponder
      if (patch.total !== undefined) forgetIgnored(key);
      setDrafts(current => current.map(d => d.key === key ? { ...d, ...patch } : d));
    },
    removeDraft: (key: string) => {
      forgetIgnored(key);
      setDrafts(current => current.filter(d => d.key !== key));
    },
    ignore: (key: string, lines: number[]) =>
      setIgnored(current => ({ ...current, [key]: [...(current[key] ?? []), ...lines] })),
    restore: (key: string, lines: number[]) =>
      setIgnored(current => ({ ...current, [key]: (current[key] ?? []).filter(line => !lines.includes(line)) })),
    /** Devolve como desfazer: as linhas voltam à resposta que tinham (ou a nenhuma) */
    resolve: (lines: InvoiceLine[], answer: Resolution) => {
      const before = lines.map(l => ({ ...l, answer: resolutions[l.invoiceKey]?.[l.line] }));
      setResolutions(current => withAnswers(current, lines.map(l => ({ ...l, answer }))));
      return () => setResolutions(current => withAnswers(current, before));
    },
    analyze: () => {
      clearResult();
      setRequest({ monthKey, drafts });
    },
    /** Volta ao envio com os mesmos arquivos, para corrigir cartão ou total */
    edit: clearResult,
    reset: () => {
      clearResult();
      setIgnored({});
      setTemporaryLinks([]);
      setShowLinks(false);
      setDrafts([]);
    },
  };
}
