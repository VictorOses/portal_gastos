import type { ComponentType, ReactNode, Ref } from 'react';
import { X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '../lib/utils';

interface ModalShellProps {
  isOpen: boolean;
  /** Ref do painel (vem de useModal: Esc, foco preso, scroll travado) */
  dialogRef: Ref<HTMLDivElement>;
  onClose: () => void;
  titleId: string;
  title: string;
  description?: string;
  descriptionId?: string;
  /** Ícone no selo do cabeçalho (mesmo padrão dos painéis do Dashboard) */
  icon?: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  /** Cores do selo do ícone; padrão: destaque do app */
  iconClassName?: string;
  /** Largura no desktop (no celular é sempre folha de baixo para cima) */
  size?: 'md' | 'lg';
  /** Aviso por cima do modal (ex.: sair sem salvar) */
  overlay?: ReactNode;
  children: ReactNode;
}

/**
 * Casca comum de todos os modais: cabeçalho com título, descrição, ícone e botão Fechar (44px),
 * corpo rolável, fechar no clique fora e no Esc. No celular abre como folha de baixo para cima.
 */
export function ModalShell({
  isOpen, dialogRef, onClose, titleId, title, description, descriptionId, icon: Icon, iconClassName, size = 'md', overlay, children,
}: ModalShellProps) {
  // No celular a janela sobe como uma folha, com um leve impulso
  const isPhone = window.matchMedia('(max-width: 639px)').matches;
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center sm:p-4 bg-overlay"
          onClick={e => e.target === e.currentTarget && onClose()}
        >
          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={description ? descriptionId : undefined}
            initial={isPhone ? { y: 120 } : { y: 24, scale: 0.97 }}
            animate={{ y: 0, scale: 1 }}
            exit={isPhone ? { y: 120, transition: { duration: 0.18 } } : { y: 24, scale: 0.97 }}
            transition={isPhone ? { type: 'spring', stiffness: 420, damping: 34 } : { duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className={cn(
              "relative w-full max-h-[88vh] sm:max-h-[85vh] flex flex-col bg-surface border border-line shadow-lift rounded-t-3xl sm:rounded-3xl overflow-hidden",
              "before:absolute before:inset-x-0 before:top-0 before:h-px before:bg-gradient-to-r before:from-transparent before:via-accent/40 before:to-transparent",
              size === 'lg' ? "sm:max-w-xl" : "sm:max-w-lg"
            )}
          >
            {/* Alça de folha: só aparece no celular, indica que dá para arrastar/fechar */}
            <div className="sm:hidden flex justify-center pt-2.5 pb-0.5 shrink-0" aria-hidden="true">
              <span className="w-9 h-1.5 rounded-full bg-edge/80" />
            </div>

            <header className="flex items-start gap-3.5 px-6 pt-4 sm:pt-6 pb-5 border-b border-line shrink-0">
              {Icon && (
                <span className={cn("w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 bg-accent/15 text-accent ring-1 ring-accent/20", iconClassName)}>
                  <Icon className="w-5 h-5" aria-hidden={true} />
                </span>
              )}
              <div className="min-w-0 flex-1 pt-0.5">
                <h2 id={titleId} className="text-lg font-bold font-display leading-tight tracking-tight">{title}</h2>
                {description && <p id={descriptionId} className="text-sm text-muted mt-1 leading-snug">{description}</p>}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar"
                className="w-11 h-11 -mr-1.5 -mt-1 flex items-center justify-center rounded-xl text-muted hover:text-ink hover:bg-ink/10 active:scale-95 transition-all shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </header>

            <div className="relative flex-1 min-h-0 overflow-y-auto overscroll-contain">
              {children}
            </div>
            {overlay}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
