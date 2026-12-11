import { activityRequest } from './local-auth';
import { sharedBackend } from './client-api';

/**
 * «سجل النشاط» (owner, 11 December 2026): what the app tells the server as it is used: each section and case opened,
 * each print and each file exported. Sent a few at a time; a failure is never in anyone's way. Sign-ins, sign-outs
 * and files downloaded are written by the server itself.
 */
export type ActivityEvent = { kind: 'section'; section: string } | { kind: 'case'; caseId: string } | { kind: 'print' | 'export'; title: string };

const queue: ActivityEvent[] = [];
let timer: ReturnType<typeof setTimeout> | undefined, last = '';

export function track(event: ActivityEvent) {
  if (typeof window === 'undefined' || !sharedBackend) return;
  // The same thing twice in a row is one visit (a screen drawn again, a case reopened from its own page).
  const key = JSON.stringify(event);
  if (key === last && event.kind !== 'print' && event.kind !== 'export') return;
  last = key;
  queue.push(event);
  if (queue.length >= 20) void flushActivity();
  else if (!timer) timer = setTimeout(() => void flushActivity(), 4000);
}

export async function flushActivity() {
  if (timer) clearTimeout(timer);
  timer = undefined;
  const events = queue.splice(0, 50);
  if (!events.length) return;
  try { await activityRequest('log', { events }); } catch { /* signed out, offline or an older server: nothing to do */ }
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => void flushActivity());
  // Printed pages (lib/print.ts printHtml) say so with their title.
  window.addEventListener('mawatheeq:print', e => track({ kind: 'print', title: String((e as CustomEvent).detail || '') }));
}
