import { CreditCard, LayoutDashboard, MoreHorizontal, Plus, Wallet } from 'lucide-react';
import { cn } from '../lib/utils';
import { AppLogo } from './AppLogo';
import type { MainView } from './BottomTabBar';

interface SideNavProps {
  current: MainView;
  onChange: (view: MainView) => void;
  onOpenMore: () => void;
  /** null = sem categorias visíveis no mês: esconde o botão */
  onAdd: (() => void) | null;
}

const ITEMS: { id: MainView; label: string; icon: typeof Wallet }[] = [
  { id: 'home', label: 'Início', icon: Wallet },
  { id: 'cards', label: 'Cartões', icon: CreditCard },
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
];

// Só ícone com o nome embaixo em telas menores; ícone e nome lado a lado nas maiores
const itemClass = "w-full min-h-[56px] xl:min-h-[48px] flex flex-col xl:flex-row items-center justify-center xl:justify-start gap-1 xl:gap-3 xl:px-3 rounded-xl text-xs xl:text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70";

/** Navegação do computador: a mesma da barra de baixo do celular, na lateral */
export function SideNav({ current, onChange, onOpenMore, onAdd }: SideNavProps) {
  return (
    <nav aria-label="Navegação principal" className="hidden lg:flex fixed inset-y-0 left-0 z-50 w-[96px] xl:w-[224px] flex-col gap-1 p-3 bg-surface border-r border-line">
      <div className="h-[52px] mb-3 flex items-center justify-center xl:justify-start gap-3 xl:px-1">
        <AppLogo className="w-10 h-10 rounded-xl" />
        <span className="hidden xl:inline font-bold font-display tracking-tight">Portal de Gastos</span>
      </div>
      {onAdd && (
        <button
          type="button"
          onClick={onAdd}
          aria-label="Novo lançamento"
          title="Novo lançamento"
          className="w-full min-h-[48px] mb-3 flex items-center justify-center gap-2 rounded-xl bg-accent-solid hover:bg-accent-solid-hover text-on-accent text-sm font-bold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
        >
          <Plus className="w-5 h-5" aria-hidden="true" />
          <span className="hidden xl:inline">Novo lançamento</span>
        </button>
      )}
      {ITEMS.map(({ id, label, icon: Icon }) => {
        const isActive = current === id || (id === 'cards' && current === 'reconcile');
        return (
          <button
            key={id}
            type="button"
            onClick={() => onChange(id)}
            aria-current={isActive ? 'page' : undefined}
            className={cn(itemClass, isActive ? "bg-accent/15 text-accent" : "text-muted hover:text-ink hover:bg-raised")}
          >
            <Icon className="w-5 h-5" aria-hidden="true" />
            {label}
          </button>
        );
      })}
      <button type="button" onClick={onOpenMore} aria-haspopup="dialog" className={cn(itemClass, "mt-auto text-muted hover:text-ink hover:bg-raised")}>
        <MoreHorizontal className="w-5 h-5" aria-hidden="true" />
        Mais
      </button>
    </nav>
  );
}
