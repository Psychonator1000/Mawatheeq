import { useCallback, useState } from 'react';
/**
 * State that survives the page being drawn again (owner, 2 December 2026: «every few seconds, the web refreshes and takes
 * me away from the scanning screen to the main screen … make sure this never happens across the entire app»): where the
 * person is (a tab, an open folder) is kept for the visit, so a refreshed or rebuilt page opens where they left it.
 */
export function useKeptState<T>(key: string, initial: T): [T, (v: T | ((old: T) => T)) => void] {
  const full = 'mawatheeq.kept.' + key;
  const [value, setValue] = useState<T>(() => {
    try { const raw = sessionStorage.getItem(full); return raw === null ? initial : JSON.parse(raw) as T; } catch { return initial; }
  });
  const set = useCallback((v: T | ((old: T) => T)) => setValue(old => {
    const next = typeof v === 'function' ? (v as (o: T) => T)(old) : v;
    try { sessionStorage.setItem(full, JSON.stringify(next)); } catch { /* this drawing only */ }
    return next;
  }), [full]);
  return [value, set];
}
