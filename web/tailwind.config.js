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
        // Superfícies do tema escuro (fundo -> card -> elevado) e bordas.
        // Um lugar só para ajustar a paleta inteira.
        canvas: '#0a0a0a',
        surface: '#141414',
        raised: '#1c1c1c',
        line: '#262626',
        // Cor de destaque (substitui o amarelo). Índigo: não se confunde com as cores de categoria
        // (amarelo Fixos, roxo Cartão, ciano PIX, laranja Extras, rosa Compartilhados, verde Entradas).
        // DEFAULT (#818cf8) = texto, ícones, foco e indicadores sobre fundo escuro (contraste > 7:1).
        // solid (#4f46e5) = fundo de botão primário com texto branco (contraste 6.3:1, AA).
        accent: {
          DEFAULT: '#818cf8',
          soft: '#a5b4fc',
          solid: '#4f46e5',
          'solid-hover': '#4338ca',
        },
      },
      boxShadow: {
        lift: '0 12px 32px -8px rgba(0, 0, 0, 0.6), 0 2px 8px rgba(0, 0, 0, 0.35)',
      },
    },
  },
  plugins: [],
}
