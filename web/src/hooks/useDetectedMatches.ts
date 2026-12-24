import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { matchAll } from '../lib/detectedMatch';
import { TagUse } from '../lib/tagSuggestion';
import { Category, DetectedPurchase, InvoiceLink, Transaction } from '../types';

/**
 * Para cada aviso pendente, procura o lançamento que o vínculo da loja aponta no mês da compra, e carrega o que é
 * preciso para incluir com um toque (vínculos e tags de costume).
 * Só consulta enquanto o painel está aberto (`enabled`); falhas são silenciosas: sem a consulta o aviso
 * é incluído pelo formulário.
 */
export function useDetectedMatches(purchases: DetectedPurchase[], enabled: boolean) {
  const [links, setLinks] = useState<InvoiceLink[] | null>(null);
  const [tagHistory, setTagHistory] = useState<TagUse[]>([]);
  const [months, setMonths] = useState<Record<string, Transaction[]>>({});
  /** Categorias escondidas em cada mês */
  const [hidden, setHidden] = useState<Record<string, Category[]>>({});
  const [version, setVersion] = useState(0);

  const pending = useMemo(() => purchases.filter(p => p.status === 'pending'), [purchases]);
  const monthKeys = [...new Set(pending.map(p => p.date.slice(0, 7)))].sort().join(',');

  // Ao abrir, o que ficou da última vez não vale: um lançamento pode ter entrado enquanto o painel estava fechado
  useEffect(() => {
    if (!enabled) return;
    setLinks(null);
    setMonths({});
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    // A tag é só sugestão: sem o histórico, vale a do vínculo ou a das palavras conhecidas
    Promise.all([api.getInvoiceLinks(), api.getTagHistory().catch(() => [])])
      .then(([list, history]) => {
        if (cancelled) return;
        setTagHistory(history);
        setLinks(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [enabled, version]);

  useEffect(() => {
    if (!enabled || !monthKeys) return;
    let cancelled = false;
    for (const key of monthKeys.split(',')) {
      api.getMonth(key)
        .then(month => {
          if (cancelled) return;
          setHidden(prev => ({ ...prev, [key]: month.hiddenCategories }));
          setMonths(prev => ({ ...prev, [key]: month.transactions }));
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [enabled, monthKeys, version]);

  const matches = useMemo(() => matchAll(purchases, links ?? [], months, hidden), [purchases, links, months, hidden]);

  return {
    matches,
    links: links ?? [],
    tagHistory,
    /** Já dá para saber se a compra está lançada; antes disso nada é incluído sem o formulário */
    isLoaded: (purchase: DetectedPurchase) => links !== null && !!months[purchase.date.slice(0, 7)],
    /** Lançamentos já carregados do mês da compra (para a escolha manual em Vincular) */
    transactionsOf: (purchase: DetectedPurchase) => months[purchase.date.slice(0, 7)] ?? [],
    /** Categorias escondidas no mês da compra */
    hiddenOf: (purchase: DetectedPurchase) => hidden[purchase.date.slice(0, 7)] ?? [],
    /** Consulta de novo (depois de vincular ou atualizar um valor) */
    reload: () => setVersion(v => v + 1),
  };
}
