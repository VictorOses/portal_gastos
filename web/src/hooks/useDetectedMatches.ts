import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { DetectedMatch, findMatch } from '../lib/detectedMatch';
import { DetectedPurchase, InvoiceLink, Transaction } from '../types';

/**
 * Para cada aviso pendente, procura o lançamento que o vínculo da loja aponta no mês da compra.
 * Só consulta enquanto o painel está aberto (`enabled`); falhas são silenciosas: sem a consulta o aviso
 * continua com Incluir/Ignorar normais.
 */
export function useDetectedMatches(purchases: DetectedPurchase[], enabled: boolean) {
  const [links, setLinks] = useState<InvoiceLink[]>([]);
  const [months, setMonths] = useState<Record<string, Transaction[]>>({});
  const [version, setVersion] = useState(0);

  const pending = useMemo(() => purchases.filter(p => p.status === 'pending'), [purchases]);
  const monthKeys = [...new Set(pending.map(p => p.date.slice(0, 7)))].sort().join(',');

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    api.getInvoiceLinks().then(list => !cancelled && setLinks(list)).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [enabled, version]);

  useEffect(() => {
    if (!enabled || !monthKeys) return;
    let cancelled = false;
    for (const key of monthKeys.split(',')) {
      api.getMonth(key)
        .then(month => !cancelled && setMonths(prev => ({ ...prev, [key]: month.transactions })))
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [enabled, monthKeys, version]);

  const matches = useMemo(() => {
    const result: Record<string, DetectedMatch> = {};
    for (const purchase of pending) {
      result[purchase.id] = findMatch(purchase, links, months[purchase.date.slice(0, 7)] ?? []);
    }
    return result;
  }, [pending, links, months]);

  return {
    matches,
    /** Lançamentos já carregados do mês da compra (para a escolha manual em Vincular) */
    transactionsOf: (purchase: DetectedPurchase) => months[purchase.date.slice(0, 7)] ?? [],
    /** Consulta de novo (depois de vincular ou atualizar um valor) */
    reload: () => setVersion(v => v + 1),
  };
}
