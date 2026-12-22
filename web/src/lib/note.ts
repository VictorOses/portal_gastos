/**
 * Anotação do mês: texto livre em que cada linha começando com "[ ]" é uma tarefa ("[x]" = feita).
 * Fica tudo no próprio texto salvo pela API; nada disso entra em cálculos.
 */
export const NOTE_MAX_LENGTH = 1000;

export interface NoteLine {
  /** Posição no texto, para marcar a linha certa */
  index: number;
  text: string;
  /** Ausente = linha comum */
  done?: boolean;
}

const TASK = /^\s*\[( |x|X)?\]\s*(.*)$/;

export function parseNote(note: string): NoteLine[] {
  return note.split('\n').map((line, index) => {
    const task = TASK.exec(line);
    return task ? { index, text: task[2].trim(), done: task[1]?.toLowerCase() === 'x' } : { index, text: line };
  });
}

/** Marca ou desmarca a tarefa daquela linha; o resto do texto não muda */
export function toggleTask(note: string, index: number): string {
  return note.split('\n').map((line, i) => {
    const task = i === index && TASK.exec(line);
    return task ? `[${task[1]?.toLowerCase() === 'x' ? ' ' : 'x'}] ${task[2]}` : line;
  }).join('\n');
}

/** Antes de salvar: tira tarefas que ficaram sem texto e espaços sobrando nas pontas */
export const cleanNote = (note: string) =>
  note.split('\n').filter(line => TASK.exec(line)?.[2].trim() !== '').join('\n').trim();

export interface Edit { text: string; cursor: number }

/** Transforma a linha do cursor em tarefa; se ela já for uma, começa outra logo abaixo */
export function addTask(text: string, cursor: number): Edit {
  const start = text.lastIndexOf('\n', cursor - 1) + 1;
  const next = text.indexOf('\n', cursor);
  const end = next < 0 ? text.length : next;
  const task = TASK.exec(text.slice(start, end));
  if (!task) return { text: `${text.slice(0, start)}[ ] ${text.slice(start)}`, cursor: end + 4 };
  if (!task[2].trim()) return { text, cursor: end };
  return { text: `${text.slice(0, end)}\n[ ] ${text.slice(end)}`, cursor: end + 5 };
}

/** Enter numa tarefa começa a próxima; numa tarefa vazia, encerra a lista. Null = Enter normal. */
export function continueTask(text: string, cursor: number): Edit | null {
  const start = text.lastIndexOf('\n', cursor - 1) + 1;
  const task = TASK.exec(text.slice(start, cursor));
  if (!task) return null;
  if (!task[2].trim()) return { text: text.slice(0, start) + text.slice(cursor), cursor: start };
  return { text: `${text.slice(0, cursor)}\n[ ] ${text.slice(cursor)}`, cursor: cursor + 5 };
}
