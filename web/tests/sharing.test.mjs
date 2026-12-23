// Dividir gastos no modo offline: as mesmas regras de CompartilhamentoTests.cs, na API simulada do navegador.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';

const { createMockApi } = await load('lib/mockApi.ts');

const store = new Map();
globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) };

const hoje = new Date();
const chave = n => { const d = new Date(hoje.getFullYear(), hoje.getMonth() + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const MES = chave(0);
const gasto = (description, value, extra = {}) => ({ description, value, date: `${MES}-01`, ...extra });

let rafael, marina;
beforeEach(async () => {
  store.clear();
  const conta = async (nome, email) => {
    let token = null;
    const api = createMockApi(() => token, () => {});
    await api.register(nome, email, 'segredo123');
    token = (await api.login(email, 'segredo123')).token;
    return api;
  };
  rafael = await conta('Rafael Lima', 'rafael@exemplo.com');
  marina = await conta('Marina Costa', 'marina@exemplo.com');
});
const ligar = async () => marina.acceptInvite((await rafael.createInvite()).invite.code);

test('a parte dela entra nos gastos e os do dono não mudam', async () => {
  const card = await rafael.createCard({ name: 'Secreto', limit: 1000, closingDay: 5 });
  await rafael.addTransaction(MES, 'shared', gasto('Mercado', 100.01, { cardId: card.id, place: 'Rua Secreta' }));
  await marina.addTransaction(MES, 'pix', gasto('Presente', 10));
  const antes = await rafael.getMonth(MES);
  await ligar();

  const dela = await marina.getMonth(MES);
  assert.deepEqual([dela.received.name, dela.received.percent, dela.received.mine, dela.totals.expenses], ['Rafael', 40, 40, 50]);
  assert.equal(dela.transactions.length, 1);
  assert.ok(!JSON.stringify(dela.received).includes('Secret') && !JSON.stringify(dela.received).includes(card.id));
  const dono = await rafael.getMonth(MES);
  assert.deepEqual([dono.totals, dono.sharedWith, dono.received], [antes.totals, 'Marina', undefined]);
});

test('busca, evolução e tags contam a parte recebida', async () => {
  await rafael.addTransaction(MES, 'shared', gasto('Mercado', 100));
  await ligar();
  const { total, hits } = await marina.searchExpenses('mercado', MES, MES);
  assert.deepEqual([total, hits[0].from], [40, 'Rafael']);
  const insights = await marina.getInsights(MES);
  assert.deepEqual([insights.evolucaoPorCategoria.at(-1).shared, insights.gastosPorTag[0].tagNome, insights.gastosPorTag[0].valor], [40, 'Sem tag', 40]);
  assert.equal((await rafael.searchExpenses('mercado', MES, MES)).hits[0].from, undefined);
});

test('o que se repete segue nos próximos meses e o anterior não muda', async () => {
  await rafael.addTransaction(MES, 'shared', gasto('Condomínio', 100, { recurring: true }));
  await ligar();
  assert.equal((await marina.getMonth(chave(1))).totals.expenses, 40);
  assert.equal((await marina.getMonth(chave(-1))).received, undefined);
});

test('código: aceita minúsculas e hífen, vale uma vez e não serve para o próprio dono', async () => {
  const { code } = (await rafael.createInvite()).invite;
  await assert.rejects(rafael.previewInvite(code), /Este código é seu/);
  await assert.rejects(marina.previewInvite('AAAAAAAA'), /Código não encontrado/);
  assert.equal((await marina.previewInvite(`${code.slice(0, 4)}-${code.slice(4)}`.toLowerCase())).name, 'Rafael');
  await marina.acceptInvite(code);
  await assert.rejects(marina.acceptInvite(code), /Código não encontrado/);
  await assert.rejects(rafael.createInvite(), /Pare de mostrar/);
});

test('conferir avisa o gasto com o mesmo nome', async () => {
  await rafael.addTransaction(MES, 'shared', gasto('Condomínio', 100));
  await marina.addTransaction(MES, 'fixed', gasto('condominio', 40));
  const { similar } = await marina.previewInvite((await rafael.createInvite()).invite.code);
  assert.deepEqual(similar, [{ description: 'condominio', value: 40 }]);
});

test('parar no mesmo mês desfaz tudo, pelos dois lados', async () => {
  await rafael.addTransaction(MES, 'shared', gasto('Mercado', 100));
  for (const parar of [() => rafael.stopSharing('showing'), () => marina.stopSharing('seeing')]) {
    await ligar();
    assert.equal((await marina.getMonth(MES)).totals.expenses, 40);
    await parar();
    assert.equal((await marina.getMonth(MES)).totals.expenses, 0);
    assert.deepEqual([(await rafael.getSharing()).showingTo, (await marina.getSharing()).seeing], [undefined, undefined]);
  }
});

test('backup não leva o que veio de outra conta', async () => {
  await rafael.addTransaction(MES, 'shared', gasto('MercadoDoRafael', 100));
  await marina.addTransaction(MES, 'pix', gasto('Presente', 10));
  await ligar();
  const texto = JSON.stringify(await marina.exportBackup());
  assert.ok(texto.includes('Presente') && !texto.includes('MercadoDoRafael'));
});
