import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './load.mjs';

const { buildAdditions, correctValue, differentValue, draftOf, missingValue, toEntries, withoutItem } = await load('lib/reconcile.ts');
const { summarize } = await load('lib/reconcileOverview.ts');

const match = { transactionId: 't1', description: 'Leroy Merlin', value: 142, date: '2026-12-24', previousMonth: false };
const purchase = (line, changes = {}) => ({ line, date: '2026-12-24', description: `Loja ${'abc'[line - 1]}`, value: 152, status: 'pending', ...changes });
const analysis = purchases => ({ purchases, groups: [], onlyInApp: [], refunds: [], summary: { net: 0 } });
const simple = { id: 't1', category: 'credit', description: 'Leroy Merlin', value: 142, date: '2026-12-24', cardId: 'c1', recurring: false, place: '-23.5,-46.6' };
const group = {
  ...simple, description: 'Reforma', value: 192.1,
  items: [{ id: 'i1', description: 'Leroy Merlin', value: 142, date: '2026-12-24', tagId: 'casa' }, { id: 'i2', description: 'Tinta', value: 50.1, date: '2026-12-20' }],
};

test('valor diferente: falta só a diferença, e nada quando o app tem mais', () => {
  const [entry] = toEntries(analysis([purchase(1, { status: 'possible', match })]), {});
  assert.equal(differentValue(entry), match);
  assert.equal(missingValue(entry), 10);
  const [less] = toEntries(analysis([purchase(1, { status: 'possible', match: { ...match, value: 160 } })]), {});
  assert.equal(missingValue(less), 0);
  const [same] = toEntries(analysis([purchase(1, { status: 'possible', match: { ...match, value: 152 } })]), {});
  assert.equal(differentValue(same), undefined);
});

test('"é outra compra" cobra o valor inteiro e devolve o lançamento para "só no app"', () => {
  const invoice = { key: 'f1', analysis: analysis([purchase(1, { status: 'possible', match })]), resolutions: { 1: 'other' }, ignored: [] };
  const result = summarize(invoice);
  assert.equal(result.missing, 152);
  assert.deepEqual(result.onlyInApp, [{ ...match, possibleDuplicate: false }]);
  assert.equal(summarize({ ...invoice, resolutions: {} }).onlyInApp.length, 0);
});

test('atualizar valor muda só o valor, também dentro de um grupo', () => {
  assert.deepEqual(correctValue(simple, match, 152), { ...draftOf(simple), value: 152 });
  const draft = correctValue(group, { ...match, itemId: 'i1' }, 152);
  assert.equal(draft.value, 202.1);
  assert.deepEqual(draft.items.map(i => [i.value, i.tagId]), [[152, 'casa'], [50.1, undefined]]);
  assert.equal(correctValue(group, { ...match, itemId: 'sumiu' }, 152), null);
  assert.equal(correctValue(group, match, 152), null);
});

test('excluir um item mantém o resto do grupo; o último leva o lançamento', () => {
  assert.equal(withoutItem(group, 'i1').value, 50.1);
  assert.equal(withoutItem({ ...group, items: [group.items[0]] }, 'i1'), null);
});

test('incluir compras de dois cartões respeita o cartão de cada uma', () => {
  const from = (line, cardId) => ({ ...purchase(line), cardId, invoiceKey: `f-${cardId}` });
  const purchases = [from(1, 'c1'), from(2, 'c2')];
  const form = { key: 'x', name: 'Compras', category: 'credit', tagId: '', mode: 'group', purchases };

  const [joined] = buildAdditions([form], '2026-12');
  assert.equal(joined.draft.cardId, 'c1');
  assert.deepEqual(joined.draft.items.map(i => i.cardId), [undefined, 'c2']);
  assert.deepEqual(joined.lines, [{ invoiceKey: 'f-c1', line: 1 }, { invoiceKey: 'f-c2', line: 2 }]);

  const separate = buildAdditions(purchases.map(p => ({ ...form, purchases: [p] })), '2026-12');
  assert.deepEqual(separate.map(a => a.draft.cardId), ['c1', 'c2']);
});
