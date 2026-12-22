import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';

const { createMatcher, filterResult, highlightRanges, periodRange, sortHits } = await load('lib/search.ts');

const TAGS = new Map([['s', 'Saúde'], ['m', 'Mercado'], ['t', 'Transporte']]);
const gasto = (description, value, extra = {}) => ({ id: description, category: 'extra', description, value, date: '2026-12-05', ...extra });
const buscaComCartoes = (term, t, percent = 60) => createMatcher(term, TAGS)(t, percent);
const busca = (...args) => {
  const achado = buscaComCartoes(...args);
  return achado && { value: achado.value, items: achado.items };
};

test('palavras em qualquer ordem, sem acento e sem ligar para "de"', () => {
  const uber = gasto('Uber para o Aeroporto', 80, { tagId: 't' });
  for (const termo of ['aeroporto uber', 'UBER', 'transporte uber', 'aeroporto de uber']) assert.equal(busca(termo, uber)?.value, 80, termo);
  assert.equal(busca('uber centro', uber), null);
  assert.equal(busca('conta de luz', gasto('Conta luz', 90))?.value, 90);
});

test('busca por valor: exato com centavos, faixa sem centavos', () => {
  const mercado = gasto('Mercado', 1234.56);
  for (const termo of ['1234,56', '1.234,56', 'R$ 1.234,56', '1234.56', '1234', '1.234']) assert.equal(busca(termo, mercado)?.value, 1234.56, termo);
  for (const termo of ['1234,50', '123', '234,56']) assert.equal(busca(termo, mercado), null, termo);
  assert.equal(busca('89,9', gasto('Loja', 89.9))?.value, 89.9);
  // Compartilhado: vale o valor cheio ou a sua parte
  const jantar = gasto('Jantar', 100, { category: 'shared' });
  assert.ok(busca('100', jantar) && busca('60,00', jantar));
  assert.equal(busca('40', jantar), null);
});

test('num grupo, a tag conta só os itens dela', () => {
  const compras = gasto('Compras', 100, { tagId: 'm', items: [{ description: 'Arroz', value: 70 }, { description: 'Remédio', value: 30, tagId: 's' }] });
  assert.deepEqual(busca('mercado', compras), { value: 70, items: ['Arroz'] });
  assert.deepEqual(busca('saude', compras), { value: 30, items: ['Remédio'] });
  assert.deepEqual(busca('compras remedio', compras), { value: 30, items: ['Remédio'] });
  assert.deepEqual(busca('compras', compras), { value: 100, items: [] });
  assert.deepEqual(busca('70', compras), { value: 70, items: ['Arroz'] });
  assert.deepEqual(busca('mercado', { ...compras, items: [{ description: 'Arroz', value: 100 }] }), { value: 100, items: [] });
});

test('destaque junta as palavras e respeita os acentos', () => {
  assert.deepEqual(highlightRanges('Consulta médico', 'medico consulta'), [[0, 8], [9, 15]]);
  assert.deepEqual(highlightRanges('Mercado', 'merca cado'), [[0, 7]]);
  assert.deepEqual(highlightRanges('Padaria', 'uber'), []);
});

test('períodos', () => {
  const janeiro = new Date(2027, 0, 31);
  assert.deepEqual(periodRange('12', janeiro), { from: '2026-02', to: '2027-01' });
  assert.deepEqual(periodRange('24', janeiro), { from: '2025-02', to: '2027-01' });
  assert.deepEqual(periodRange('lastYear', janeiro), { from: '2026-01', to: '2026-12' });
  assert.deepEqual(periodRange('year', janeiro), { from: '2027-01', to: '2027-01' });
  assert.deepEqual(periodRange('3', new Date(2026, 4, 31)), { from: '2026-03', to: '2026-05' });
});

test('filtro recalcula total e meses; ordem por valor não mexe na lista original', () => {
  const hit = (id, monthKey, category, value, cardId) => ({ id, monthKey, category, value, byCard: cardId ? [{ cardId, value, items: [] }] : [], items: [] });
  const hits = [hit('a', '2026-12', 'credit', 0.1, 'nu'), hit('b', '2026-12', 'pix', 5), hit('c', '2026-11', 'credit', 0.2, 'inter')];
  const result = { hits, count: 3, total: 5.3, byMonth: [{ monthKey: '2026-11', total: 0.2 }, { monthKey: '2026-12', total: 5.1 }] };
  const credito = filterResult(result, { category: 'credit' });
  assert.deepEqual([credito.count, credito.total, ...credito.byMonth.map(m => m.total)], [2, 0.3, 0.2, 0.1]);
  assert.equal(filterResult(result, { category: 'credit', cardId: 'nu' }).total, 0.1);
  assert.equal(filterResult(result, { category: 'pix', cardId: 'nu' }).count, 0);
  assert.equal(filterResult(result, {}), result);
  assert.deepEqual(sortHits(hits, 'value').map(h => h.id), ['b', 'c', 'a']);
  assert.equal(hits[0].id, 'a');
});

test('grupo com itens em cartões diferentes: cada cartão conta só a parte dele', () => {
  const contas = gasto('Contas', 170, { cardId: 'nu', items: [
    { description: 'Internet', value: 120 }, { description: 'Academia', value: 50, cardId: 'inter' },
  ] });
  assert.deepEqual(buscaComCartoes('contas', contas).byCard, [
    { cardId: 'nu', value: 120, items: ['Internet'] }, { cardId: 'inter', value: 50, items: ['Academia'] },
  ]);
  assert.deepEqual(buscaComCartoes('academia', contas).byCard, [{ cardId: 'inter', value: 50, items: ['Academia'] }]);
  assert.deepEqual(buscaComCartoes('contas', gasto('Contas', 10)).byCard, []);

  const { value, items, byCard } = buscaComCartoes('contas', contas);
  const hit = { id: 'g', monthKey: '2026-12', category: 'fixed', value, items, byCard };
  const inter = filterResult({ hits: [hit], count: 1, total: 170, byMonth: [{ monthKey: '2026-12', total: 170 }] }, { cardId: 'inter' });
  assert.deepEqual([inter.total, inter.byMonth[0].total, inter.hits[0].value, ...inter.hits[0].items], [50, 50, 50, 'Academia']);
});
