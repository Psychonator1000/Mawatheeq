import { useSyncExternalStore } from 'react';
import { loadAppearance } from './appearance';

type Look = ReturnType<typeof loadAppearance>['look'];
let kept: Look | null = null;
const watch = (changed: () => void) => { const on = () => { kept = null; changed(); }; addEventListener('mawatheeq-appearance', on); return () => removeEventListener('mawatheeq-appearance', on); };
// Read once and kept until it is changed: the pages ask at every drawing. The browser checks of the look before give theirs.
const now = (): Look => kept ??= (window as unknown as { __mawatheeqLook?: Look }).__mawatheeqLook || loadAppearance().look;
/** The shape chosen for the app's pages in «المظهر والحركة»: the new one, or the one before it. */
export const useLook = () => useSyncExternalStore(watch, now, () => 'desk' as const);

export const PHONE = '(max-width:900px)';
const ROOMY = '(min-width:1120px)';
const watching = (q: string) => (changed: () => void) => { const m = matchMedia(q); m.addEventListener('change', changed); return () => m.removeEventListener('change', changed); };
const watchWidth = watching(PHONE), watchRoom = watching(ROOMY);
/** A screen too narrow for the list and the case side by side: one of them at a time, and the red bar at its foot. */
export const usePhone = () => useSyncExternalStore(watchWidth, () => matchMedia(PHONE).matches, () => false);
/** Room for a form kept open beside a list; on a narrower screen it opens as a window. */
export const useRoomy = () => useSyncExternalStore(watchRoom, () => matchMedia(ROOMY).matches, () => true);

let justChanged = false;
/** The other look draws the page's frame again, the account menu with it: the window it was chosen from opens again there. */
export const lookChanged = () => { justChanged = true; };
export const lookJustChanged = () => justChanged;
export const lookSettled = () => { justChanged = false; };
