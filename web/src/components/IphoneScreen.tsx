import type { ComponentType, ReactNode } from 'react';
import { motion } from 'motion/react';
import { Check, ChevronLeft, CircleChevronDown, CircleX } from 'lucide-react';
import { cn } from '../lib/utils';

/**
 * Peças para desenhar telas do iPhone (iOS 27) no passo a passo do atalho: moldura, listas, chaves e avisos.
 * É só ilustração (aria-hidden): o texto do passo diz a mesma coisa. Cores em index.css (--ios-*).
 */

type IconType = ComponentType<{ className?: string }>;

const iosFont = { fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, sans-serif' };

function StatusBar({ time, className }: { time: string; className?: string }) {
  return (
    <div className={cn('relative h-10 shrink-0 flex items-center justify-between pl-7 pr-5 text-[11px] font-semibold', className)}>
      <span>{time}</span>
      <span className="absolute left-1/2 top-2.5 -translate-x-1/2 w-[72px] h-[21px] rounded-full bg-ios-frame ring-1 ring-ios-sep/40" />
      <svg viewBox="0 0 54 12" className="w-[50px] h-[11px]" fill="currentColor">
        <rect x="0" y="7" width="3" height="4" rx="1" />
        <rect x="4.5" y="5" width="3" height="6" rx="1" />
        <rect x="9" y="3" width="3" height="8" rx="1" />
        <rect x="13.5" y="1" width="3" height="10" rx="1" />
        <path d="M25.5 11 28 8.2a3.6 3.6 0 0 0-5 0L25.5 11Zm-4-4.4 1 1.1a4.4 4.4 0 0 1 6 0l1-1.1a5.9 5.9 0 0 0-8 0ZM19.300 4.200l1 1.100a7.700 7.700 0 0 1 10.400 0l1-1.100a9.200 9.200 0 0 0-12.400 0Z" />
        <rect x="36" y="1.500" width="15" height="9" rx="2.800" fill="none" stroke="currentColor" opacity="0.5" />
        <rect x="37.500" y="3" width="10" height="6" rx="1.500" />
        <path d="M52.300 4.500v3c.8-.3 1.200-.8 1.200-1.500s-.4-1.200-1.200-1.500Z" opacity="0.5" />
      </svg>
    </div>
  );
}

/** Aparelho visto de frente; a parte de baixo some no fundo, para caber na janela */
function Device({ children, screenClass }: { children: ReactNode; screenClass: string }) {
  return (
    <div
      aria-hidden="true"
      style={iosFont}
      className="relative mx-auto w-[276px] h-[348px] overflow-hidden select-none [mask-image:linear-gradient(to_bottom,black_84%,transparent)]"
    >
      {/* Botões laterais */}
      <span className="absolute left-0 top-[92px] w-[3px] h-6 rounded-l bg-ios-metal" />
      <span className="absolute left-0 top-[132px] w-[3px] h-11 rounded-l bg-ios-metal" />
      <span className="absolute left-0 top-[184px] w-[3px] h-11 rounded-l bg-ios-metal" />
      <span className="absolute right-0 top-[150px] w-[3px] h-16 rounded-r bg-ios-metal" />
      <div className="absolute inset-x-[3px] top-0 h-[560px] rounded-[46px] bg-ios-metal p-[3px]">
        <div className="h-full rounded-[43px] bg-ios-frame p-[6px]">
          <div className={cn('h-full rounded-[37px] overflow-hidden flex flex-col', screenClass)}>{children}</div>
        </div>
      </div>
    </div>
  );
}

const roundButton = 'w-8 h-8 rounded-full flex items-center justify-center shrink-0';

/** Tela do app Atalhos: barra de status, título e botões redondos nas pontas */
export function AppScreen({ title, icon, done, children }: { title: string; icon?: ReactNode; done?: boolean; children: ReactNode }) {
  return (
    <Device screenClass="bg-ios-bg text-ios-label">
      <StatusBar time="9:41" />
      <div className="px-3.5 pt-1 pb-3 flex items-center gap-2">
        <span className={cn(roundButton, 'bg-ios-cell border border-ios-sep')}><ChevronLeft className="w-[18px] h-[18px]" /></span>
        <span className="min-w-0 flex-1 flex items-center justify-center gap-1.5 text-[13px] font-semibold">{icon}<span className="truncate">{title}</span></span>
        {done
          ? <Tap round><span className={cn(roundButton, 'bg-ios-blue text-white')}><Check className="w-[18px] h-[18px]" /></span></Tap>
          : <span className="w-8 shrink-0" />}
      </div>
      <div className="px-3 space-y-3">{children}</div>
    </Device>
  );
}

/** Tela bloqueada, para mostrar os avisos chegando */
export function LockScreen({ date, time, children }: { date: string; time: string; children: ReactNode }) {
  return (
    <Device screenClass="iphone-papel text-white">
      <StatusBar time="" />
      <p className="text-center text-xs font-semibold pt-1">{date}</p>
      <p className="text-center text-[54px] leading-none font-semibold tracking-tight pb-5">{time}</p>
      <div className="px-2.5 space-y-2">{children}</div>
    </Device>
  );
}

export function NotificationBanner({ icon, title, when, delay, children }: {
  icon: ReactNode; title: string; when: string; delay: number; children: ReactNode;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: -16, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ delay, duration: 0.35, ease: 'easeOut' }}
      className="flex items-start gap-2.5 rounded-[20px] bg-ios-cell/95 text-ios-label p-2.5"
    >
      {icon}
      <div className="min-w-0 flex-1 text-xs leading-snug">
        <p className="flex justify-between gap-2 font-semibold"><span className="truncate">{title}</span><span className="font-normal text-ios-label2 shrink-0">{when}</span></p>
        <p>{children}</p>
      </div>
    </motion.div>
  );
}

