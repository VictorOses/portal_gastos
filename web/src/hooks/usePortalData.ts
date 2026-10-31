import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { Category, CreditCard, HistoryPoint, Insights, MonthChanges, MonthView, Tag, TransactionDraft } from '../types';

const errorMessage = (e: unknown) => (e instanceof Error ? e.message : 'Erro inesperado.');

/**
 * Dados da conta vindos da API: cartões, mês selecionado e (no dashboard) histórico.
 * Toda alteração devolve o mês recalculado pela API, que substitui o que está na tela.
 * As operações retornam o resultado (ou null em caso de erro, já avisado com toast).
 */
export function usePortalData(userId: string | null, monthKey: string, withHistory: boolean) {
  const [cards, setCards] = useState<CreditCard[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [month, setMonth] = useState<MonthView | null>(null);
  const [history, setHistory] = useState<HistoryPoint[] | null>(null);
  const [insights, setInsights] = useState<Insights | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isFetchingMonth, setIsFetchingMonth] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);

  // Respostas de um mês que já não está na tela são descartadas
  const currentMonthKey = useRef(monthKey);
  useEffect(() => {
    currentMonthKey.current = monthKey;
  }, [monthKey]);

  const applyMonth = useCallback((updated: MonthView) => {
    if (updated.monthKey === currentMonthKey.current) setMonth(updated);
  }, []);

  useEffect(() => {
    if (!userId) return;
    api.getCards().then(setCards).catch(e => setLoadError(errorMessage(e)));
    api.getTags().then(setTags).catch(e => setLoadError(errorMessage(e)));
  }, [userId, reloadCount]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setIsFetchingMonth(true);
    api.getMonth(monthKey)
      .then(m => {
        if (cancelled) return;
        setMonth(m);
        setLoadError(null);
      })
      .catch(e => !cancelled && setLoadError(errorMessage(e)))
      .finally(() => !cancelled && setIsFetchingMonth(false));
    return () => {
      cancelled = true;
    };
  }, [userId, monthKey, reloadCount]);

  // Recarrega histórico e insights quando o mês exibido muda (navegação ou alteração)
  useEffect(() => {
    if (!userId || !withHistory || !month) return;
    let cancelled = false;
    api.getHistory(month.monthKey)
      .then(h => !cancelled && setHistory(h))
      .catch(e => !cancelled && toast.error('Não foi possível carregar o histórico', { description: errorMessage(e) }));
    api.getInsights(month.monthKey)
      .then(i => !cancelled && setInsights(i))
      .catch(e => !cancelled && toast.error('Não foi possível carregar os insights', { description: errorMessage(e) }));
    return () => {
      cancelled = true;
    };
  }, [userId, withHistory, month]);

  const run = useCallback(async <T,>(action: () => Promise<T>): Promise<T | null> => {
    try {
      return await action();
    } catch (e) {
      toast.error(errorMessage(e));
      return null;
    }
  }, []);

  const withMonth = useCallback(async (action: () => Promise<MonthView>) => {
    const updated = await run(action);
    if (updated) applyMonth(updated);
    return updated;
  }, [run, applyMonth]);

  const sortTags = (list: Tag[]) => [...list].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }));
  const putTag = (tag: Tag) => setTags(prev => sortTags([...prev.filter(t => t.id !== tag.id), tag]));

  return {
    cards,
    tags,
    month,
    history,
    insights,
    loadError,
    isFetchingMonth,
    reload: () => {
      setLoadError(null);
      setReloadCount(c => c + 1);
    },

    updateMonth: (key: string, changes: MonthChanges) =>
      withMonth(() => api.updateMonth(key, changes)),
    addTransaction: (key: string, category: Category, draft: TransactionDraft) =>
      withMonth(() => api.addTransaction(key, category, draft)),
    updateTransaction: (key: string, id: string, draft: TransactionDraft) =>
      withMonth(() => api.updateTransaction(key, id, draft)),
    removeTransaction: (key: string, id: string) =>
      withMonth(() => api.deleteTransaction(key, id)),
    hideCategory: (key: string, category: Category) =>
      withMonth(() => api.hideCategory(key, category)),
    showCategory: (key: string, category: Category) =>
      withMonth(() => api.showCategory(key, category)),
    /** Apaga o que foi salvo no mês: ele volta a ser derivado automaticamente do mês anterior */
    resetMonth: (key: string) =>
      withMonth(() => api.resetMonth(key)),

    addTag: async (name: string) => {
      const created = await run(() => api.createTag(name));
      if (created) putTag(created);
      return created;
    },
    renameTag: async (id: string, name: string) => {
      const renamed = await run(() => api.renameTag(id, name));
      if (renamed) putTag(renamed);
      return renamed;
    },
    /** Exclusão lógica: a tag continua na lista (inativa) para os lançamentos antigos */
    removeTag: async (id: string) => {
      const ok = await run(async () => {
        await api.deleteTag(id);
        return true;
      });
      if (ok) setTags(prev => prev.map(t => (t.id === id ? { ...t, active: false } : t)));
      return ok;
    },
    restoreTag: async (id: string) => {
      const restored = await run(() => api.restoreTag(id));
      if (restored) putTag(restored);
      return restored;
    },

    addCard: async (card: Omit<CreditCard, 'id'>) => {
      const created = await run(() => api.createCard(card));
      if (created) setCards(prev => [...prev, created]);
      return created;
    },
    removeCard: async (id: string) => {
      const ok = await run(async () => {
        await api.deleteCard(id);
        return true;
      });
      if (ok) setCards(prev => prev.filter(c => c.id !== id));
      return ok;
    },
    restoreCard: async (id: string, index: number) => {
      const restored = await run(() => api.restoreCard(id));
      if (restored) {
        setCards(prev => {
          const next = prev.filter(c => c.id !== id);
          next.splice(Math.min(index, next.length), 0, restored);
          return next;
        });
        // O uso do cartão volta a aparecer no mês
        api.getMonth(currentMonthKey.current).then(applyMonth).catch(() => {});
      }
      return restored;
    },
  };
}
