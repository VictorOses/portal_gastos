import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';

const { isReady, matchAll, planInclude } = await load('lib/detectedMatch.ts');

const compra = (id, store, value, extra = {}) => ({ id, store, value, date: '2026-12-10', time: '10:00', cardLast4: '', status: 'pending', ...extra });
const gasto = (id, description, value, extra = {}) => ({ id, category: 'credit', description, value, date: '2026-12-10', ...extra });
const vinculo = (description, appName, extra = {}) => ({ description, appName, ignore: false, ...extra });
const tipos = (compras, vinculos, gastos) => {
  const r = matchAll(compras, vinculos, { '2026-12': gastos });
  return Object.fromEntries(Object.entries(r).map(([id, m]) => [id, m.kind]));
};

const LINKS = [vinculo('UBER *TRIP', 'Uber')];

test('mesmo valor confere, outro valor atualiza, loja sem vínculo é nova', () => {
  const gastos = [gasto('u', 'Uber', 20)];
  assert.deepEqual(tipos([compra('a', 'UBER *TRIP', 20)], LINKS, gastos), { a: 'same' });
  assert.deepEqual(tipos([compra('a', 'UBER *TRIP', 30)], LINKS, gastos), { a: 'different' });
  assert.deepEqual(tipos([compra('a', 'PADARIA', 30)], LINKS, gastos), { a: 'none' });
});

test('cada lançamento vale para uma compra só', () => {
  const gastos = [gasto('u', 'Uber', 20)];
  // Duas corridas do mesmo valor: a segunda é nova
  assert.deepEqual(tipos([compra('a', 'UBER *TRIP', 20), compra('b', 'UBER *TRIP', 20)], LINKS, gastos), { a: 'same', b: 'none' });
  // A primeira já foi incluída: a de outro valor não troca o valor dela
  const incluida = compra('a', 'UBER *TRIP', 20, { status: 'included' });
  assert.deepEqual(tipos([incluida, compra('b', 'UBER *TRIP', 35)], LINKS, gastos), { b: 'none' });
  assert.deepEqual(tipos([compra('b', 'UBER *TRIP', 35), compra('a', 'UBER *TRIP', 20)], LINKS, gastos), { a: 'same', b: 'none' });
  // Ignorada não ocupa o lançamento
  assert.deepEqual(tipos([{ ...incluida, status: 'discarded' }, compra('b', 'UBER *TRIP', 20)], LINKS, gastos), { b: 'same' });
});

test('mesmo dia e valor com outro nome: avisa e fica fora do lote', () => {
  const plano = { category: 'credit', needsCard: false, draft: {} };
  const similar = (compras, gastos) => matchAll(compras, [], { '2026-12': gastos }).a;
  const achado = similar([compra('a', 'REST SABOR', 45)], [gasto('x', 'Almoço', 45)]);
  assert.equal(achado.similar, 'Almoço');
  assert.equal(isReady(achado, plano), false);
  assert.equal(similar([compra('a', 'REST SABOR', 45)], [gasto('x', 'Almoço', 45, { date: '2026-12-09' })]).similar, undefined);
  assert.equal(similar([compra('a', 'REST SABOR', 45)], [gasto('x', 'Venda', 45, { category: 'income' })]).similar, undefined);
  const grupo = gasto('x', 'Comidas', 90, { items: [{ description: 'Almoço', value: 45, date: '2026-12-10' }] });
  assert.equal(similar([compra('a', 'REST SABOR', 45)], [grupo]).similar, 'Comidas');
  // O lançamento é de outra compra já incluída
  assert.equal(similar([compra('b', 'PADARIA', 45, { status: 'included' }), compra('a', 'REST SABOR', 45)], [gasto('x', 'Padaria', 45)]).similar, undefined);
});

const TAGS = [{ id: 't', name: 'Transporte', active: true }, { id: 'v', name: 'Velha', active: false }];
const contexto = { links: [], tagHistory: [], tags: TAGS, cards: [{ id: 'c', name: 'Nubank' }], cardId: 'c', categories: ['credit', 'shared', 'pix'] };

test('plano sem vínculo: crédito, nome legível e tag de costume', () => {
  const plano = planInclude(compra('a', 'POSTO AVENIDA', 150), contexto);
  assert.equal(plano.category, 'credit');
  assert.equal(plano.needsCard, false);
  assert.deepEqual(plano.draft, { description: 'Posto Avenida', value: 150, date: '2026-12-10', cardId: 'c', tagId: 't' });
});

test('plano com vínculo: nome e categoria dele; tag excluída não é usada', () => {
  const links = [vinculo('LOJA X', 'Casa', { category: 'shared', tagId: 'v' })];
  const plano = planInclude(compra('a', 'LOJA X', 10), { ...contexto, links });
  assert.equal(plano.category, 'shared');
  assert.equal(plano.draft.description, 'Casa');
  assert.equal(plano.draft.tagId, undefined);
  // PIX não leva cartão nem pergunta por ele
  const pix = planInclude(compra('a', 'LOJA X', 10), { ...contexto, cardId: undefined, links: [vinculo('LOJA X', 'Casa', { category: 'pix' })] });
  assert.deepEqual([pix.needsCard, pix.draft.cardId], [false, undefined]);
});

test('sem cartão pergunta; sem cartão cadastrado ou com a categoria escondida, só o formulário', () => {
  const plano = planInclude(compra('a', 'PADARIA', 10), { ...contexto, cardId: undefined });
  assert.equal(plano.needsCard, true);
  assert.equal(isReady({ kind: 'none' }, plano), false);
  assert.equal(planInclude(compra('a', 'PADARIA', 10), { ...contexto, cards: [], cardId: undefined }), null);
  assert.equal(planInclude(compra('a', 'PADARIA', 10), { ...contexto, categories: ['fixed'] }), null);
  assert.equal(isReady({ kind: 'none' }, null), false);
  assert.equal(isReady({ kind: 'same' }, null), true);
  assert.equal(isReady({ kind: 'different' }, plano), false);
});
