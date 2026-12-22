import { useEffect, useState } from 'react';
import { DARK_QUERY, ThemeChoice, applyTheme, readThemeChoice, resolveTheme, saveThemeChoice } from '../lib/theme';

/** Tema em uso e a escolha do usuário; no automático, acompanha o aparelho na hora */
export function useTheme() {
  const [choice, setChoice] = useState<ThemeChoice>(readThemeChoice);
  const [deviceIsDark, setDeviceIsDark] = useState(() => window.matchMedia(DARK_QUERY).matches);
  const theme = resolveTheme(choice, deviceIsDark);

  useEffect(() => {
    const query = window.matchMedia(DARK_QUERY);
    const update = () => setDeviceIsDark(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  useEffect(() => applyTheme(theme), [theme]);

  const changeTheme = (next: ThemeChoice) => {
    saveThemeChoice(next);
    setChoice(next);
  };

  return { theme, choice, changeTheme };
}
