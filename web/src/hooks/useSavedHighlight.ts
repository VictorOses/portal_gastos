import { useEffect, useRef } from 'react';
import { Transaction } from '../types';

/** Mostra onde ficou o lançamento que acabou de ser salvo: a linha (ou o card, se ela não estiver à vista) acende por um instante */
export function useSavedHighlight<T extends HTMLElement>(saved: { id: string } | null | undefined, items: Transaction[]) {
  const ref = useRef<T>(null);
  const shown = useRef(saved);
  useEffect(() => {
    if (!saved || saved === shown.current || !items.some(i => i.id === saved.id)) return;
    shown.current = saved;
    // Espera a janela fechar e a linha abrir. Sem cancelar: a tela pode redesenhar nesse meio-tempo
    setTimeout(() => {
      const row = ref.current?.querySelector<HTMLElement>(`[data-row="${saved.id}"]`);
      const element = row ?? ref.current;
      if (!element) return;
      const { top, bottom } = element.getBoundingClientRect();
      if (top < 80 || bottom > window.innerHeight - 100) element.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      element.animate(row
        ? [{ backgroundColor: 'rgb(var(--accent) / 0.28)' }, { backgroundColor: 'rgb(var(--accent) / 0.28)', offset: 0.35 }, { backgroundColor: 'rgb(var(--accent) / 0)' }]
        : [{ boxShadow: '0 0 0 3px rgb(var(--accent) / 0.6)' }, { boxShadow: '0 0 0 3px rgb(var(--accent) / 0)' }],
      { duration: 1500, easing: 'ease-out' });
    }, 320);
  }, [saved, items]);
  return ref;
}
