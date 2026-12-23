import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { PigAction, PigEvent, PigMood, pokeEvent } from '../lib/pig';
import { cn } from '../lib/utils';

/** Quanto tempo o balão fica na tela */
const TALK_MS = 3200;

const INK = 'rgb(var(--pig-ink))';

const ACTION_CLASS: Record<PigAction, string> = {
  spend: 'pig-hurt', faint: 'pig-faint', earn: 'pig-jump', relief: 'pig-jump', poke: 'pig-wobble', dizzy: 'pig-spin',
};

/** O cofrinho, desenhado em código. A cara muda com o humor. */
function PigDrawing({ mood }: { mood: PigMood }) {
  const eyes = {
    cool: (
      <g fill={INK}>
        <path d="M34 42h22v7a9 9 0 0 1-9 9h-4a9 9 0 0 1-9-9zM64 42h22v7a9 9 0 0 1-9 9h-4a9 9 0 0 1-9-9z" />
        <path d="M30 41h60v4H30z" />
        <path d="M38 46l6 0-5 7zM68 46l6 0-5 7z" fill="white" opacity="0.5" />
      </g>
    ),
    happy: <g fill={INK} className="pig-eyes"><circle cx="46" cy="48" r="4.5" /><circle cx="74" cy="48" r="4.5" /></g>,
    worried: (
      <>
        <g fill={INK} className="pig-eyes"><circle cx="46" cy="50" r="4.5" /><circle cx="74" cy="50" r="4.5" /></g>
        <path d="M38 42l12-4M82 42l-12-4" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
      </>
    ),
    broke: <path d="M41 44l9 9m0-9l-9 9M70 44l9 9m0-9l-9 9" stroke={INK} strokeWidth="3" strokeLinecap="round" />,
    sleeping: <path d="M40 49q6 5 12 0M68 49q6 5 12 0" fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" />,
  }[mood];
  const mouth = { cool: 'M52 78q10 6 18-1', happy: 'M51 77q9 8 18 0', worried: 'M53 80q7-5 14 0', broke: 'M52 80q4-4 8 0t8 0', sleeping: 'M57 79h6' }[mood];

  return (
    <svg viewBox="0 0 120 104" className="block w-full h-auto overflow-visible" aria-hidden="true">
      <path d="M101 58q12-2 9-10t-9 0 7 12" fill="none" stroke="rgb(var(--pig-dark))" strokeWidth="3.5" strokeLinecap="round" />
      <rect x="32" y="82" width="14" height="18" rx="6" fill="rgb(var(--pig-dark))" />
      <rect x="74" y="82" width="14" height="18" rx="6" fill="rgb(var(--pig-dark))" />
      <path d="M26 34q-6-20 4-24 14 4 18 16zM94 34q6-20-4-24-14 4-18 16z" fill="rgb(var(--pig-dark))" />
      <ellipse cx="60" cy="56" rx="43" ry="35" fill="rgb(var(--pig))" />
      <rect x="49" y="25" width="22" height="5" rx="2.5" fill={INK} opacity="0.75" />
      <ellipse cx="31" cy="62" rx="6" ry="4" fill="rgb(var(--pig-dark))" opacity="0.6" />
      <ellipse cx="89" cy="62" rx="6" ry="4" fill="rgb(var(--pig-dark))" opacity="0.6" />
      {eyes}
      <ellipse cx="60" cy="64" rx="14" ry="9.5" fill="rgb(var(--pig-dark))" />
      <ellipse cx="55" cy="64" rx="2.4" ry="3.6" fill={INK} />
      <ellipse cx="65" cy="64" rx="2.4" ry="3.6" fill={INK} />
      <path d={mouth} fill="none" stroke={INK} strokeWidth="2.8" strokeLinecap="round" />
      {(mood === 'worried' || mood === 'broke') && <path className="pig-sweat" d="M94 30q7 9 0 13-7-4 0-13z" fill="rgb(var(--info))" />}
      {mood === 'sleeping' && (
        <g fill="rgb(var(--soft))" fontWeight="800" className="pig-zzz"><text x="90" y="26" fontSize="15">z</text><text x="101" y="14" fontSize="19">z</text></g>
      )}
    </svg>
  );
}

/** O que voa em volta: o dinheiro indo embora ou as moedas caindo na fenda */
function Flying({ action }: { action: PigAction }) {
  const isEarning = action === 'earn' || action === 'relief';
  if (!isEarning && action !== 'spend' && action !== 'faint') return null;
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-0">
      {[0, 1, 2].slice(0, action === 'relief' ? 1 : 3).map(i => (
        <span
          key={i}
          className={cn('absolute left-1/2 text-xl leading-none', isEarning ? 'pig-coin-in -top-1' : 'pig-money-out top-0')}
          style={{ animationDelay: `${i * 0.16}s`, marginLeft: isEarning ? -10 : -22 + i * 14 }}
        >
          {isEarning ? '🪙' : '💸'}
        </span>
      ))}
    </span>
  );
}

