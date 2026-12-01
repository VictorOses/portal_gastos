import { useEffect, useRef } from 'react';

const ACTIVITY_KEY = 'portal_gastos_ultima_atividade';

/** Tempo sem uso depois do qual a sessão é encerrada. */
export const INACTIVITY_LIMIT_MS = 20 * 60 * 1000;

const CHECK_INTERVAL_MS = 30_000; // a cada quanto tempo confere (o logout acontece entre 20:00 e 20:30)
const WRITE_THROTTLE_MS = 15_000; // no máximo uma gravação a cada 15 s, para não pesar em scroll/toque
const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'touchstart', 'scroll'] as const;

function readLastActivity(): number | null {
  try {
    const raw = localStorage.getItem(ACTIVITY_KEY);
    const value = raw === null ? NaN : Number(raw);
    return Number.isFinite(value) ? value : null;
  } catch {
    return null; // storage indisponível
  }
}

function writeLastActivity(time: number) {
  try {
    localStorage.setItem(ACTIVITY_KEY, String(time));
  } catch { /* storage indisponível */ }
}

/** Marca "agora" como última atividade. Chamar ao entrar na conta, antes de a sessão ser ativada. */
export function registerActivity() {
  writeLastActivity(Date.now());
}

/**
 * Encerra a sessão após INACTIVITY_LIMIT_MS sem toque, clique, tecla ou rolagem.
 *
 * A última atividade fica no localStorage (e não só na memória) por dois motivos:
 * - abas diferentes compartilham a mesma contagem;
 * - com a aba fechada ou o celular bloqueado os temporizadores do navegador param, então a conferência
 *   também roda ao reabrir/voltar à aba, comparando "agora" com a última atividade gravada.
 *
 * É uma regra do navegador: o cookie de sessão continua valendo no servidor até o vencimento do token (24 h).
 */
export function useInactivityLogout(enabled: boolean, onInactive: () => void) {
  const onInactiveRef = useRef(onInactive);
  onInactiveRef.current = onInactive;

  useEffect(() => {
    if (!enabled) return;

    let expired = false;
    let lastWrite = 0;

    const expire = () => {
      if (expired) return;
      expired = true;
      onInactiveRef.current();
    };

    const isExpired = (now: number) => {
      const last = readLastActivity();
      return last !== null && now - last > INACTIVITY_LIMIT_MS;
    };

    const check = () => {
      if (isExpired(Date.now())) expire();
    };

    const onActivity = () => {
      const now = Date.now();
      if (now - lastWrite < WRITE_THROTTLE_MS) return;
      // Aba que ficou suspensa: o primeiro toque ao voltar não pode "reviver" uma sessão já vencida
      if (isExpired(now)) {
        expire();
        return;
      }
      lastWrite = now;
      writeLastActivity(now);
    };

    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };

    // Sessão que já existia sem registro (ex.: criada antes desta regra): começa a contar a partir de agora
    if (readLastActivity() === null) {
      writeLastActivity(Date.now());
    } else {
      check();
    }

    ACTIVITY_EVENTS.forEach(name => window.addEventListener(name, onActivity, { passive: true, capture: true }));
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', check);
    window.addEventListener('pageshow', check);
    const timer = window.setInterval(check, CHECK_INTERVAL_MS);

    return () => {
      ACTIVITY_EVENTS.forEach(name => window.removeEventListener(name, onActivity, { capture: true }));
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', check);
      window.removeEventListener('pageshow', check);
      window.clearInterval(timer);
    };
  }, [enabled]);
}
