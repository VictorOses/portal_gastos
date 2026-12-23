import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';

const { describeDevice, fromBase64Url, toBase64Url, createPasskey, signWithPasskey, PasskeyDeclined, PasskeyAlreadyHere } = await load('lib/passkey.ts');
const bytes = (...list) => new Uint8Array(list).buffer;

test('base64url vai e volta, sem os símbolos que quebram em URL', () => {
  const all = Uint8Array.from({ length: 256 }, (_, i) => i);
  const text = toBase64Url(all.buffer);
  assert.match(text, /^[\w-]+$/);
  assert.deepEqual([...fromBase64Url(text)], [...all]);
  for (const size of [0, 1, 2, 3, 4]) assert.equal(fromBase64Url(toBase64Url(new Uint8Array(size).buffer)).length, size);
});

test('nome do aparelho e da biometria', () => {
  const of = (ua, touch = 0) => Object.values(describeDevice(ua, touch)).join(' / ');
  assert.equal(of('Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)', 5), 'iPhone / Face ID');
  assert.equal(of('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5), 'iPad / biometria');
  assert.equal(of('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'), 'Mac / Touch ID');
  assert.equal(of('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'Computador / Windows Hello');
  assert.equal(of('Mozilla/5.0 (Linux; Android 16)', 5), 'Android / biometria');
});

const withDevice = async (credentials, run) => {
  Object.defineProperty(globalThis, 'navigator', { value: { credentials }, configurable: true });
  return run();
};
const createOptions = { challenge: 'AQID', rp: { id: 'localhost' }, user: { id: 'BAU', name: 'a@b.c', displayName: 'A' }, excludeCredentials: [{ type: 'public-key', id: 'Bg' }] };

test('criar: converte o pedido para bytes e a resposta para texto', async () => {
  let asked;
  const answer = await withDevice({
    create: async ({ publicKey }) => {
      asked = publicKey;
      return { id: 'Bw', rawId: bytes(7), type: 'public-key', response: { attestationObject: bytes(8), clientDataJSON: bytes(9) } };
    },
  }, () => createPasskey(createOptions));
  assert.deepEqual([[...asked.challenge], [...asked.user.id], [...asked.excludeCredentials[0].id]], [[1, 2, 3], [4, 5], [6]]);
  assert.deepEqual(answer, { id: 'Bw', rawId: 'Bw', type: 'public-key', clientExtensionResults: {}, response: { attestationObject: 'CA', clientDataJSON: 'CQ' } });
});

test('entrar: leva a assinatura e o dono da chave', async () => {
  const answer = await withDevice({
    get: async () => ({ id: 'Bw', rawId: bytes(7), type: 'public-key', response: { authenticatorData: bytes(1), clientDataJSON: bytes(2), signature: bytes(3), userHandle: bytes(4) } }),
  }, () => signWithPasskey({ challenge: 'AQID' }));
  assert.deepEqual(answer.response, { authenticatorData: 'AQ', clientDataJSON: 'Ag', signature: 'Aw', userHandle: 'BA' });
});

test('recusa e chave repetida viram avisos próprios, em português', async () => {
  const failing = name => ({ create: async () => { throw Object.assign(new Error('x'), { name }); } });
  await assert.rejects(withDevice(failing('NotAllowedError'), () => createPasskey(createOptions)), e => e instanceof PasskeyDeclined);
  await assert.rejects(withDevice(failing('InvalidStateError'), () => createPasskey(createOptions)), e => e instanceof PasskeyAlreadyHere);
  await assert.rejects(withDevice(failing('SecurityError'), () => createPasskey(createOptions)), /não conseguiu usar a biometria/);
});