/** O porquinho, reagindo ao último acontecimento */
function PigBody({ mood, event }: { mood: PigMood; event: PigEvent | null }) {
  return (
    <span className="relative block">
      <span key={event?.at ?? 'idle'} className={cn('block', event ? ACTION_CLASS[event.action] : mood === 'worried' ? 'pig-shiver' : 'pig-breathe')}>
        <PigDrawing mood={event && mood === 'sleeping' ? 'happy' : event?.action === 'faint' || event?.action === 'dizzy' ? 'broke' : mood} />
      </span>
      {event && <span key={`${event.at}-voa`}><Flying action={event.action} /></span>}
    </span>
  );
}

/** Guarda o acontecimento só enquanto o porquinho está falando */
function useTalking(event: PigEvent | null) {
  const [current, setCurrent] = useState<PigEvent | null>(null);
  useEffect(() => {
    if (!event || Date.now() - event.at > TALK_MS) return;
    setCurrent(event);
    const timer = setTimeout(() => setCurrent(null), TALK_MS);
    return () => clearTimeout(timer);
  }, [event]);
  return current;
}

const bubbleClass = "absolute right-0 w-max max-w-[230px] px-3 py-2 rounded-2xl bg-ink text-canvas text-xs font-bold leading-snug shadow-lift pointer-events-none";

interface PigMascotProps {
  mood: PigMood;
  /** Acontecimento do mês (gasto, entrada...) */
  event: PigEvent | null;
}

/** Porquinho do card do saldo. Tocar nele rende uma resposta; insistir demais, uma tontura. */
export function PigMascot({ mood, event }: PigMascotProps) {
  const [poke, setPoke] = useState<PigEvent | null>(null);
  const pokes = useRef<number[]>([]);
  const latest = poke && (!event || poke.at > event.at) ? poke : event;
  const talking = useTalking(latest);

  return (
    <div id="porquinho" className="relative shrink-0 w-[72px] max-[379px]:w-14 md:w-24">
      <button
        type="button"
        aria-label="Cutucar o porquinho"
        onClick={() => {
          const now = Date.now();
          pokes.current = [...pokes.current.filter(t => now - t < 2000), now];
          const isDizzy = pokes.current.length >= 5;
          if (isDizzy) pokes.current = [];
          setPoke(pokeEvent(mood, isDizzy));
        }}
        className="block w-full rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
      >
        <PigBody mood={mood} event={talking} />
      </button>
      <AnimatePresence>
        {talking && (
          // O aviso da ação já é lido pelo leitor de tela; a brincadeira é só visual
          <motion.p
            key={talking.at}
            aria-hidden="true"
            initial={{ opacity: 0, scale: 0.6, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.8 }}
            transition={{ type: 'spring', stiffness: 500, damping: 24 }}
            className={cn(bubbleClass, "top-full mt-2 z-10 origin-top-right lg:top-2 lg:mt-0 lg:right-auto lg:left-full lg:ml-3 lg:origin-left")}
          >
            <span className="absolute right-8 -top-1 lg:right-auto lg:-left-1 lg:top-3 w-3 h-3 rotate-45 bg-ink" />
            {talking.text}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Quando o card do saldo está fora da tela, o porquinho espia por trás da barra de baixo */
export function PigPeek({ mood, event }: PigMascotProps) {
  const talking = useTalking(event);
  return (
    <div
      aria-hidden="true"
      className="fixed z-30 pointer-events-none w-20 bottom-[calc(env(safe-area-inset-bottom)+62px)] right-[max(28px,calc(50%-200px))] lg:-bottom-2 lg:right-[420px]"
    >
      <AnimatePresence>
        {talking && (
          <motion.div
            key="espia"
            initial={{ y: 130 }}
            animate={{ y: 0 }}
            exit={{ y: 130, transition: { duration: 0.25 } }}
            transition={{ type: 'spring', stiffness: 380, damping: 20 }}
            className="relative"
          >
            <p key={talking.at} className={cn(bubbleClass, "step-in bottom-full mb-4")}>
              <span className="absolute right-8 -bottom-1 w-3 h-3 rotate-45 bg-ink" />
              {talking.text}
            </p>
            <PigBody mood={mood} event={talking} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
