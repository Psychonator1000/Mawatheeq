// Each person's look of the app kept with their account (owner, 17 November 2026: on the new address everyone started
// again from the defaults): brought back after signing in on any computer or address, and sent to the account each time
// it is changed. The performance setting is not sent: it suits one computer, not another.
import { type Appearance, hasSavedAppearance, loadAppearance, onAppearanceSaved, saveAppearance, upgrade } from './appearance';
import { appearanceRequest } from './local-auth';

// When the look was last changed here, for each account (two people may share a computer).
const STAMP = 'mawatheeq.appearance.at:';
let who = '';
type Shared = Omit<Appearance, 'performance'>;
const shared = (a: Appearance): Shared => { const { performance: _device, ...rest } = a; return rest; };
const stamp = () => { try { return Number(localStorage.getItem(STAMP + who) || 0); } catch { return 0; } };
const setStamp = (at: number) => { try { if (who) localStorage.setItem(STAMP + who, String(at)); } catch { /* This visit only. */ } };

let timer: ReturnType<typeof setTimeout> | undefined;
function send(a: Appearance) {
  setStamp(Date.now());
  clearTimeout(timer);
  // A few changes in a row (trying themes) go as one.
  timer = setTimeout(() => {
    appearanceRequest<{ at: string }>('save', { appearance: { ...shared(a), v: 2 } }).then(r => { const at = Date.parse(r.at); if (at) setStamp(at); }).catch(() => {});
  }, 1500);
}

/**
 * After signing in: the account's look when it is newer than this browser's (or this browser has none), else this
 * browser's look is kept and sent to the account (the first time, or after a change made while away).
 */
export async function syncAppearance(userId: string) {
  who = userId;
  onAppearanceSaved(send);
  const r = await appearanceRequest<{ appearance: Partial<Shared>; at: string | null }>('get').catch(() => null);
  if (!r) return;
  const theirs = r.at ? Date.parse(r.at) : 0, mine = stamp(), kept = Object.keys(r.appearance || {}).length > 0;
  if (kept && (theirs > mine || !hasSavedAppearance())) {
    const here = loadAppearance();
    saveAppearance({ ...here, ...upgrade(r.appearance as Partial<Shared> & { v?: number }), performance: here.performance } as Appearance, true);
    setStamp(theirs);
  } else if (hasSavedAppearance() && (!kept || mine > theirs)) send(loadAppearance());
}
/** Signed out: changes stay on this computer only. */
export const stopAppearanceSync = () => { onAppearanceSaved(undefined); clearTimeout(timer); who = ''; };
