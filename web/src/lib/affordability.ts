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

export type Verdict = 'fits' | 'tight' | 'no';

/** "Disponível para guardar" de um mês, antes da compra simulada */
export interface MonthRoom {
  monthKey: string;
  /** Salário e outras entradas do mês (sem o que veio do anterior) */
  income: number;
  /** O que fica na conta do mês anterior */
  carryOver: number;
  reserve: number;
  /** Recorrentes e parcelas já assumidas */
  committed: number;
  /** Gasto do dia a dia descontado (no mês atual, só o dos dias que faltam) */
  everyday: number;
  /** Nos meses futuros é estimado (ver estimates.ts) */
  available: number;
}

const cents = (value: number) => Math.round(value * 100) / 100;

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
