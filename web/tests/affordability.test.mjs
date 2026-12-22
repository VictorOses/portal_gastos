// Regras do "Posso comprar?": cabe no mês, parcelas até 30% da renda e continuar guardando bem.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';

const [{ INSTALLMENT_CHOICES, bestTimes, checkMonth, evaluate, maxPrice }, { estimateMonths }] =
  await Promise.all([load('lib/affordability.ts'), load('lib/estimates.ts')]);

/** Doze meses iguais: renda de 5.000, 1.000 para guardar e 500 em parcelas */
const meses = (extra = {}) => Array.from({ length: 12 }, (_, i) => ({
  monthKey: `2027-${String(i + 1).padStart(2, '0')}`, income: 5000, carryOver: 500, reserve: 500,
  committed: 2500, installments: 500, everyday: 1500, available: 1000, ...extra,
}));
const respostas = (price, rooms) => INSTALLMENT_CHOICES.slice(0, 4).map(n => evaluate(price, n, rooms).verdict);

test('parcelar ajuda quando à vista pesaria demais', () => {
  assert.deepEqual(respostas(600, meses()), ['tight', 'fits', 'fits', 'fits']);
  assert.deepEqual(respostas(1500, meses()), ['no', 'tight', 'tight', 'fits']);
  assert.equal(bestTimes(600, meses(), 'fits'), 2);
});

test('parcelas acima de 30% da renda: melhor não, menos à vista', () => {
  const rooms = meses({ installments: 1400 });
  const { verdict, reason, debtBefore, debtAfter } = evaluate(600, 2, rooms);
  assert.deepEqual([verdict, reason, debtBefore, debtAfter], ['no', 'debt', 0.28, 0.34]);
  assert.equal(evaluate(600, 1, rooms).verdict, 'tight');
  // Exatamente 30% ainda pode
  assert.equal(evaluate(200, 2, rooms).verdict, 'fits');
});

test('quem guarda bastante pode gastar mais, desde que ainda guarde 20% da renda', () => {
  const rooms = meses({ available: 2500 });
  assert.equal(evaluate(1500, 1, rooms).verdict, 'fits');
  assert.equal(evaluate(1501, 1, rooms).verdict, 'tight');
});

test('sem nada para guardar é melhor não, e quem decide é o pior mês com parcela', () => {
  assert.equal(evaluate(1000, 1, meses()).reason, 'short');
  const rooms = meses();
  rooms[2] = { ...rooms[2], available: 100 };
  assert.equal(evaluate(400, 2, rooms).verdict, 'fits');
  assert.equal(evaluate(600, 3, rooms).verdict, 'no');
  assert.equal(evaluate(600, 3, rooms).room.monthKey, '2027-03');
});

test('mês sem parcela não é julgado pelas parcelas que já existem', () => {
  assert.equal(checkMonth(meses({ installments: 2000 })[0], 0, true).verdict, 'fits');
  assert.equal(checkMonth(meses({ available: 0 })[0], 0, true).verdict, 'no');
});

test('o preço máximo ainda pode, e um pouco mais já não', () => {
  for (const rooms of [meses(), meses({ available: 2500 }), meses({ installments: 1400 }), meses({ available: 333.33 })]) {
    for (const times of INSTALLMENT_CHOICES) {
      const limit = maxPrice(times, rooms);
      assert.equal(evaluate(limit, times, rooms).verdict, 'fits', `${times}x até ${limit}`);
      assert.notEqual(evaluate(limit + 0.02 * times, times, rooms).verdict, 'fits', `${times}x acima de ${limit}`);
    }
  }
  assert.equal(maxPrice(3, meses({ available: -50 })), 0);
});

test('as estimativas separam as parcelas dos gastos fixos', () => {
  const lancamento = (id, extra) => ({ id, description: id, value: 300, date: '2026-12-10', ...extra });
  const mes = {
    monthKey: '2026-12', saved: true, salary: 5000, targetReserve: 500, sharedPercent: 60, carryOverBalance: 0, hiddenCategories: [], cardUsage: {},
    totals: { income: 5000, expenses: 780, balance: 4220 },
    transactions: [
      lancamento('Aluguel', { category: 'fixed', recurring: true }),
      lancamento('TV', { category: 'credit', currentInstallment: 1, totalInstallments: 3 }),
      lancamento('Sofá', { category: 'shared', currentInstallment: 1, totalInstallments: 3 }),
    ],
  };
  const { committed, installments } = estimateMonths([mes], new Date(2026, 11, 22)).months.get('2026-12');
  assert.deepEqual([committed, installments], [780, 480]);
});
