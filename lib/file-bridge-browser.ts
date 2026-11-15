// The office computer's browser answering other branches (lib/file-bridge.ts), started from the page: its own key, kept
// with its folders in this browser, and a worker that answers while Mawatheeq is open in this browser.
import { allowed, loadKept, loadRoots, saveKept, ROOT_KEYS, type Roots } from './file-room';
import { backendAddress } from './supabase-client';
import type { BridgeState } from './file-bridge';

export type KeptBridge = { id: string; key: string; name: string };
const KEY = 'branch-bridge';
let worker: Worker | null = null, state: BridgeState | null = null;
const listeners = new Set<(s: BridgeState | null) => void>();
const tell = () => listeners.forEach(f => f(state));

export const keptBridge = () => loadKept<KeptBridge>(KEY);
/** The folders this browser may use right now (no asking: a page in the background cannot ask). */
async function usable(roots: Roots): Promise<Roots> {
  const out: Roots = {};
  for (const k of ROOT_KEYS) if (roots[k] && await allowed(roots[k]!).catch(() => false)) out[k] = roots[k];
  return out;
}
/** Starts (or restarts, with the folders as they are now) answering other branches, if this browser was allowed to. */
export async function startBrowserBridge(roots?: Roots) {
  const kept = await keptBridge(); if (!kept) return false;
  const ok = await usable(roots || await loadRoots());
  if (!ROOT_KEYS.some(k => ok[k])) return false;
  const { url, key: apikey } = await backendAddress();
  if (!worker) {
    worker = new Worker(new URL('./file-bridge-worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<BridgeState>) => { state = e.data; tell(); };
  }
  worker.postMessage({ type: 'start', conn: { url, apikey, key: kept.key }, roots: ok });
  return true;
}
/** Keeps this computer's key and starts answering. */
export async function allowBrowserBridge(kept: KeptBridge, roots: Roots) { await saveKept(KEY, kept); state = null; tell(); return startBrowserBridge(roots); }
/** Stops answering and forgets the key. */
export async function stopBrowserBridge() { worker?.postMessage({ type: 'stop' }); worker?.terminate(); worker = null; state = null; await saveKept(KEY, null); tell(); }
export function onBridgeState(f: (s: BridgeState | null) => void) { listeners.add(f); f(state); return () => { listeners.delete(f); }; }