/** Ícone de app: quadrado de cantos arredondados */
export function AppIcon({ icon: Icon, className, small }: { icon: IconType; className: string; small?: boolean }) {
  return (
    <span className={cn('flex items-center justify-center text-white shrink-0', small ? 'w-6 h-6 rounded-[7px]' : 'w-9 h-9 rounded-[10px]', className)}>
      <Icon className={small ? 'w-3.5 h-3.5' : 'w-5 h-5'} />
    </span>
  );
}

/** Cartão branco com linhas separadas, o bloco básico do iOS */
export function Group({ children }: { children: ReactNode }) {
  return <div className="rounded-[20px] bg-ios-cell divide-y divide-ios-sep">{children}</div>;
}

export function Cell({ icon, value, tap, children }: { icon?: ReactNode; value?: ReactNode; tap?: boolean; children: ReactNode }) {
  const row = (
    <div className="min-h-[40px] px-3.5 py-2 flex items-center gap-2.5 text-[13px] leading-tight">
      {icon}
      <span className="min-w-0 flex-1">{children}</span>
      {value}
    </div>
  );
  return tap ? <Tap>{row}</Tap> : row;
}

/** Cabeçalho do gatilho ou da ação: ícone, frase com partes azuis e os botões de abrir e remover */
export function CardTitle({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="px-3 py-2.5 flex items-center gap-2 text-[13px] leading-[1.7]">
      {icon}
      <span className="min-w-0 flex-1">{children} <CircleChevronDown className="inline w-[18px] h-[18px] text-ios-blue" /></span>
      <CircleX className="w-[18px] h-[18px] text-ios-label2 shrink-0" />
    </div>
  );
}

/** Parte editável de uma frase, em azul; breaks deixa um endereço comprido ocupar mais de uma linha */
export function Slot({ children, breaks }: { children: ReactNode; breaks?: boolean }) {
  return <span className={cn('rounded-md bg-ios-blue/15 text-ios-blue px-1.5 py-0.5 font-medium box-decoration-clone', breaks ? 'break-all' : 'whitespace-nowrap')}>{children}</span>;
}

export function Blue({ children }: { children: ReactNode }) {
  return <span className="text-ios-blue">{children}</span>;
}

/** Chave do iOS 27 (cápsula larga), que desliza até a posição pedida */
export function IosSwitch({ on }: { on: boolean }) {
  return (
    <span className={cn('relative w-[46px] h-[22px] rounded-full shrink-0', on ? 'bg-ios-green' : 'bg-ios-off')}>
      <motion.span
        className="absolute top-0.5 left-0.5 w-[27px] h-[18px] rounded-full bg-white"
        initial={{ x: on ? 0 : 15 }}
        animate={{ x: on ? 15 : 0 }}
        transition={{ delay: 0.5, duration: 0.25 }}
      />
    </span>
  );
}

/** Contorno que pulsa três vezes para mostrar onde tocar */
export function Tap({ round, children }: { round?: boolean; children: ReactNode }) {
  const shape = round ? 'rounded-full' : 'rounded-[14px]';
  return (
    <div className="relative">
      {children}
      <span className={cn('absolute -inset-0.5 border-2 border-ios-mark', shape)} />
      <motion.span
        className={cn('absolute -inset-0.5 border-2 border-ios-mark', shape)}
        initial={{ opacity: 0, scale: 1 }}
        animate={{ opacity: [0, 0.9, 0], scale: round ? [1, 1.2, 1.45] : [1, 1.03, 1.07] }}
        transition={{ duration: 1.1, repeat: 2, delay: 0.35, ease: 'easeOut' }}
      />
    </div>
  );
}
