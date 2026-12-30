// Alerts to a phone while the app is closed: the message is sealed for that phone alone (RFC 8291, aes128gcm) and signed as
// coming from this office (RFC 8292). Nothing here needs a library or an account with anyone: every browser's own push
// service takes such a message free of charge. The database decides what is sent and to whom.
export type Device = { endpoint: string; p256dh: string; auth: string };
export type Message = { id: number; title: string; body: string; view: string; tag: string };
export type Keys = { publicKey: string; privateKey: JsonWebKey };

const text = new TextEncoder();
export const toBase64Url = (b: Uint8Array) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export const fromBase64Url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const join = (...parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
const CURVE = { name: 'ECDH', namedCurve: 'P-256' }, SIGN = { name: 'ECDSA', namedCurve: 'P-256' };

async function derive(secret: Uint8Array, salt: Uint8Array, info: Uint8Array, length: number) {
  const key = await crypto.subtle.importKey('raw', secret as BufferSource, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: salt as BufferSource, info: info as BufferSource }, key, length * 8));
}

/** The message as only that phone can read it. `own` and `salt` are new for every message; the test gives the standard's. */
export async function seal(device: Pick<Device, 'p256dh' | 'auth'>, message: string, own?: CryptoKeyPair, salt = crypto.getRandomValues(new Uint8Array(16))): Promise<Uint8Array> {
  const theirs = fromBase64Url(device.p256dh), secret = fromBase64Url(device.auth);
  if (theirs.length !== 65 || secret.length !== 16) throw new Error('bad device keys');
  own ??= await crypto.subtle.generateKey(CURVE, true, ['deriveBits']) as CryptoKeyPair;
  const mine = new Uint8Array(await crypto.subtle.exportKey('raw', own.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', theirs as BufferSource, CURVE, false, []) }, own.privateKey, 256));
  const ikm = await derive(shared, secret, join(text.encode('WebPush: info\0'), theirs, mine), 32);
  const key = await derive(ikm, salt, text.encode('Content-Encoding: aes128gcm\0'), 16), nonce = await derive(ikm, salt, text.encode('Content-Encoding: nonce\0'), 12);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce as BufferSource }, await crypto.subtle.importKey('raw', key as BufferSource, 'AES-GCM', false, ['encrypt']), join(text.encode(message), new Uint8Array([2])) as BufferSource));
  return join(salt, new Uint8Array([0, 0, 16, 0, mine.length]), mine, body);
}

/** The office's own pair, made once and kept in the database. */
export async function makeKeys(): Promise<Keys> {
  const pair = await crypto.subtle.generateKey(SIGN, true, ['sign', 'verify']) as CryptoKeyPair;
  return { publicKey: toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))), privateKey: await crypto.subtle.exportKey('jwk', pair.privateKey) };
}
/** The signature a push service asks for, good for half a day at that service alone. */
export async function signature(endpoint: string, keys: Keys, contact: string, now = Date.now()): Promise<string> {
  const part = (o: unknown) => toBase64Url(text.encode(JSON.stringify(o)));
  const said = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 43200, sub: contact });
  const key = await crypto.subtle.importKey('jwk', keys.privateKey, SIGN, false, ['sign']);
  const sign = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, text.encode(said)));
  return `vapid t=${said}.${toBase64Url(sign)}, k=${keys.publicKey}`;
}

// Only the browsers' own push services are ever written to, whatever address a device was saved with.
const SERVICES = /^(fcm\.googleapis\.com|jmt17\.google\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|web\.push\.apple\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/;
export const knownService = (endpoint: string) => { try { const u = new URL(endpoint); return u.protocol === 'https:' && !u.port && SERVICES.test(u.hostname); } catch { return false; } };

export type Outcome = 'sent' | 'gone' | 'failed';
/** One message to one phone. «gone»: that phone turned the alerts off or removed the app, and is forgotten. */
export async function deliver(device: Device, message: Message, keys: Keys, contact: string, send: typeof fetch = fetch): Promise<Outcome> {
  if (!knownService(device.endpoint)) return 'gone';
  try {
    const body = await seal(device, JSON.stringify({ title: message.title, body: message.body, view: message.view, tag: message.tag }));
    const res = await send(device.endpoint, { method: 'POST', body: body as BodyInit, signal: AbortSignal.timeout(15000), headers: { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '43200', Urgency: 'high', Authorization: await signature(device.endpoint, keys, contact) } });
    await res.body?.cancel().catch(() => undefined);
    return res.ok ? 'sent' : res.status === 404 || res.status === 410 ? 'gone' : 'failed';
  } catch { return 'failed'; }
}

type Waiting = Message & Pick<Device, 'endpoint' | 'p256dh' | 'auth'>;
type Rpc = (action: string, data: Record<string, unknown>) => Promise<Record<string, unknown>>;
/** One round: what waits is taken from the database, sent a few at a time, and what became of each is written back. */
export async function round(rpc: Rpc, secret: string, contact: string, send: typeof fetch = fetch): Promise<Record<Outcome, number>> {
  const due = await rpc('take', { secret }) as { keys?: Keys | null; messages?: Waiting[] };
  const keys = due.keys || (await rpc('keys', { secret, keys: await makeKeys() })).keys as Keys, all = due.messages || [], out: Record<Outcome, number[]> = { sent: [], gone: [], failed: [] };
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(6, all.length) }, async () => { while (next < all.length) { const m = all[next++]; out[await deliver(m, m, keys, contact, send)].push(m.id); } }));
  // What failed stays in the box, and is tried again in a minute, three times in all.
  if (all.length) await rpc('done', { secret, sent: out.sent, gone: out.gone });
  return { sent: out.sent.length, gone: out.gone.length, failed: out.failed.length };
}
