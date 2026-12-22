import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';

const { cardBrand } = await load('lib/cardBrand.ts');

test('reconhece o banco pelo nome que o usuário deu ao cartão', () => {
  const casos = {
    'Nubank': 'Nubank', 'nu da noiva': 'Nubank', 'Roxinho': 'Nubank', 'Inter Gold': 'Banco Inter', 'C6 Carbon': 'C6 Bank',
    'Cartão Itaú': 'Itaú', 'ITAU personnalité': 'Itaú', 'Santander SX': 'Santander', 'Ourocard': 'Banco do Brasil', 'Caixa Elo': 'Caixa',
    'Mercado Livre': 'Mercado Pago', 'MercadoPago': 'Mercado Pago', 'PicPay': 'PicPay', 'XP Infinite': 'XP', 'Porto Seguro': 'Porto', '99Pay': '99Pay',
  };
  for (const [nome, banco] of Object.entries(casos)) assert.equal(cardBrand(nome).bank, banco, nome);
});

test('não confunde nomes parecidos', () => {
  for (const nome of ['Internacional', 'Panvel', 'Numerário', 'Cartão 1999', 'Viagem', '']) assert.equal(cardBrand(nome).bank, undefined, nome);
  assert.equal(cardBrand('Loja da Esquina').label, 'LE');
});

test('versão black do mesmo banco fica diferente da comum', () => {
  assert.notEqual(cardBrand('Itaú Black').background, cardBrand('Itaú').background);
  assert.equal(cardBrand('Itaú Black').bank, 'Itaú');
});

test('as letras têm contraste com o fundo em todos os bancos', () => {
  const luz = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((total, c, i) => total + c * [0.2126, 0.7152, 0.0722][i], 0);
  const nomes = ['nubank', 'inter', 'c6', 'itau', 'santander', 'next', 'bradesco', 'caixa', 'bb', 'mercado pago', 'picpay', 'neon', 'btg', 'xp', 'rico', 'will',
    'pagbank', 'sicredi', 'sicoob', 'cresol', 'unicred', 'digio', 'original', 'pan', 'porto', 'banrisul', 'brb', 'safra', 'bmg', 'bv', 'daycoval', 'agibank',
    'mercantil', 'magalu', 'carrefour', 'riachuelo', 'renner', 'casas bahia', 'amazon', 'recargapay', '99', 'outro'];
  for (const nome of nomes) {
    const { background, color, bank } = cardBrand(nome);
    if (nome !== 'outro') assert.ok(bank, nome);
    for (const cor of background.match(/#[0-9a-f]{6}/g)) {
      const [a, b] = [luz(cor), luz(color === '#fff' ? '#ffffff' : color)].sort((x, y) => y - x);
      assert.ok((a + 0.05) / (b + 0.05) >= 3, `${nome}: ${cor}`);
    }
  }
});
