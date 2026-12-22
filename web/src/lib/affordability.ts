/**
 * "Posso comprar?": quanto uma compra tira do "Disponível para guardar", neste mês e nos próximos.
 * O disponível é o que o usuário vai guardar, não dinheiro livre; o que fica parado na conta (reserva) não entra.
 * Só leitura, nada é salvo.
 * As regras de saldo e de meses continuam na API; aqui só se compara o que ela já calculou.
 */

/** Faixas do "Disponível para guardar" no cartão de saldo e no Dashboard: alta a partir de HIGH, média a partir de MEDIUM, abaixo é baixa */
export const AVAILABLE_HIGH = 2000;
export const AVAILABLE_MEDIUM = 1000;
/** Parcelas somadas, no máximo esta parte da renda (referência da Serasa e da B3) */
export const DEBT_LIMIT = 0.3;
/** Guardar esta parte da renda já é guardar bem (regra 50/30/20) */
export const SAVINGS_GOAL = 0.2;
/** Quem guarda menos que isso: a compra ainda "pode" se mantiver esta parte do que seria guardado (escolha do app) */
export const SAVINGS_KEPT = 0.7;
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
  /** Só as parcelas já assumidas (parte de committed) */
  installments: number;
  /** Gasto do dia a dia descontado (no mês atual, só o que ainda falta sair) */
  everyday: number;
  /** Estimado (ver estimates.ts) */
  available: number;
}

const cents = (value: number) => Math.round(value * 100) / 100;

/** Por que a resposta foi essa, do mais grave ao mais leve */
export type Reason = 'short' | 'debt' | 'saves-less' | 'ok';
const SEVERITY: Reason[] = ['ok', 'saves-less', 'debt', 'short'];

export interface MonthCheck {
  room: MonthRoom;
  verdict: Verdict;
  reason: Reason;
  /** O que fica para guardar depois da compra (negativo = falta) */
  after: number;
  /** Parte da renda ocupada por parcelas, antes e depois da compra (0 a 1) */
  debtBefore: number;
  debtAfter: number;
}

export interface Evaluation extends MonthCheck {
  installment: number;
}

/** O mínimo que precisa sobrar para a compra não atrapalhar o que se guarda: o mais fácil entre as duas metas */
const savingsFloor = (room: MonthRoom) => cents(Math.min(room.income * SAVINGS_GOAL, room.available * SAVINGS_KEPT));

/** @param part quanto a compra tira deste mês (zero = mês sem parcela) */
export function checkMonth(room: MonthRoom, part: number, isInstallment: boolean): MonthCheck {
  const after = cents(room.available - part);
  // À vista não é dívida: não soma nas parcelas
  const debt = cents(room.installments + (isInstallment ? part : 0));
  const share = (value: number) => (room.income > 0 ? value / room.income : value > 0 ? 1 : 0);
  const reason: Reason =
    after <= 0 ? 'short'
      : isInstallment && part > 0 && debt > cents(room.income * DEBT_LIMIT) ? 'debt'
        : after < savingsFloor(room) ? 'saves-less'
          : 'ok';
  return {
    room, reason, after, debtBefore: share(room.installments), debtAfter: share(debt),
    verdict: reason === 'ok' ? 'fits' : reason === 'saves-less' ? 'tight' : 'no',
  };
}

const isWorse = (a: MonthCheck, b: MonthCheck) => {
  if (a.reason !== b.reason) return SEVERITY.indexOf(a.reason) > SEVERITY.indexOf(b.reason);
  return a.reason === 'debt' ? a.debtAfter > b.debtAfter : a.after < b.after;
};

/** Vale o pior mês com parcela. rooms[0] é o mês atual, onde entra a primeira */
export function evaluate(price: number, times: number, rooms: MonthRoom[]): Evaluation {
  const installment = cents(price / times);
  const worst = rooms.slice(0, times)
    .map(room => checkMonth(room, installment, times > 1))
    .reduce((a, b) => (isWorse(b, a) ? b : a));
  return { ...worst, installment };
}

/** Menor número de parcelas que chega àquela resposta */
export const bestTimes = (price: number, rooms: MonthRoom[], wanted: Verdict): number | undefined =>
  INSTALLMENT_CHOICES.find(times => evaluate(price, times, rooms).verdict === wanted);

/** Maior preço que ainda dá "pode" naquele número de parcelas (zero = nenhum) */
export const maxPrice = (times: number, rooms: MonthRoom[]): number => {
  const perMonth = rooms.slice(0, times).map(room => {
    if (room.available <= 0) return 0;
    const bySavings = room.available - savingsFloor(room);
    return times > 1 ? Math.min(bySavings, room.income * DEBT_LIMIT - room.installments) : bySavings;
  });
  // Arredonda a parcela para baixo: um centavo a mais já mudaria a resposta
  return cents((Math.floor(Math.max(0, Math.min(...perMonth)) * 100 + 1e-6) / 100) * times);
};
