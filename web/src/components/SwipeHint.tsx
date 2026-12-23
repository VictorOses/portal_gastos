import { useEffect } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { motion } from 'motion/react';

const HINT_DURATION_MS = 4000;

interface SwipeHintProps {
  onDismiss: () => void;
}

/**
 * Dica de uma única vez: some sozinha depois de alguns segundos (ou no primeiro deslize, quem controla é o pai).
 * Não é interativa nem lida por leitor de tela: os botões de seta são o caminho acessível.
 */
export function SwipeHint({ onDismiss }: SwipeHintProps) {
  useEffect(() => {
    const timer = window.setTimeout(onDismiss, HINT_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [onDismiss]);

  return (
    <motion.div
      aria-hidden="true"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 6 }}
      transition={{ duration: 0.25 }}
      style={{ bottom: 'calc(env(safe-area-inset-bottom) + 122px)' }}
      className="sm:hidden pointer-events-none fixed inset-x-0 mx-auto w-fit z-30 flex items-center gap-2 whitespace-nowrap rounded-full border border-line bg-raised px-3 py-1.5 text-xs font-medium text-ink shadow-lg"
    >
      <ChevronLeft className="w-3.5 h-3.5 text-muted" />
      Deslize para trocar de mês
      <ChevronRight className="w-3.5 h-3.5 text-muted" />
    </motion.div>
  );
}
