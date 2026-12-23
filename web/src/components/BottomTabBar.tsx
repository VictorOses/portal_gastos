import { Wallet, LayoutDashboard, FileSearch, CreditCard, Plus } from 'lucide-react';
import { motion } from 'motion/react';
import { cn } from '../lib/utils';

export type MainView = 'home' | 'reconcile' | 'dashboard';

interface BottomTabBarProps {
  current: MainView;
  onChange: (view: MainView) => void;
  /** Atalho para a janela de cartões (não é uma aba) */
  /** Ausente para o perfil Usuário: o espaço fica vazio */
  onOpenCards?: () => void;
  /** Botão central: novo lançamento (sempre ao alcance do polegar) */
  /** null = sem categorias visíveis no mês: esconde o botão */
  onAdd: (() => void) | null;
}

const TABS: { id: MainView; label: string; icon: typeof Wallet }[] = [
  { id: 'home', label: 'Início', icon: Wallet },
  { id: 'reconcile', label: 'Conciliar', icon: FileSearch },
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
];

const itemClass = "relative h-[54px] min-w-0 flex flex-col items-center justify-center gap-1 rounded-xl transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70";

/**
 * Navegação principal: barra flutuante embaixo da tela, com dois itens de cada lado
 * e o botão de novo lançamento no centro (padrão de app financeiro).
 */
export function BottomTabBar({ current, onChange, onOpenCards, onAdd }: BottomTabBarProps) {
  const renderTab = ({ id, label, icon: Icon }: (typeof TABS)[number]) => {
    const isActive = current === id;
    return (
      <motion.button
        key={id}
        type="button"
        onClick={() => onChange(id)}
        aria-current={isActive ? 'page' : undefined}
        whileTap={{ scale: 0.92 }}
        className={cn(
          itemClass,
          isActive ? "text-accent" : "text-muted hover:text-ink"
        )}
      >
        {isActive && (
          <motion.span
            layoutId="tab-pill"
            aria-hidden="true"
            className="absolute inset-0 rounded-xl bg-accent/15"
            transition={{ type: 'spring', stiffness: 400, damping: 32 }}
          />
        )}
        <Icon className="relative w-5 h-5" aria-hidden="true" />
        <span className="relative text-xs font-semibold">{label}</span>
      </motion.button>
    );
  };

  const [home, reconcile, dashboard] = TABS;

  return (
    <nav
      aria-label="Navegação principal"
      className="fixed bottom-0 inset-x-0 z-40 pointer-events-none px-3"
      style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 12px)' }}
    >
      <div className="pointer-events-auto relative mx-auto max-w-md h-[68px] grid grid-cols-[1fr_1fr_64px_1fr_1fr] gap-0.5 items-center px-1.5 rounded-2xl bg-surface/95 border border-line card-elevated">
        {renderTab(home)}
        {renderTab(reconcile)}

        <div className="flex justify-center">
          {onAdd && (
            <motion.button
              type="button"
              onClick={onAdd}
              aria-label="Novo lançamento"
              title="Novo lançamento"
              whileTap={{ scale: 0.9 }}
              className="group -mt-9 w-14 h-14 flex items-center justify-center rounded-2xl bg-accent-solid hover:bg-accent-solid-hover text-on-accent shadow-lift ring-4 ring-canvas transition-colors focus:outline-none focus-visible:ring-accent"
            >
              <Plus className="w-6 h-6 transition-transform duration-300 group-hover:rotate-90 group-active:rotate-90" aria-hidden="true" />
            </motion.button>
          )}
        </div>

        {renderTab(dashboard)}
        {onOpenCards ? (
          <button type="button" onClick={onOpenCards} aria-haspopup="dialog" className={cn(itemClass, "text-muted hover:text-ink")}>
            <CreditCard className="w-5 h-5" aria-hidden="true" />
            <span className="text-xs font-semibold">Cartões</span>
          </button>
        ) : (
          <div aria-hidden="true" />
        )}
      </div>
    </nav>
  );
}
