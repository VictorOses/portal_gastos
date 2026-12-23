import { useEffect, useState } from 'react';

/** Computador: menu na lateral e telas em colunas (o "lg" do Tailwind) */
export const WIDE_SCREEN = '(min-width: 1024px)';

export function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);
  return matches;
}
