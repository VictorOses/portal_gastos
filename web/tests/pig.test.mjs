import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';

const { changeEvent, moodOf, pokeEvent, spendEvent } = await load('lib/pig.ts');

test('o humor acompanha o que sobra no mês, e de madrugada ele dorme', () => {
  assert.equal(moodOf('alta', 3000, 12), 'cool');
  assert.equal(moodOf('media', 1500, 12), 'happy');
  assert.equal(moodOf('baixa', 300, 12), 'worried');
  assert.equal(moodOf('baixa', -1, 12), 'broke');
  assert.equal(moodOf('alta', 3000, 23), 'sleeping');
  assert.equal(moodOf('alta', 3000, 5), 'sleeping');
  assert.equal(moodOf('alta', 3000, 6), 'cool');
});

test('a frase combina com a tag, com ou sem acento', () => {
  const phrases = tag => new Set(Array.from({ length: 60 }, () => spendEvent(tag, false).text));
  assert.deepEqual([...phrases('Saúde')].sort(), [...phrases('saude')].sort());
  const semTag = phrases(undefined);
  assert.ok([...phrases('Mercado')].every(p => !semTag.has(p)));
  assert.deepEqual([...phrases('Tag que ele não conhece')].sort(), [...semTag].sort());
});

test('nunca repete a frase anterior', () => {
  let previous = '';
  for (let i = 0; i < 60; i++) {
    const { text } = pokeEvent('happy', false);
    assert.notEqual(text, previous);
    previous = text;
  }
});

test('gasto grande desmaia; gasto que aumentou dói e o que diminuiu alivia', () => {
  assert.equal(spendEvent('Mercado', true).action, 'faint');
  assert.equal(changeEvent(10).action, 'spend');
  assert.equal(changeEvent(-10).action, 'relief');
});
