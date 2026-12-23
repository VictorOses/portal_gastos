// Contas do Dashboard e do "Posso comprar?". Roda com "pnpm --dir web test" (executor do próprio Node + Vite para ler o TypeScript).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';

const [{ estimateMonths }, { closingOf }] = await Promise.all([load('lib/estimates.ts'), load('lib/dashboard.ts')]);

const HOJE = new Date(2026, 11, 21);
let id = 0;
const gasto = (description, value, day, extra = {}) => ({ id: String(++id), category: 'extra', description, value, day, ...extra });
const aluguel = (extra = {}) => gasto('Aluguel', 1500, 5, { category: 'fixed', ...extra });

/** Mês como a API devolve, com as somas feitas a partir dos lançamentos */
function mes(monthKey, transactions = [], { salary = 5000, reserve = 500, carry = 500, informed = false, hidden = [] } = {}) {
  const total = filter => transactions.filter(filter).reduce((acc, t) => acc + t.value, 0);
  const income = salary + carry + total(t => t.category === 'income');
  const expenses = total(t => t.category !== 'income' && !hidden.includes(t.category));
  return {
    monthKey, saved: true, salary, targetReserve: reserve, sharedPercent: 60, carryOverBalance: carry, carryOverBalanceInformed: informed,
    totals: { income, expenses, balance: income - expenses }, cardUsage: {}, hiddenCategories: hidden,
    transactions: transactions.map(({ day, ...t }) => ({ ...t, date: `${monthKey}-${String(day).padStart(2, '0')}` })),
  };
}
const tresMeses = (transactions, keys = ['2026-09', '2026-10', '2026-11']) => keys.map(k => mes(k, transactions()));
/** Mês ainda não salvo: a API devolve salário zero */
const semSalario = (key, transactions = []) => mes(key, transactions, { salary: 0, carry: 0 });
const de = (estimates, key) => estimates.months.get(key);

test('o mês previsto bate com o mesmo mês depois de vivido', () => {
  const mercado = () => [gasto('Mercado', 1000, 10)];
  const estimates = estimateMonths([...tresMeses(mercado), mes('2026-12', mercado()), semSalario('2027-01'), semSalario('2027-02')], HOJE);
  const vivido = mes('2027-01', mercado());
  assert.equal(de(estimates, '2027-01').available, vivido.totals.balance - vivido.targetReserve);
  assert.equal(de(estimates, '2027-02').available, 4000);
});

test('mês atual apertado leva menos do que a reserva para o seguinte', () => {
  const estimates = estimateMonths([mes('2026-12', [gasto('Viagem', 4900, 3)]), semSalario('2027-01')], HOJE);
  assert.equal(de(estimates, '2027-01').carryOver, 100);
  assert.equal(de(estimates, '2027-01').available, 4600);
});

test('saldo anterior digitado e entradas já lançadas no mês futuro valem', () => {
  const janeiro = mes('2027-01', [gasto('13º', 1000, 5, { category: 'income' })], { carry: 200, informed: true });
  const estimates = estimateMonths([mes('2026-12'), janeiro], HOJE);
  assert.equal(de(estimates, '2027-01').available, 5700);
});

test('gasto fixo marcado para repetir só agora não conta duas vezes', () => {
  const repete = { recurring: true };
  const estimates = estimateMonths([...tresMeses(() => [aluguel()]), mes('2026-12', [aluguel(repete)]), semSalario('2027-01', [aluguel(repete)])], HOJE);
  assert.equal(estimates.everyday, 0);
  assert.equal(de(estimates, '2027-01').available, 3500);
});

test('mesmo nome em outra categoria continua sendo dia a dia', () => {
  const recorrente = gasto('Mercado', 900, 6, { category: 'fixed', recurring: true });
  const estimates = estimateMonths([...tresMeses(() => [gasto('Mercado', 300, 10)]), mes('2026-12', [recorrente])], HOJE);
  assert.equal(estimates.everyday, 300);
});

test('uma compra grande não distorce o dia a dia', () => {
  const meses = tresMeses(() => [gasto('Mercado', 600, 10)]);
  meses[1] = mes('2026-10', [gasto('Mercado', 600, 10), gasto('Geladeira', 3600, 25)]);
  const estimates = estimateMonths([...meses, mes('2026-12', [gasto('Mercado', 600, 10)])], HOJE);
  assert.equal(estimates.everyday, 600);
  assert.equal(de(estimates, '2026-12').everyday, 0);
});

test('com dois meses de histórico usa o meio entre eles', () => {
  const estimates = estimateMonths([mes('2026-10', [gasto('Mercado', 400, 10)]), mes('2026-11', [gasto('Mercado', 600, 10)]), mes('2026-12')], HOJE);
  assert.equal(estimates.everyday, 500);
  assert.equal(estimates.basedOn, 2);
});

test('gasto já lançado para os próximos dias não é descontado de novo', () => {
  const dentista = value => [gasto('Dentista', value, 28)];
  const comLancado = value => estimateMonths([...tresMeses(() => dentista(300)), mes('2026-12', value ? dentista(value) : [])], HOJE);
  assert.equal(de(comLancado(0), '2026-12').everyday, 300);
  assert.equal(de(comLancado(100), '2026-12').everyday, 200);
  assert.equal(de(comLancado(300), '2026-12').everyday, 0);
  assert.equal(de(comLancado(800), '2026-12').everyday, 0);
  // O disponível estimado é o mesmo, lançado ou não
  assert.equal(de(comLancado(0), '2026-12').available, de(comLancado(300), '2026-12').available);
});

