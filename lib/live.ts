import type { RealtimeChannel } from '@supabase/supabase-js';
import { loadBackend } from './supabase-client';

/**
 * Live updates: after a change other people should see (a chat message, a file asked for, sent, received or
 * returned, a mention), the app sends one short ping on a shared office channel. Every open copy of the app that
 * hears it refreshes that part at once, fetching through its own permissions; the ping carries only which part
 * changed, never the content. The timed checks stay as the fallback when the channel is unavailable.
 */
export type LiveTopic = 'chat' | 'paper' | 'comments' | 'cases' | 'office' | 'tickets' | 'collections' | 'announcements';
export const LIVE_EVENT: Record<LiveTopic, string> = { chat: 'mawatheeq-live-chat', paper: 'mawatheeq-paper-files', comments: 'mawatheeq-live-comments', cases: 'mawatheeq-live-cases', office: 'mawatheeq-live-office', tickets: 'mawatheeq-tickets', collections: 'mawatheeq-live-collections', announcements: 'mawatheeq-live-announcements' };

let channel: RealtimeChannel | null = null, ready = false;
const queued = new Set<LiveTopic>();
let starting = false;

export async function startLive() {
  // Automated test browsers run against a stand-in backend, and the office server has no live channel: both keep the timed checks only.
  if (channel || starting || navigator.webdriver) return;
  starting = true;
  // The channel (and the library behind it) waits until the opened page has settled: it only speeds up news of a
  // colleague's change, which the timed checks also bring.
  await new Promise<void>(go => typeof requestIdleCallback === 'function' ? requestIdleCallback(() => go(), { timeout: 4000 }) : setTimeout(go, 1500));
  try {
    const client = await loadBackend();
    if (!/\.supabase\.co$/.test(new URL(String((client as unknown as { supabaseUrl: unknown }).supabaseUrl)).hostname)) return;
    channel = client.channel('mawatheeq-office', { config: { broadcast: { self: false } } });
    channel.on('broadcast', { event: 'changed' }, ({ payload }) => {
      const topic = (payload as { topic?: LiveTopic })?.topic;
      if (topic && topic in LIVE_EVENT) dispatchEvent(new Event(LIVE_EVENT[topic]));
    }).subscribe(status => {
      ready = status === 'SUBSCRIBED';
      if (ready) { for (const t of queued) void send(t); queued.clear(); }
    });
  } catch { channel = null; } finally { starting = false; }
}

async function send(topic: LiveTopic) {
  try { await channel?.send({ type: 'broadcast', event: 'changed', payload: { topic } }); } catch { /* the timed checks still catch up */ }
}

/**
 * How long to wait before the next timed check. While the live channel is connected, changes arrive by ping and the
 * timed check is only a safety net, so it runs rarely; without the channel (the office server, test browsers) the
 * shorter interval keeps things current. A window nobody has used for ten minutes skips its checks until someone
 * comes back to it, which spares the database the work of copies left open on idle screens.
 */
export function pollEvery(fallbackMs: number, liveMs: number) { return ready ? liveMs : fallbackMs; }
const IDLE_MS = 10 * 60 * 1000;
let lastInput = Date.now();
export const userIdle = () => Date.now() - lastInput > IDLE_MS;
if (typeof window !== 'undefined') {
  const seen = () => {
    const wasIdle = userIdle(); lastInput = Date.now();
    // Coming back to an idle window catches up at once, the same way returning to the window does.
    if (wasIdle) window.dispatchEvent(new Event('focus'));
  };
  for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart']) window.addEventListener(type, seen, { passive: true, capture: true });
  let moved = 0;
  window.addEventListener('pointermove', () => { const now = Date.now(); if (now - moved > 5000) { moved = now; seen(); } }, { passive: true });
}

/** Tell everyone else that this part changed; this copy refreshes itself too. */
export function pingLive(topic: LiveTopic) {
  dispatchEvent(new Event(LIVE_EVENT[topic]));
  if (!channel) return;
  if (ready) void send(topic); else queued.add(topic);
}

export { liveTopicOf } from './live-topics.ts';

/**
 * Runs `fn` once a little after news of `topic` stops arriving (a batch of saves reads the records once, not once per
 * save). Returns the way to stop listening.
 */
export function onLiveSettled(topic: LiveTopic, fn: () => void, waitMs = 2500) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const hear = () => { clearTimeout(timer); timer = setTimeout(fn, waitMs); };
  addEventListener(LIVE_EVENT[topic], hear);
  return () => { clearTimeout(timer); removeEventListener(LIVE_EVENT[topic], hear); };
}
