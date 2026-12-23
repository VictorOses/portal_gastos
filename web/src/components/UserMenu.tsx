import { useEffect, useId, useRef, useState } from 'react';
import { MoreHorizontal, LogOut, DatabaseBackup, CreditCard as CardIcon, Tag as TagIcon, Users as UsersIcon, KeyRound, Settings, Sun, Moon, SunMoon, PiggyBank } from 'lucide-react';
import { cn } from '../lib/utils';
import { ThemeChoice } from '../lib/theme';
import { User } from '../types';

interface UserMenuProps {
  user: User;
  /** Ausentes para o perfil Usuário: só administrador gerencia cartões e tags */
  onOpenCards?: () => void;
  onOpenTags?: () => void;
  onOpenBackup: () => void;
  /** Ausente para administrador: ele troca a senha na própria linha da tela Usuários */
  onChangePassword?: () => void;
  /** Ausente para quem não é administrador (e no modo offline): a tela Usuários depende da API */
  onOpenUsers?: () => void;
  /** Ausente no modo offline: as configurações dependem da API */
  onOpenSettings?: () => void;
  onLogout: () => void;
  themeChoice: ThemeChoice;
  onChangeTheme: (choice: ThemeChoice) => void;
  /** Porquinho do saldo, com os comentários e os confetes */
  showPig: boolean;
  onTogglePig: () => void;
}

const THEMES: { id: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { id: 'light', label: 'Claro', icon: Sun },
  { id: 'dark', label: 'Escuro', icon: Moon },
  { id: 'auto', label: 'Auto', icon: SunMoon },
];

const itemClass = "w-full flex items-center gap-3 min-h-[44px] px-3 rounded-xl text-sm text-left transition-colors focus:outline-none focus-visible:bg-ink/10";

/** Ações menos usadas (cartões, tags, backup, criar conta, sair) agrupadas num menu */
export function UserMenu({ user, onOpenCards, onOpenTags, onOpenBackup, onChangePassword, onOpenUsers, onOpenSettings, onLogout, themeChoice, onChangeTheme, showPig, onTogglePig }: UserMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const panelId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    containerRef.current?.querySelector<HTMLButtonElement>('[data-menu-item]')?.focus();

    const handlePointerDown = (e: PointerEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setIsOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const select = (action: () => void) => {
    setIsOpen(false);
    // O foco volta ao botão do menu (e para ele ao fechar o modal que abrir)
    triggerRef.current?.focus();
    action();
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setIsOpen(open => !open)}
        aria-label="Mais opções"
        aria-expanded={isOpen}
        aria-controls={panelId}
        className={cn(
          "w-11 h-11 flex items-center justify-center bg-surface border border-line rounded-xl hover:bg-raised transition-colors",
          isOpen && "bg-raised border-edge"
        )}
      >
        <MoreHorizontal className="w-5 h-5" />
      </button>

      {isOpen && (
        <div
          id={panelId}
          className="absolute right-0 top-full mt-2 w-64 bg-surface border border-line rounded-2xl p-1.5 shadow-2xl z-50"
        >
          <div className="px-3 py-2 mb-1 border-b border-line">
            <p className="text-sm font-bold truncate">{user.name}</p>
            <p className="text-xs text-muted truncate">{user.email}</p>
          </div>
          {onOpenCards && (
            <button type="button" data-menu-item onClick={() => select(onOpenCards)} className={cn(itemClass, "hover:bg-ink/5")}>
              <CardIcon className="w-4 h-4 text-cat-credit" aria-hidden="true" />
              Cartões
            </button>
          )}
          {onOpenTags && (
            <button type="button" data-menu-item onClick={() => select(onOpenTags)} className={cn(itemClass, "hover:bg-ink/5")}>
              <TagIcon className="w-4 h-4 text-soft" aria-hidden="true" />
              Tags
            </button>
          )}
          {onOpenSettings && (
            <button type="button" data-menu-item onClick={() => select(onOpenSettings)} className={cn(itemClass, "hover:bg-ink/5")}>
              <Settings className="w-4 h-4 text-soft" aria-hidden="true" />
              Configurações
            </button>
          )}
          <button type="button" data-menu-item onClick={() => select(onOpenBackup)} className={cn(itemClass, "hover:bg-ink/5")}>
            <DatabaseBackup className="w-4 h-4 text-accent" aria-hidden="true" />
            Backup dos dados
          </button>
          {onChangePassword && (
            <button type="button" data-menu-item onClick={() => select(onChangePassword)} className={cn(itemClass, "hover:bg-ink/5")}>
              <KeyRound className="w-4 h-4 text-accent" aria-hidden="true" />
              Alterar senha
            </button>
          )}
          {onOpenUsers && (
            <button type="button" data-menu-item onClick={() => select(onOpenUsers)} className={cn(itemClass, "hover:bg-ink/5")}>
              <UsersIcon className="w-4 h-4 text-ok" aria-hidden="true" />
              Usuários
            </button>
          )}
          <div className="my-1 border-t border-line" />
          {/* Muda na hora, sem fechar o menu: dá para comparar antes de escolher */}
          <div role="group" aria-label="Tema do app" className="px-1.5 py-1">
            <p className="px-1.5 pb-1.5 text-xs font-semibold text-muted">Tema</p>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-raised">
              {THEMES.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChangeTheme(id)}
                  aria-pressed={themeChoice === id}
                  aria-label={id === 'auto' ? 'Automático: segue o aparelho' : label}
                  title={id === 'auto' ? 'Segue o tema do aparelho' : undefined}
                  className={cn(
                    "min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-lg text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                    themeChoice === id ? "bg-accent-solid text-on-accent" : "text-muted hover:text-ink",
                  )}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>
          </div>
          <button type="button" role="switch" aria-checked={showPig} data-menu-item onClick={onTogglePig} className={cn(itemClass, "hover:bg-ink/5")}>
            <PiggyBank className="w-4 h-4 text-soft" aria-hidden="true" />
            <span className="flex-1">Porquinho</span>
            <span className={cn("w-10 h-6 p-0.5 rounded-full border transition-colors", showPig ? "bg-accent-solid border-accent-solid" : "bg-raised border-edge")} aria-hidden="true">
              <span className={cn("block w-[18px] h-[18px] rounded-full transition-transform", showPig ? "translate-x-4 bg-on-accent" : "bg-muted")} />
            </span>
          </button>
          <div className="my-1 border-t border-line" />
          <button type="button" data-menu-item onClick={() => select(onLogout)} className={cn(itemClass, "text-bad hover:bg-bad/10")}>
            <LogOut className="w-4 h-4" aria-hidden="true" />
            Sair
          </button>
        </div>
      )}
    </div>
  );
}
