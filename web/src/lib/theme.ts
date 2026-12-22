/** Escolha do usuário: seguir o aparelho, sempre claro ou sempre escuro */
export type ThemeChoice = 'auto' | 'light' | 'dark';
export type Theme = 'light' | 'dark';

/** Só neste aparelho: cada celular ou computador pode ter o seu */
export const THEME_KEY = 'portal_gastos_tema';
export const DARK_QUERY = '(prefers-color-scheme: dark)';

/** Cor da barra do navegador/celular: a mesma do fundo (--canvas em index.css) */
export const THEME_COLOR: Record<Theme, string> = { light: '#f5f6fb', dark: '#0a0a0a' };

/** Sem escolha salva, o app abre escuro (visual de sempre) */
export function readThemeChoice(): ThemeChoice {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'light' || saved === 'auto' ? saved : 'dark';
  } catch {
    return 'dark';
  }
}

export function saveThemeChoice(choice: ThemeChoice) {
  try {
    localStorage.setItem(THEME_KEY, choice);
  } catch { /* sem armazenamento: vale só até recarregar */ }
}

export const resolveTheme = (choice: ThemeChoice, deviceIsDark: boolean): Theme =>
  choice === 'auto' ? (deviceIsDark ? 'dark' : 'light') : choice;

/** O script do index.html faz o mesmo antes da primeira pintura, para a tela não piscar */
export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  if (root.dataset.theme !== theme) {
    // Sem transições durante a troca: senão a cor nova passa de elemento em elemento e textos somem por instantes
    root.dataset.themeChanging = '';
    root.dataset.theme = theme;
    void getComputedStyle(document.body).color; // aplica as cores antes de religar as transições
    delete root.dataset.themeChanging;
  }
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[theme]);
}
