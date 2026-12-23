import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { DetectedPurchase, DetectedStatus } from '../types';

/** De quanto em quanto tempo a lista é atualizada enquanto a aba está visível */
const REFRESH_MS = 60_000;

/**
 * Compras avisadas pelo atalho do iPhone. A lista é só de avisos: nada aqui altera lançamentos.
 * Atualiza ao abrir, ao voltar para a aba e a cada minuto.
 */
export function useDetectedPurchases(enabled: boolean) {
  const [items, setItems] = useState<DetectedPurchase[]>([]);

  const refresh = useCallback(async () => {
    try {
      setItems(await api.getDetectedPurchases());
    } catch {
      // Silencioso: se falhar, o sino só não atualiza; o resto do app não depende disso
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void refresh();
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    const timer = window.setInterval(refreshIfVisible, REFRESH_MS);
    document.addEventListener('visibilitychange', refreshIfVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshIfVisible);
    };
  }, [enabled, refresh]);

  const change = useCallback(async (id: string, action: () => Promise<DetectedPurchase>) => {
    try {
      const updated = await action();
      setItems(prev => prev.map(i => (i.id === id ? updated : i)));
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível atualizar a compra.');
      return false;
    }
  }, []);

  return {
    items,
    pendingCount: items.filter(i => i.status === 'pending').length,
    refresh,
    /** Fora de pendente, a API apaga o local do aviso */
    setStatus: (id: string, status: DetectedStatus) => change(id, () => api.setDetectedStatus(id, status)),
    setPlace: (id: string, place: string | null) => change(id, () => api.setDetectedPlace(id, place)),
  };
}
