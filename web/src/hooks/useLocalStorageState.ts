import { useEffect, useState } from 'react';

/** useState persisted in localStorage. Reads synchronously on mount so the saved value is never overwritten by the fallback. */
export function useLocalStorageState<T>(key: string, fallback: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = localStorage.getItem(key);
      return saved !== null ? (JSON.parse(saved) as T) : fallback;
    } catch (e) {
      console.error(`Failed to load "${key}"`, e);
      // Keep the unreadable data aside instead of silently losing it
      try {
        const raw = localStorage.getItem(key);
        if (raw !== null) localStorage.setItem(`${key}_corrompido`, raw);
      } catch { /* storage unavailable */ }
      return fallback;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      console.error(`Failed to save "${key}"`, e);
    }
  }, [key, value]);

  return [value, setValue] as const;
}
