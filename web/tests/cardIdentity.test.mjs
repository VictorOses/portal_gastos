import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';

const { askCardLabel, cardOfIdentifier, identifierError, identifierOf, withIdentifier } = await load('lib/cardIdentity.ts');

const nubank = { id: 'n', name: 'Nubank', limit: 0, closingDay: 1, identifiers: ['1234', '5678'] };
const itau = { id: 'i', name: 'Itaú', limit: 0, closingDay: 1, identifiers: ['Cartão Exemplo'] };
const semNada = { id: 's', name: 'Outro', limit: 0, closingDay: 1 };
const cartoes = [semNada, nubank, itau];

test('acha o cartão pelo final, inclusive o segundo, ou pelo nome', () => {
  assert.equal(cardOfIdentifier(cartoes, '1234'), nubank);
  assert.equal(cardOfIdentifier(cartoes, '5678'), nubank);
  assert.equal(cardOfIdentifier(cartoes, ' CARTAO  exemplo '), itau);
  assert.equal(cardOfIdentifier(cartoes, '9999'), undefined);
  assert.equal(cardOfIdentifier(cartoes, ''), undefined);
});

test('o final vale mais que o nome, e sem nenhum dos dois não há o que lembrar', () => {
  assert.equal(identifierOf({ cardLast4: '1234', cardName: 'Exemplo' }), '1234');
  assert.equal(identifierOf({ cardLast4: '', cardName: 'Exemplo' }), 'Exemplo');
  assert.equal(identifierOf({ cardLast4: '' }), '');
});

test('a pergunta diz o que veio no aviso', () => {
  assert.equal(askCardLabel({ cardLast4: '1234' }), 'Final 1234: qual é o cartão?');
  assert.equal(askCardLabel({ cardLast4: '', cardName: 'Exemplo' }), '“Exemplo”: qual é o cartão?');
  assert.equal(askCardLabel({ cardLast4: '' }), 'Em qual cartão?');
});

test('recusa vazio, final incompleto e o número completo do cartão', () => {
  for (const ok of ['1234', 'Exemplo Gold', 'Visa 1234']) assert.equal(identifierError(ok), null);
  for (const ruim of [' ', '123', '5555 4444 3333 1234', 'Nubank 5555444433331234', 'x'.repeat(61)]) assert.ok(identifierError(ruim), ruim);
});

test('não repete a mesma identificação', () => {
  assert.deepEqual(withIdentifier(['1234'], ' 1234 '), ['1234']);
  assert.deepEqual(withIdentifier(['Cartão A'], 'cartao a'), ['Cartão A']);
  assert.deepEqual(withIdentifier(['1234'], ' Meu  cartão '), ['1234', 'Meu cartão']);
});
