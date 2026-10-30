import { AppState } from '../types';

const BACKUP_APP_ID = 'portal-de-gastos';

/** Onde a versão sem API guardava os dados. Só é lido (nunca apagado) para migrar para a conta. */
export const BROWSER_DATA_KEY = 'portal_gastos_data';

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Accepts a backup file or a raw AppState; throws with a user-facing message when invalid */
export function parseBackup(text: string): AppState {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('O arquivo não é um JSON válido.');
  }

  const data = isObject(parsed) && parsed.app === BACKUP_APP_ID ? parsed.data : parsed;

  if (!isObject(data) || !Array.isArray(data.cards) || !isObject(data.monthlyData)) {
    throw new Error('O arquivo não parece ser um backup do Portal de Gastos.');
  }

  const cardsOk = data.cards.every(c => isObject(c) && typeof c.id === 'string' && typeof c.name === 'string');
  const monthsOk = Object.values(data.monthlyData).every(m =>
    isObject(m) && typeof m.salary === 'number' && Array.isArray(m.transactions),
  );
  if (!cardsOk || !monthsOk) {
    throw new Error('O backup está incompleto ou corrompido.');
  }

  return data as unknown as AppState;
}

/** Dados da versão antiga salvos neste navegador, se houver algum mês */
export function readBrowserData(): AppState | null {
  try {
    const raw = localStorage.getItem(BROWSER_DATA_KEY);
    if (!raw) return null;
    const state = parseBackup(raw);
    return Object.keys(state.monthlyData).length > 0 ? state : null;
  } catch {
    return null;
  }
}

export function downloadFile(content: string, filename: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
