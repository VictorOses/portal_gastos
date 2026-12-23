import { Handshake, LogOut, DatabaseBackup, UserRound, Tag as TagIcon, Users as UsersIcon, KeyRound, ScanFace, Settings, Sun, Moon, SunMoon, PiggyBank } from 'lucide-react';
import { useModal } from '../hooks/useModal';
import { cn } from '../lib/utils';
import { ThemeChoice } from '../lib/theme';
import { User } from '../types';
import { ModalShell } from './ModalShell';

interface MoreModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User;
  /** Ausente para o perfil Usuário: só administrador gerencia tags */
  onOpenTags?: () => void;
  onOpenSharing: () => void;
  /** Com quem há gastos divididos */
  sharingName?: string;
  onOpenBackup: () => void;
  /** Ausente para administrador: ele troca a senha na própria linha da tela Usuários */
  onChangePassword?: () => void;
  /** Ausente para quem não é administrador (e no modo offline): a tela Usuários depende da API */
  onOpenUsers?: () => void;
  /** Ausente no modo offline: as configurações dependem da API */
  onOpenSettings?: () => void;
  /** Ausente no modo offline: quem confere a biometria é a API */
  onOpenAccessKeys?: () => void;
  /** Este aparelho já entra com a biometria */
  hasAccessKey: boolean;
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

const itemClass = "w-full flex items-center gap-3 min-h-[52px] px-3 rounded-xl text-sm text-left transition-colors focus:outline-none focus-visible:bg-ink/10";

/** Aba "Mais": o que se usa de vez em quando (tags, configurações, backup, tema, sair) */
export function MoreModal({ isOpen, onClose, user, onOpenTags, onOpenSharing, sharingName, onOpenBackup, onChangePassword, onOpenUsers, onOpenSettings, onOpenAccessKeys, hasAccessKey, onLogout, themeChoice, onChangeTheme, showPig, onTogglePig }: MoreModalProps) {
  const dialogRef = useModal<HTMLDivElement>(isOpen, onClose);

  const select = (action: () => void) => {
    onClose();
    action();
  };

  return (
    <ModalShell isOpen={isOpen} dialogRef={dialogRef} onClose={onClose} titleId="more-title" title={user.name} description={user.email} icon={UserRound}>
      <div className="p-3" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
          {onOpenTags && (
            <button type="button" onClick={() => select(onOpenTags)} className={cn(itemClass, "hover:bg-ink/5")}>
              <TagIcon className="w-4 h-4 text-soft" aria-hidden="true" />
              Tags
            </button>
          )}
          <button type="button" onClick={() => select(onOpenSharing)} className={cn(itemClass, "hover:bg-ink/5")}>
            <Handshake className="w-4 h-4 text-cat-shared" aria-hidden="true" />
            <span className="flex-1">Dividir gastos</span>
            {sharingName && <span className="text-xs text-muted">com {sharingName}</span>}
          </button>
          {onOpenSettings && (
            <button type="button" onClick={() => select(onOpenSettings)} className={cn(itemClass, "hover:bg-ink/5")}>
              <Settings className="w-4 h-4 text-soft" aria-hidden="true" />
              Configurações
            </button>
          )}
          <button type="button" onClick={() => select(onOpenBackup)} className={cn(itemClass, "hover:bg-ink/5")}>
            <DatabaseBackup className="w-4 h-4 text-accent" aria-hidden="true" />
            Backup dos dados
          </button>
          {onOpenAccessKeys && (
            <button type="button" onClick={() => select(onOpenAccessKeys)} className={cn(itemClass, "hover:bg-ink/5")}>
              <ScanFace className="w-4 h-4 text-accent" aria-hidden="true" />
              <span className="flex-1">Entrar sem senha</span>
              <span className="text-xs text-muted">{hasAccessKey ? 'Ativado' : 'Desativado'}</span>
            </button>
          )}
          {onChangePassword && (
            <button type="button" onClick={() => select(onChangePassword)} className={cn(itemClass, "hover:bg-ink/5")}>
              <KeyRound className="w-4 h-4 text-accent" aria-hidden="true" />
              Alterar senha
            </button>
          )}
          {onOpenUsers && (
            <button type="button" onClick={() => select(onOpenUsers)} className={cn(itemClass, "hover:bg-ink/5")}>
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
          <button type="button" role="switch" aria-checked={showPig} onClick={onTogglePig} className={cn(itemClass, "hover:bg-ink/5")}>
            <PiggyBank className="w-4 h-4 text-soft" aria-hidden="true" />
            <span className="flex-1">Porquinho</span>
            <span className={cn("w-10 h-6 p-0.5 rounded-full border transition-colors", showPig ? "bg-accent-solid border-accent-solid" : "bg-raised border-edge")} aria-hidden="true">
              <span className={cn("block w-[18px] h-[18px] rounded-full transition-transform", showPig ? "translate-x-4 bg-on-accent" : "bg-muted")} />
            </span>
          </button>
          <div className="my-1 border-t border-line" />
          <button type="button" onClick={() => select(onLogout)} className={cn(itemClass, "text-bad hover:bg-bad/10")}>
            <LogOut className="w-4 h-4" aria-hidden="true" />
            Sair
          </button>
      </div>
    </ModalShell>
  );
}
