import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from './load.mjs';

const web = fileURLToPath(new URL('..', import.meta.url));
const css = fs.readFileSync(path.join(web, 'src/index.css'), 'utf8');
const html = fs.readFileSync(path.join(web, 'index.html'), 'utf8');

const tokens = selector => {
  const start = css.indexOf(selector + ' {');
  const block = css.slice(start, css.indexOf('}', start));
  return Object.fromEntries([...block.matchAll(/--([\w-]+): (\d+) (\d+) (\d+);/g)].map(m => [m[1], m.slice(2, 5).map(Number)]));
};
const themes = { claro: tokens(':root'), escuro: tokens(":root[data-theme='dark']") };

const luminance = rgb => rgb
  .map(v => v / 255)
  .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  .reduce((total, c, i) => total + c * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const over = (color, alpha, background) => color.map((v, i) => v * alpha + background[i] * (1 - alpha));

const STATUS = ['ok', 'warn', 'bad', 'info'];
const CATS = ['cat-fixed', 'cat-credit', 'cat-pix', 'cat-shared', 'cat-extra', 'cat-income'];

for (const [name, t] of Object.entries(themes)) {
  test(`tema ${name}: textos com contraste de pelo menos 4,5:1`, () => {
    const weak = [];
    const check = (label, fg, bg, min = 4.5) => {
      const value = contrast(fg, bg);
      if (value < min) weak.push(`${label}: ${value.toFixed(2)}`);
    };
    for (const bg of ['canvas', 'surface', 'raised']) {
      for (const fg of ['ink', 'soft', 'muted', 'accent', ...STATUS]) check(`${fg} em ${bg}`, t[fg], t[bg]);
    }
    for (const fg of [...STATUS, ...CATS, 'accent']) {
      check(`${fg} em surface`, t[fg], t.surface);
      for (const bg of ['canvas', 'surface']) check(`${fg} no próprio tom (${bg})`, t[fg], over(t[fg], 0.15, t[bg]));
    }
    for (const bg of ['accent', 'warn', 'bad', 'ok', 'info']) {
      check(`muted em tom de ${bg}`, t.muted, over(t[bg], 0.1, t.surface));
      check(`ink em tom de ${bg}`, t.ink, over(t[bg], 0.35, t.surface));
    }
    check('texto do botão', t['on-accent'], t['accent-solid']);
    check('texto do botão (hover)', t['on-accent'], t['accent-solid-hover']);
    for (const bg of STATUS) check(`texto sobre ${bg}`, t['on-status'], t[bg]);
    // Partes que não são texto: 3:1
    for (const bg of ['canvas', 'surface', 'raised']) check(`borda do campo em ${bg}`, t.edge, t[bg], 3);
    check('barras empilhadas', t['accent-solid'], t['accent-tint'], 2);
    assert.deepEqual(weak, []);
  });
}

test('os dois temas têm os mesmos nomes de cor', () => {
  assert.deepEqual(Object.keys(themes.claro), Object.keys(themes.escuro));
});

test('escolha do tema: automático segue o aparelho; claro e escuro não', async () => {
  const { resolveTheme, THEME_COLOR, THEME_KEY } = await load('lib/theme.ts');
  assert.equal(resolveTheme('auto', true), 'dark');
  assert.equal(resolveTheme('auto', false), 'light');
  assert.equal(resolveTheme('light', true), 'light');
  assert.equal(resolveTheme('dark', false), 'dark');
  // O script do index.html repete a chave e as cores: não podem divergir
  assert.ok(html.includes(`'${THEME_KEY}'`));
  assert.ok(html.includes(THEME_COLOR.light) && html.includes(THEME_COLOR.dark));
  assert.ok(css.includes(`${THEME_COLOR.light} */`) && css.includes(`${THEME_COLOR.dark} */`));
});

test('sem escolha salva o app abre escuro; a escolha salva é respeitada', async () => {
  const { readThemeChoice } = await load('lib/theme.ts');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const firstPaint = (saved, deviceIsDark) => {
    const document = { documentElement: { dataset: {} }, querySelector: () => ({}) };
    new Function('localStorage', 'matchMedia', 'document', script)({ getItem: () => saved }, () => ({ matches: deviceIsDark }), document);
    return document.documentElement.dataset.theme;
  };
  const original = globalThis.localStorage;
  try {
    for (const [saved, choice] of [[null, 'dark'], ['xyz', 'dark'], ['dark', 'dark'], ['light', 'light'], ['auto', 'auto']]) {
      globalThis.localStorage = { getItem: () => saved };
      assert.equal(readThemeChoice(), choice);
      for (const deviceIsDark of [true, false]) {
        assert.equal(firstPaint(saved, deviceIsDark), choice === 'auto' ? (deviceIsDark ? 'dark' : 'light') : choice);
      }
    }
  } finally {
    globalThis.localStorage = original;
  }
});

test('nenhuma tela usa cor fixa fora da paleta', () => {
  const fixed = [];
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).forEach(entry => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(file);
    // A miniatura do cartão tem as cores de cada banco
    if (!/\.tsx?$/.test(entry.name) || /^(CardThumb|cardBrand)/.test(entry.name)) return;
    const found = fs.readFileSync(file, 'utf8').match(/\b(?:text|bg|border|ring|from|to|via|accent)-(?:gray|zinc|slate|black|red|rose|amber|yellow|orange|green|emerald|cyan|sky|blue|indigo|purple|pink)\b[\w/-]*|\[#[0-9a-fA-F]{3,8}\]/g);
    if (found) fixed.push(`${entry.name}: ${[...new Set(found)].join(', ')}`);
  });
  walk(path.join(web, 'src'));
  assert.deepEqual(fixed, []);
});
