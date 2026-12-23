import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';

const { mapUrl, placeParts, shortPlace } = await load('lib/place.ts');

const COMPLETO = 'Rua Exemplo, 100\nCentro\nSão Paulo SP';

test('separa a rua do resto', () => {
  assert.deepEqual(placeParts(COMPLETO), { address: 'Rua Exemplo, 100', area: 'Centro, São Paulo SP' });
  assert.deepEqual(placeParts('Rua Exemplo, 100'), { address: 'Rua Exemplo, 100', area: '' });
});

test('na linha da compra aparece o bairro, ou a rua se só houver ela', () => {
  assert.equal(shortPlace(COMPLETO), 'Centro');
  assert.equal(shortPlace('Rua Exemplo, 100'), 'Rua Exemplo, 100');
});

test('o link do mapa leva o endereço inteiro', () => {
  assert.equal(new URL(mapUrl(COMPLETO)).searchParams.get('q'), 'Rua Exemplo, 100, Centro, São Paulo SP');
  assert.equal(new URL(mapUrl('Rua A & B, 1')).searchParams.get('q'), 'Rua A & B, 1');
});
