import { cn } from '../lib/utils';

/** Ícone do sistema: o mesmo desenho da aba do navegador e da tela inicial (public/icone.svg) */
export function AppLogo({ className }: { className?: string }) {
  return <img src="/icone.svg" alt="" className={cn("block shrink-0", className)} />;
}
