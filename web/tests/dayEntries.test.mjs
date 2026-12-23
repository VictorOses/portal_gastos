import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';

const { dayEntries, groupByDay } = await load('lib/dayEntries.ts');

const gasto = (id, category, value, date, extra = {}) => ({ id, category, description: id, value, date, ...extra });
const UBER = gasto('uber', 'extra', 60, '2026-12-21', {
  tagId: 'transporte', cardId: 'nubank',
  items: [
    { id: 'a', description: 'Ida', value: 20, date: '2026-12-02' },
    { id: 'b', description: 'Volta', value: 40, date: '2026-12-16', cardId: 'inter', tagId: 'lazer' },
  ],
});

test('grupo vira uma linha por item, no dia, cartão e tag de cada um', () => {
  const linhas = dayEntries([UBER], 60);
  assert.deepEqual(linhas.map(e => [e.itemId, e.group, e.date, e.cardId, e.tagId]), [
    ['a', 'uber', '2026-12-02', 'nubank', 'transporte'],
    ['b', 'uber', '2026-12-16', 'inter', 'lazer'],
  ]);
});

test('compartilhado conta só a parte do usuário, mas no cartão vale o valor cheio', () => {
  const mercado = gasto('mercado', 'shared', 100.01, '2026-12-06', { cardId: 'inter' });
  assert.equal(dayEntries([mercado], 60)[0].mine, 60.01);
  assert.equal(dayEntries([mercado], 60, 'inter')[0].mine, 100.01);
});

test('com cartão informado, ficam só as compras dele, item a item', () => {
  const linhas = dayEntries([UBER, gasto('pix', 'pix', 10, '2026-12-01')], 60, 'inter');
  assert.deepEqual(linhas.map(e => e.key), ['uber:b']);
});

test('dias do mais recente para o mais antigo; entradas não somam no gasto do dia', () => {
  const dias = groupByDay(dayEntries([
    gasto('padaria', 'pix', 0.1, '2026-12-05'),
    gasto('salgado', 'extra', 0.2, '2026-12-05'),
    gasto('venda', 'income', 500, '2026-12-05'),
    gasto('cinema', 'extra', 58, '2026-12-13'),
  ], 60));
  assert.deepEqual(dias.map(d => [d.date, d.spent]), [['2026-12-13', 58], ['2026-12-05', 0.3]]);
  assert.deepEqual(dias[1].entries.map(e => e.description), ['venda', 'salgado', 'padaria']);
});
