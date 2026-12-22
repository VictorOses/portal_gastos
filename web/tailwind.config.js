/**
 * Cor do tema: o valor fica em src/index.css (um para o modo claro, outro para o escuro), em "R G B",
 * para o Tailwind conseguir aplicar transparência (ex.: bg-ok/10).
 */
const token = name => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['Outfit', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        // Superfícies (fundo -> card -> elevado), divisórias e borda de campos/controles
        canvas: token('canvas'),
        surface: token('surface'),
        raised: token('raised'),
        line: token('line'),
        edge: token('edge'),
        overlay: 'var(--overlay)',
        // Textos: principal, intermediário e secundário
        ink: token('ink'),
        soft: token('soft'),
        muted: token('muted'),
        // Destaque (índigo). DEFAULT = texto, ícones e foco; solid = fundo de botão, com texto on-accent
        accent: {
          DEFAULT: token('accent'),
          solid: token('accent-solid'),
          'solid-hover': token('accent-solid-hover'),
          // Segunda cor de barras empilhadas, bem mais clara que solid nos dois modos
          tint: token('accent-tint'),
        },
        'on-accent': token('on-accent'),
        // Situação: nunca sozinhas, sempre com ícone ou texto. on-status = texto sobre o fundo cheio
        ok: token('ok'),
        warn: token('warn'),
        bad: token('bad'),
        info: token('info'),
        'on-status': token('on-status'),
        // Categorias (ver src/lib/categories.ts)
        cat: {
          fixed: token('cat-fixed'),
          credit: token('cat-credit'),
          pix: token('cat-pix'),
          shared: token('cat-shared'),
          extra: token('cat-extra'),
          income: token('cat-income'),
        },
        // Só para o desenho do iPhone (IphoneScreen.tsx)
        ios: {
          bg: token('ios-bg'),
          cell: token('ios-cell'),
          sep: token('ios-sep'),
          label: token('ios-label'),
          label2: token('ios-label2'),
          blue: token('ios-blue'),
          green: token('ios-green'),
          red: token('ios-red'),
          orange: token('ios-orange'),
          off: token('ios-off'),
          metal: token('ios-metal'),
          frame: token('ios-frame'),
          mark: token('ios-mark'),
        },
      },
      boxShadow: {
        lift: 'var(--shadow-lift)',
      },
    },
  },
  plugins: [],
}
