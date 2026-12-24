import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';

const { cardsOf, dateWithDay, valueOnCard } = await load('lib/finance.ts');
const { completeGroup } = await load('lib/reconcile.ts');

const grupo = (cardId, ...cartoes) => ({
  id: 'g', category: 'fixed', description: 'Contas', date: '2026-12-05', cardId, value: 30 * cartoes.length,
  items: cartoes.map((c, i) => ({ id: `i${i}`, description: `Item ${i}`, value: 30, date: '2026-12-05', cardId: c })),
});

test('dia do gasto fixo vira uma data dentro do mês', () => {
  assert.equal(dateWithDay('2026-12', 5), '2026-12-05');
  assert.equal(dateWithDay('2026-12', 31), '2026-12-31');
  assert.equal(dateWithDay('2027-02', 31), '2027-02-28');
  for (const dia of [0, 32, NaN]) assert.equal(dateWithDay('2026-12', dia), '');
});

test('item sem cartão próprio usa o do grupo', () => {
  assert.deepEqual(cardsOf(grupo('nu', undefined, 'inter', undefined)), ['nu', 'inter']);
  assert.deepEqual(cardsOf(grupo(undefined, undefined, 'inter')), [undefined, 'inter']);
  assert.deepEqual(cardsOf({ cardId: 'nu' }), ['nu']);
  assert.equal(valueOnCard(grupo('nu', undefined, 'inter', undefined), 'nu'), 60);
  assert.equal(valueOnCard(grupo('nu', undefined, 'inter'), 'inter'), 30);
  assert.equal(valueOnCard(grupo('nu', 'inter'), 'nu'), 0);
  assert.equal(valueOnCard({ cardId: 'nu', value: 12.5 }, 'nu'), 12.5);
});

test('completar grupo pela fatura mantém o cartão dos itens e usa o da fatura no que entra', () => {
  const compra = { line: 1, description: 'Loja', value: 20, date: '2026-12-08', status: 'partial' };
  const entry = { key: 'k', status: 'partial', purchases: [compra], group: { id: 'g', difference: 20, lines: [1] } };
  const cartoes = (transaction, fatura) => completeGroup(transaction, { entry, invoiceKey: 'f', cardId: fatura }, '2026-12').draft.items.map(i => i.cardId);
  assert.deepEqual(cartoes(grupo('nu', undefined, 'inter'), 'inter'), [undefined, 'inter', 'inter']);
  assert.deepEqual(cartoes(grupo('nu', undefined, 'inter'), 'nu'), [undefined, 'inter', undefined]);
});
