import { createContext, useContext } from 'react';

/** On in the pages of the new look: whatever they open over themselves (windows, side panels, small panels) wears its dress. */
export const DeskDress = createContext(false);
/** A window with its fields and tables; only the frame of one; the shade behind it (components/desk.css). */
const PARTS = { window: 'dk-win dk-body', frame: 'dk-win', shade: 'dk-shade' };
/** The classes of that dress, or none in the look before it. */
export const useDress = (part: keyof typeof PARTS) => useContext(DeskDress) ? PARTS[part] : '';
/** Whether the page around is in the new look, for what it words or places differently. */
export const useDesk = () => useContext(DeskDress);