test('gasto avulso já lançado em mês futuro só pesa no que passar do dia a dia', () => {
  const base = tresMeses(() => [gasto('Mercado', 600, 10)]);
  const com = value => estimateMonths([...base, mes('2026-12'), mes('2027-01', [gasto('IPVA', value, 10)])], HOJE);
  assert.equal(de(com(200), '2027-01').everyday, 600);
  assert.equal(de(com(2000), '2027-01').everyday, 2000);
});

test('no último dia do mês não falta mais nada, mesmo que outros meses tenham dia 31', () => {
  const base = tresMeses(() => [gasto('Mercado', 500, 31)], ['2026-07', '2026-08', '2026-10']);
  const em = dia => de(estimateMonths([...base, mes('2026-11')], new Date(2026, 10, dia)), '2026-11').everyday;
  assert.equal(em(30), 0);
  assert.equal(em(29), 500);
});

test('compartilhado entra só com a sua parte e seção escondida não conta', () => {
  const compartilhado = estimateMonths([mes('2026-11', [gasto('Jantar', 100, 10, { category: 'shared' })]), mes('2026-12')], HOJE);
  assert.equal(compartilhado.everyday, 60);
  const escondido = estimateMonths([mes('2026-11', [gasto('Lanche', 100, 10), gasto('Pix', 50, 2, { category: 'pix' })], { hidden: ['pix'] }), mes('2026-12')], HOJE);
  assert.equal(escondido.everyday, 100);
});

test('sem histórico: zero no Dashboard, gasto do mês atual no "Posso comprar?"', () => {
  const meses = [mes('2026-12', [gasto('Mercado', 700, 10)]), semSalario('2027-01')];
  assert.equal(estimateMonths(meses, HOJE).everyday, 0);
  const comprar = estimateMonths(meses, HOJE, { currentWhenNoHistory: true });
  assert.equal(comprar.everyday, 700);
  assert.equal(comprar.basedOn, 0);
  assert.equal(de(comprar, '2027-01').available, 4300);
});

test('fechamento: mês que passou mostra o real; o atual, a estimativa', () => {
  const meses = [...tresMeses(() => [gasto('Mercado', 600, 25)]), mes('2026-12')];
  const estimates = estimateMonths(meses, HOJE);
  assert.equal(closingOf(meses[2], estimates, HOJE).estimate, 4400);
  const atual = closingOf(meses[3], estimates, HOJE);
  assert.deepEqual([atual.now, atual.remaining, atual.estimate, atual.basedOn], [5000, 600, 4400, 3]);
});

/** O que outra pessoa divide: a parte do usuário já vem somada nos gastos do mês, como na API */
const recebendo = (month, transactions, percent = 40) => {
  const list = transactions.map(({ day, ...t }) => ({ ...t, category: 'shared', date: `${month.monthKey}-${String(day).padStart(2, '0')}` }));
  const total = list.reduce((acc, t) => acc + t.value, 0);
  const mine = Math.round(total * percent) / 100;
  const { income, expenses } = month.totals;
  return { ...month, received: { name: 'Rafael', percent, total, mine, transactions: list }, totals: { income, expenses: expenses + mine, balance: income - expenses - mine } };
};

test('o que outra pessoa divide e se repete entra nos próximos meses, só a parte do usuário', () => {
  const condominio = () => gasto('Condomínio', 1000, 10, { recurring: true });
  const viagem = n => gasto('Viagem', 500, 12, { currentInstallment: n, totalInstallments: 2 });
  const janeiro = recebendo(semSalario('2027-01'), [condominio(), viagem(2)]);
  const estimates = estimateMonths([recebendo(mes('2026-12'), [condominio(), viagem(1)]), janeiro, recebendo(semSalario('2027-02'), [condominio()])], HOJE);
  assert.equal(de(estimates, '2026-12').available, 4400);
  assert.deepEqual([de(estimates, '2027-01').committed, de(estimates, '2027-01').installments], [600, 200]);
  assert.equal(de(estimates, '2027-01').available, 4400);
  assert.equal(de(estimates, '2027-02').available, 4600);
});

test('o avulso que outra pessoa divide conta no dia a dia; o que se repete, não', () => {
  const meses = ['2026-09', '2026-10', '2026-11'].map(k => recebendo(mes(k), [gasto('Mercado', 500, 10), gasto('Condomínio', 1000, 5)]));
  const estimates = estimateMonths([...meses, recebendo(mes('2026-12'), [gasto('Condomínio', 1000, 5, { recurring: true })])], HOJE);
  assert.equal(estimates.everyday, 200);
});

test('esconder os próprios compartilhados não tira das contas o que outra pessoa divide', () => {
  const dezembro = recebendo(mes('2026-12', [gasto('Meu', 100, 5, { category: 'shared', recurring: true })], { hidden: ['shared'] }), [gasto('Luz', 200, 8, { recurring: true })]);
  assert.equal(de(estimateMonths([dezembro], HOJE), '2026-12').committed, 80);
});
