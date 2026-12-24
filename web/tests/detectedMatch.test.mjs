import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';

const { draftWithItem, draftWithoutItem, groupsFor, isReady, itemFor, matchAll, needsCard, planInclude } = await load('lib/detectedMatch.ts');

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

const corrida = (description, value, date = '2026-12-04') => ({ id: `i-${description}`, description, value, date });
const GRUPO = gasto('g', 'Uber', 71, { cardId: 'c', tagId: 't', items: [corrida('Trabalho', 18.7), corrida('Aeroporto', 52.3)] });

test('vínculo que aponta um grupo: a compra soma nele', () => {
  const { a } = matchAll([compra('a', 'UBER *TRIP', 23.9)], LINKS, { '2026-12': [GRUPO] });
  assert.deepEqual([a.kind, a.transaction.id, a.similar], ['group', 'g', undefined]);
  // Várias compras no mesmo grupo
  assert.deepEqual(tipos([compra('a', 'UBER *TRIP', 23.9), compra('b', 'UBER *TRIP', 31.5)], LINKS, [GRUPO]), { a: 'group', b: 'group' });
  // Lançamento simples do mesmo valor já é a compra; de outro valor, o grupo vence
  assert.deepEqual(tipos([compra('a', 'UBER *TRIP', 20)], LINKS, [GRUPO, gasto('u', 'Uber', 20)]), { a: 'same' });
  assert.deepEqual(tipos([compra('a', 'UBER *TRIP', 20)], LINKS, [GRUPO, gasto('u', 'Uber', 99)]), { a: 'group' });
  // Dois grupos com o mesmo nome: não dá para saber qual
  assert.deepEqual(tipos([compra('a', 'UBER *TRIP', 20)], LINKS, [GRUPO, { ...GRUPO, id: 'g2' }]), { a: 'none' });
  // Sem vínculo ou sem o grupo no mês, segue como compra nova
  assert.deepEqual(tipos([compra('a', 'UBER *TRIP', 20)], [], [GRUPO]), { a: 'none' });
  assert.deepEqual(tipos([compra('a', 'UBER *TRIP', 20)], LINKS, []), { a: 'none' });
});

test('grupo de entradas ou de categoria escondida não recebe compra', () => {
  const entradas = { ...GRUPO, id: 'e', category: 'income' };
  assert.deepEqual(groupsFor([GRUPO, entradas, gasto('x', 'Mercado', 10)], []).map(t => t.id), ['g']);
  assert.deepEqual(groupsFor([GRUPO], ['credit']), []);
  assert.equal(matchAll([compra('a', 'UBER *TRIP', 20)], LINKS, { '2026-12': [GRUPO] }, { '2026-12': ['credit'] }).a.kind, 'none');
});

test('compra que pode já estar no grupo avisa; a que entrou por outro aviso não conta', () => {
  const comItem = { ...GRUPO, items: [...GRUPO.items, corrida('Casa', 20, '2026-12-10')] };
  const similar = compras => matchAll(compras, LINKS, { '2026-12': [comItem] }).a.similar;
  assert.equal(similar([compra('a', 'UBER *TRIP', 20)]), 'Uber');
  assert.equal(similar([compra('b', 'UBER *TRIP', 20, { status: 'included' }), compra('a', 'UBER *TRIP', 20)]), undefined);
});

test('no lote só entra o grupo sem dúvida: não se repete, não parece repetida e tem cartão', () => {
  const grupo = (extra = {}, outros = {}) => ({ kind: 'group', linkName: 'Uber', transaction: { ...GRUPO, ...extra }, ...outros });
  assert.equal(isReady(grupo(), null), true);
  assert.equal(isReady(grupo({ recurring: true }), null), false);
  assert.equal(isReady(grupo({}, { similar: 'Uber' }), null), false);
  assert.equal(isReady(grupo(), null, true), false);
  const cards = [{ id: 'c', name: 'Nubank' }];
  assert.deepEqual([needsCard('credit', cards), needsCard('credit', cards, 'c'), needsCard('pix', cards), needsCard('credit', [])], [true, false, false, false]);
});

test('item do grupo: só leva o cartão quando é outro, e nunca no PIX', () => {
  const item = itemFor(compra('a', 'UBER *TRIP', 23.9), GRUPO, 'c');
  assert.deepEqual(item, { description: 'Uber *trip', value: 23.9, date: '2026-12-10', cardId: undefined });
  assert.equal(itemFor(compra('a', 'UBER', 1), GRUPO, 'c6').cardId, 'c6');
  assert.equal(itemFor(compra('a', 'UBER', 1), { ...GRUPO, category: 'pix', cardId: undefined }, 'c6').cardId, undefined);
});

test('somar mantém o resto do grupo, e desfazer devolve como estava', () => {
  const grupo = { ...GRUPO, recurring: true, items: [{ ...GRUPO.items[0], tagId: 'v', cardId: 'c6' }, GRUPO.items[1]] };
  const item = itemFor(compra('a', 'UBER *TRIP', 23.9), grupo, 'c');
  const somado = draftWithItem(grupo, item);
  assert.equal(somado.value, 94.9);
  assert.equal(somado.items.length, 3);
  assert.deepEqual([somado.description, somado.date, somado.cardId, somado.tagId, somado.recurring], ['Uber', grupo.date, 'c', 't', true]);
  assert.deepEqual([somado.items[0].tagId, somado.items[0].cardId, somado.items[0].id], ['v', 'c6', undefined]);
  // Ausente = a API mantém o local do grupo
  assert.equal('place' in somado, false);

  const salvo = { ...grupo, ...somado, items: somado.items.map((i, n) => ({ ...i, id: `novo-${n}` })) };
  const volta = draftWithoutItem(salvo, item);
  assert.equal(volta.value, 71);
  assert.deepEqual(volta.items.map(i => i.description), ['Trabalho', 'Aeroporto']);
});

test('desfazer tira só um item igual e não esvazia o grupo', () => {
  const item = { description: 'Uber', value: 20, date: '2026-12-10' };
  const iguais = { ...GRUPO, items: [{ ...item, id: '1' }, { ...item, id: '2', tagId: 't' }, corrida('Casa', 5)] };
  assert.deepEqual(draftWithoutItem(iguais, item).items.map(i => i.description), ['Uber', 'Casa']);
  assert.equal(draftWithoutItem(GRUPO, item), null);
  assert.equal(draftWithoutItem({ ...GRUPO, items: [{ ...item, id: '1' }] }, item), null);
});
