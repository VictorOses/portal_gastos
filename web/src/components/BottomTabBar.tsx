import { Wallet, LayoutDashboard } from 'lucide-react';
import { motion } from 'motion/react';
import { cn } from '../lib/utils';

export type MainView = 'home' | 'dashboard';

interface BottomTabBarProps {
  current: MainView;
  onChange: (view: MainView) => void;
}

const TABS: { id: MainView; label: string; icon: typeof Wallet }[] = [
  { id: 'home', label: 'Início', icon: Wallet },
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
];

/** Navegação principal do app, fixa na parte de baixo da tela (padrão de app financeiro) */
export function BottomTabBar({ current, onChange }: BottomTabBarProps) {
  return (
    <nav
      aria-label="Navegação principal"
      role="tablist"
      className="fixed bottom-0 inset-x-0 z-40 bg-[#0a0a0a] border-t border-[#1a1a1a]"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="max-w-5xl mx-auto grid grid-cols-2">
        {TABS.map(({ id, label, icon: Icon }) => {
          const isActive = current === id;
          return (
            <motion.button
              key={id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onChange(id)}
              whileTap={{ scale: 0.92 }}
              className={cn(
                "relative flex flex-col items-center justify-center gap-1 min-h-[56px] py-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-yellow-400/60",
                isActive ? "text-yellow-400" : "text-gray-500 hover:text-gray-300"
              )}
            >
              {isActive && (
                <motion.span
                  layoutId="tab-indicator"
                  className="absolute top-0 inset-x-6 h-0.5 bg-yellow-400 rounded-full"
                  transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                />
              )}
              <Icon className="w-5 h-5" aria-hidden="true" />
              <span className="text-[11px] font-bold">{label}</span>
            </motion.button>
          );
        })}
      </div>
    </nav>
  );
}
