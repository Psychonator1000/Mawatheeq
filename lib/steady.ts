// Waits that keep their time in a hidden tab (owner, 25 November 2026: «yeah make sure any task is background driven»):
// a page in the background has its own timers held back by the browser, to once a second and, after a few minutes, to
// once a minute, so a job that waits between steps (asking the office computer for a file, taking the next order) all
// but stopped while the person worked in another tab. A small worker's timers are not held back: in a hidden tab the
// wait is timed there; on screen, as usual.
let worker: Worker | null | undefined, next = 0;
const waiting = new Map<number, () => void>();
function clock(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    const url = URL.createObjectURL(new Blob(['onmessage=e=>setTimeout(()=>postMessage(e.data[0]),e.data[1])'], { type: 'text/javascript' }));
    worker = new Worker(url);
    worker.onmessage = e => { const done = waiting.get(e.data as number); waiting.delete(e.data as number); done?.(); };
    worker.onerror = () => { worker = null; for (const done of waiting.values()) done(); waiting.clear(); };
  } catch { worker = null; }
  return worker;
}

/** Waits about `ms` milliseconds, on time even in a hidden tab. */
export function steadySleep(ms: number): Promise<void> {
  if (typeof document === 'undefined' || !document.hidden || typeof Worker === 'undefined') return new Promise(r => setTimeout(r, ms));
  const w = clock();
  if (!w) return new Promise(r => setTimeout(r, ms));
  return new Promise(r => { const id = ++next; waiting.set(id, r); w.postMessage([id, ms]); });
}
