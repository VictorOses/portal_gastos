/**
 * "Posso comprar?": quanto uma compra tira do "Disponível para guardar", neste mês e nos próximos.
 * O disponível é a meta do usuário (o que ele quer guardar), não dinheiro livre para gastar.
 * Só leitura, nada é salvo.
 * As regras de saldo e de meses continuam na API; aqui só se compara o que ela já calculou.
 */

/** Faixas do "Disponível para guardar": alta a partir de HIGH, média a partir de MEDIUM, abaixo é baixa */
export const AVAILABLE_HIGH = 2000;
export const AVAILABLE_MEDIUM = 1000;
export const INSTALLMENT_CHOICES = [1, 2, 3, 6, 10, 12];
/** Meses anteriores usados na média de gastos do dia a dia */
export const HISTORY_MONTHS = 3;

export type Verdict = 'fits' | 'tight' | 'no';

/** "Disponível para guardar" de um mês, antes da compra simulada */
export interface MonthRoom {
  monthKey: string;
  /** Salário do mês (nos futuros sem salário, o do mês atual) */
  salary: number;
  /** Recorrentes e parcelas já assumidas */
  committed: number;
  /** Nos meses futuros é estimado: salário menos reserva, compromissos e gasto médio do dia a dia */
  available: number;
}

const cents = (value: number) => Math.round(value * 100) / 100;

/**
 * Média do que foi gasto fora de recorrentes e parcelas. Meses sem gasto ficam de fora.
 * Sem histórico, usa o que já foi gasto no mês atual.
 */
export function everydayAverage(history: { expenses: number; committed: number }[], current: { expenses: number; committed: number }) {
  const used = history.filter(m => m.expenses > 0);
  const everyday = (m: { expenses: number; committed: number }) => Math.max(0, m.expenses - m.committed);
  if (used.length === 0) return { value: cents(everyday(current)), months: 0 };
  return { value: cents(used.reduce((total, m) => total + everyday(m), 0) / used.length), months: used.length };
}

export function futureRoom(
  month: { monthKey: string; salary: number; committed: number },
  { salary, reserve, everyday }: { salary: number; reserve: number; everyday: number },
): MonthRoom {
  const own = month.salary > 0 ? month.salary : salary;
  return { monthKey: month.monthKey, salary: own, committed: month.committed, available: cents(own - reserve - month.committed - everyday) };
}

export interface Evaluation {
  verdict: Verdict;
  installment: number;
  /** Mês com o menor disponível depois da compra, e quanto fica (negativo = falta) */
  worst: MonthRoom;
  after: number;
}

/** Mesmas faixas do cartão de saldo: alta = pode, média = guarda menos, baixa = melhor não */
export const verdictOf = (available: number): Verdict =>
  available >= AVAILABLE_HIGH ? 'fits' : available >= AVAILABLE_MEDIUM ? 'tight' : 'no';

/** rooms[0] é o mês atual, onde entra a primeira parcela */
export function evaluate(price: number, times: number, rooms: MonthRoom[]): Evaluation {
  const installment = cents(price / times);
  let worst = rooms[0];
  for (const room of rooms.slice(0, times)) if (room.available < worst.available) worst = room;
  const after = cents(worst.available - installment);
  return { verdict: verdictOf(after), installment, worst, after };
}

/** Menor número de parcelas que chega àquela resposta */
export const bestTimes = (price: number, rooms: MonthRoom[], wanted: Verdict): number | undefined =>
  INSTALLMENT_CHOICES.find(times => evaluate(price, times, rooms).verdict === wanted);

/** Maior preço, naquele número de parcelas, que mantém a sobra alta em todos os meses (zero = nenhum) */
export const maxPrice = (times: number, rooms: MonthRoom[]): number =>
  cents(Math.max(0, Math.min(...rooms.slice(0, times).map(room => room.available)) - AVAILABLE_HIGH) * times);
