import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';

const { buildAnswer, usageLevel } = await load('lib/question.ts');
const { readQuestion } = await load('lib/questionReader.ts');

const CARDS = [{ id: 'n', name: 'Nubank' }, { id: 'i', name: 'Inter' }];
const TAGS = ['Mercado', 'Alimentação', 'Saúde'].map(name => ({ id: name, name, active: true }));
const HOJE = new Date(2026, 11, 22);
const resumo = q => q && [q.mode, q.from, q.to, q.term, q.category ?? q.cardId ?? '-'].join(' ');
const ler = (texto, anterior, hoje = HOJE) => readQuestion(texto, anterior, CARDS, TAGS, hoje);

test('modo offline: entende assunto, período e tipo de resposta', () => {
  for (const [pergunta, esperado] of [
    ['Quanto gastei com uber este ano?', 'total 2026-01 2026-12 uber -'],
    ['Quanto gastei em médico em março?', 'total 2026-03 2026-03 médico -'],
    ['Qual mês gastei mais com mercado?', 'topMonth 2026-01 2026-12 mercado -'],
    ['Gastei mais com saúde no 1º ou no 2º semestre?', 'semesters 2026-01 2026-12 saúde -'],
    ['quanto gastei no nubank mês passado', 'total 2026-11 2026-11  n'],
    ['gastos fixos nos últimos 6 meses', 'total 2026-07 2026-12  fixed'],
    ['quanto gastei no pix em 2025', 'total 2025-01 2025-12  pix'],
    ['quanto foi de comida desde agosto', 'total 2026-08 2026-12 Alimentação -'],
  ]) assert.equal(resumo(ler(pergunta)), esperado, pergunta);
  // Mês que ainda não chegou é o do ano passado
  assert.equal(ler('quanto gastei com uber em novembro', undefined, new Date(2026, 2, 1)).from, '2025-11');
  for (const fora of ['posso comprar uma tv?', 'Quanto vou gastar mês que vem?', 'oi']) assert.equal(ler(fora), null, fora);
});

test('modo offline: continuação aproveita o que a pergunta não disse', () => {
  const uber = ler('Quanto gastei com uber em 2025?');
  assert.equal(resumo(ler('E só no 2º semestre?', uber)), 'total 2025-07 2025-12 uber -');
  assert.equal(resumo(ler('E com mercado?', uber)), 'total 2025-01 2025-12 mercado -');
  assert.equal(ler('Quanto gastei com mercado?', uber).continued, undefined);
});

test('medidor: aviso a partir de 80% da cota', () => {
  assert.deepEqual([0, 399, 400, 499, 500, 501].map(used => usageLevel({ used, limit: 500 })), ['normal', 'normal', 'near', 'near', 'over', 'over']);
});

const gasto = (description, value, monthKey) => ({
  id: description + monthKey, monthKey, date: monthKey + '-10', description, category: 'extra', value, byCard: [], items: [],
});
const resultado = (from, to, meses, hits) => ({
  term: '', from, to, hits, count: hits.length, total: 0, byMonth: meses.map(monthKey => ({ monthKey, total: 0 })),
});
const frase = (query, result, fora = []) => {
  const { sentence } = buildAnswer(query, result, fora, TAGS, CARDS, v => 'R$ ' + v.toFixed(2));
  return sentence.before + (sentence.amount ?? '') + sentence.after;
};

test('frase da resposta para cada tipo de pergunta', () => {
  const hits = [gasto('Uber', 0.1, '2026-02'), gasto('Uber Eats', 0.2, '2026-02'), gasto('Uber', 50, '2026-08')];
  const ano = resultado('2026-01', '2026-12', ['2026-02', '2026-08'], hits);
  const q = { mode: 'total', from: '2026-01', to: '2026-12', term: 'uber' };
  assert.equal(frase(q, ano), 'Você gastou R$ 50.30 com Uber de janeiro a dezembro de 2026.');
  // Nome tirado da conta pela pessoa
  assert.equal(frase(q, ano, ['Uber Eats']), 'Você gastou R$ 50.10 com Uber de janeiro a dezembro de 2026.');
  assert.equal(frase({ ...q, mode: 'topMonth' }, ano), 'O mês em que você mais gastou com Uber foi agosto: R$ 50.00.');
  assert.ok(frase({ ...q, mode: 'semesters' }, ano).startsWith('No 2º semestre você gastou R$ 49.70 a mais com Uber do que no 1º'));
  assert.equal(frase({ ...q, term: '', cardId: 'n' }, ano), 'Você gastou R$ 50.30 no Nubank de janeiro a dezembro de 2026.');
  assert.equal(
    frase({ ...q, from: '2026-03', to: '2026-03', term: 'médico' }, resultado('2026-03', '2026-03', ['2026-03'], [])),
    'Não encontrei gastos com médico em março de 2026.',
  );
});
