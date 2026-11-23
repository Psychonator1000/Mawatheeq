// Passkeys (owner, 23 November 2026: «can we add passkey feature in the app? so that we don't have to enter password each
// time»): the checks of the «passkey» edge function, with Web APIs only (WebCrypto) so the same file runs under Deno and in
// the Node tests. The database (mawatheeq_passkey_service) keeps the keys and challenges and starts the session.
//
// Adding: the signed-in person's device makes a key pair for this site; its public key is kept with their account.
// Signing in: the device signs a one-time challenge after the person's PIN, fingerprint or face («user verification»);
// the signature, the site, the challenge and the counter are checked here before the database opens a session.

export type Rpc = (action: string, data: Record<string, unknown>) => Promise<Record<string, unknown>>;
export type Deps = { rpc: Rpc; rpId: string; origins: string[]; random?: (n: number) => Uint8Array };
type Out = { status: number; data: unknown };
type Cred = { id?: string; response?: { clientDataJSON?: string; attestationObject?: string; transports?: unknown; authenticatorData?: string; signature?: string; userHandle?: string } };
export type Body = { action?: string; sessionToken?: string; challengeId?: string; name?: string; credential?: Cred };
export const ACTIONS = ['register_options', 'register_finish', 'login_options', 'login_finish'];

// ---- Encodings ----
export function b64url(bytes: Uint8Array): string {
  let s = ''; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function unb64url(text: string): Uint8Array {
  if (typeof text !== 'string' || !/^[A-Za-z0-9_-]*$/.test(text)) throw new Error('bad encoding');
  const s = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4));
  return Uint8Array.from(s, c => c.charCodeAt(0));
}
const sha256 = async (data: Uint8Array) => new Uint8Array(await crypto.subtle.digest('SHA-256', data));
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);
const concat = (a: Uint8Array, b: Uint8Array) => { const o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
const uuidBytes = (id: string) => Uint8Array.from(id.replace(/-/g, '').match(/../g)!.map(h => parseInt(h, 16)));

// ---- The little CBOR a passkey's attestation and public key use ----
type Cbor = number | Uint8Array | string | Cbor[] | Map<Cbor, Cbor> | boolean | null;
export function cbor(bytes: Uint8Array, at = 0): [Cbor, number] {
  const first = bytes[at++], major = first >> 5, info = first & 31;
  let len = info;
  if (info === 24) len = bytes[at++];
  else if (info === 25) { len = (bytes[at] << 8) | bytes[at + 1]; at += 2; }
  else if (info === 26) { len = ((bytes[at] << 24) >>> 0) + (bytes[at + 1] << 16) + (bytes[at + 2] << 8) + bytes[at + 3]; at += 4; }
  else if (info > 26) throw new Error('unsupported CBOR');
  if (major === 0) return [len, at];
  if (major === 1) return [-1 - len, at];
  if (major === 2) { if (at + len > bytes.length) throw new Error('short CBOR'); return [bytes.slice(at, at + len), at + len]; }
  if (major === 3) { if (at + len > bytes.length) throw new Error('short CBOR'); return [new TextDecoder().decode(bytes.slice(at, at + len)), at + len]; }
  if (major === 4) { const out: Cbor[] = []; for (let i = 0; i < len; i++) { const [v, n] = cbor(bytes, at); out.push(v); at = n; } return [out, at]; }
  if (major === 5) { const out = new Map<Cbor, Cbor>(); for (let i = 0; i < len; i++) { const [k, n] = cbor(bytes, at); const [v, m] = cbor(bytes, n); out.set(k, v); at = m; } return [out, at]; }
  if (major === 7) return [info === 20 ? false : info === 21 ? true : null, at];
  throw new Error('unsupported CBOR');
}

// ---- Authenticator data and keys ----
export type AuthData = { rpIdHash: Uint8Array; up: boolean; uv: boolean; counter: number; credentialId?: Uint8Array; key?: Map<Cbor, Cbor> };
export function authData(bytes: Uint8Array): AuthData {
  if (bytes.length < 37) throw new Error('short authenticator data');
  const flags = bytes[32], counter = ((bytes[33] << 24) >>> 0) + (bytes[34] << 16) + (bytes[35] << 8) + bytes[36];
  const out: AuthData = { rpIdHash: bytes.slice(0, 32), up: !!(flags & 1), uv: !!(flags & 4), counter };
  if (flags & 64) {
    const len = (bytes[53] << 8) | bytes[54];
    out.credentialId = bytes.slice(55, 55 + len);
    const [key] = cbor(bytes, 55 + len);
    if (!(key instanceof Map)) throw new Error('bad key');
    out.key = key;
  }
  return out;
}
/** A COSE public key as a JWK: ES256 (phones, most security keys) or RS256 (Windows Hello). */
export function coseToJwk(key: Map<Cbor, Cbor>): { alg: -7 | -257; jwk: JsonWebKey } {
  const kty = key.get(1), alg = key.get(3);
  if (kty === 2 && alg === -7 && key.get(-1) === 1) {
    const x = key.get(-2), y = key.get(-3);
    if (!(x instanceof Uint8Array) || !(y instanceof Uint8Array) || x.length !== 32 || y.length !== 32) throw new Error('bad EC key');
    return { alg: -7, jwk: { kty: 'EC', crv: 'P-256', x: b64url(x), y: b64url(y) } };
  }
  if (kty === 3 && alg === -257) {
    const n = key.get(-1), e = key.get(-2);
    if (!(n instanceof Uint8Array) || !(e instanceof Uint8Array) || n.length < 256) throw new Error('bad RSA key');
    return { alg: -257, jwk: { kty: 'RSA', n: b64url(n), e: b64url(e) } };
  }
  throw new Error('unsupported key');
}
/** An ECDSA signature from DER (as authenticators send it) to the raw r‖s WebCrypto checks. */
export function derToRaw(der: Uint8Array): Uint8Array {
  let at = 0;
  if (der[at++] !== 0x30) throw new Error('bad signature');
  if (der[at] & 0x80) at += 1 + (der[at] & 0x7f); else at++;
  const part = () => {
    if (der[at++] !== 0x02) throw new Error('bad signature');
    const len = der[at++]; let v = der.slice(at, at + len); at += len;
    while (v.length > 32 && v[0] === 0) v = v.slice(1);
    if (v.length > 32) throw new Error('bad signature');
    const out = new Uint8Array(32); out.set(v, 32 - v.length); return out;
  };
  return concat(part(), part());
}
export async function verifySignature(alg: number, jwk: JsonWebKey, signature: Uint8Array, data: Uint8Array): Promise<boolean> {
  if (alg === -7) {
    const key = await crypto.subtle.importKey('jwk', { ...jwk, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, derToRaw(signature), data);
  }
  if (alg === -257) {
    const key = await crypto.subtle.importKey('jwk', { ...jwk, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    return crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, data);
  }
  return false;
}

// ---- The steps ----
const bad = (error: string, status = 400): Out => ({ status, data: { error } });
const NOT_VERIFIED = 'تعذر التحقق من مفتاح المرور. أعد المحاولة أو سجل الدخول بكلمة المرور.';
async function checkClient(deps: Deps, clientDataJSON: string | undefined, type: string, challenge: string) {
  const client = JSON.parse(new TextDecoder().decode(unb64url(clientDataJSON || '')));
  return client?.type === type && client.challenge === challenge && deps.origins.includes(client.origin);
}
async function newChallenge(deps: Deps, kind: 'register' | 'login', userId = '') {
  const challenge = b64url((deps.random || (n => crypto.getRandomValues(new Uint8Array(n))))(32));
  const saved = await deps.rpc('challenge_save', { challenge, kind, userId });
  return { challengeId: String(saved.id), challenge };
}

export async function handle(deps: Deps, body: Body): Promise<Out> {
  try {
    if (body.action === 'register_options') {
      const account = await deps.rpc('account', { token: body.sessionToken });
      const { challengeId, challenge } = await newChallenge(deps, 'register', String(account.id));
      return { status: 200, data: { challengeId, publicKey: {
        rp: { id: deps.rpId, name: 'مواثيق' },
        user: { id: b64url(uuidBytes(String(account.id))), name: String(account.username), displayName: String(account.displayName) },
        challenge, timeout: 180000, attestation: 'none',
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
        excludeCredentials: (account.credentials as { id: string; transports: string[] }[]).map(c => ({ type: 'public-key', id: c.id, transports: c.transports })),
      } } };
    }
    if (body.action === 'register_finish') {
      const account = await deps.rpc('account', { token: body.sessionToken });
      const taken = await deps.rpc('challenge_take', { id: body.challengeId, kind: 'register' });
      if (!taken.challenge || taken.userId !== account.id) return bad('انتهت مهلة الإضافة. أعد المحاولة.');
      const c: Cred = body.credential || {};
      if (!(await checkClient(deps, c.response?.clientDataJSON, 'webauthn.create', String(taken.challenge)))) return bad(NOT_VERIFIED);
      const [attestation] = cbor(unb64url(c.response?.attestationObject || ''));
      if (!(attestation instanceof Map) || !(attestation.get('authData') instanceof Uint8Array)) return bad(NOT_VERIFIED);
      const data = authData(attestation.get('authData') as Uint8Array);
      if (!same(data.rpIdHash, await sha256(new TextEncoder().encode(deps.rpId))) || !data.up || !data.uv || !data.credentialId || !data.key) return bad(NOT_VERIFIED);
      if (b64url(data.credentialId) !== c.id) return bad(NOT_VERIFIED);
      const { alg, jwk } = coseToJwk(data.key);
      await deps.rpc('add', { token: body.sessionToken, userId: account.id, id: c.id, publicKey: jwk, alg, counter: data.counter,
        transports: Array.isArray(c.response?.transports) ? c.response.transports.filter((t: unknown) => typeof t === 'string') : [], name: String(body.name || '').slice(0, 80) });
      return { status: 200, data: { id: c.id } };
    }
    if (body.action === 'login_options') {
      const { challengeId, challenge } = await newChallenge(deps, 'login');
      return { status: 200, data: { challengeId, publicKey: { challenge, rpId: deps.rpId, timeout: 180000, userVerification: 'required', allowCredentials: [] } } };
    }
    if (body.action === 'login_finish') {
      const taken = await deps.rpc('challenge_take', { id: body.challengeId, kind: 'login' });
      if (!taken.challenge) return bad('انتهت مهلة الدخول. أعد المحاولة.');
      const c: Cred = body.credential || {};
      const key = await deps.rpc('get', { id: String(c.id || '') });
      if (!key.id) return bad('مفتاح المرور هذا غير مسجل في مواثيق، أو حُذف. سجل الدخول بكلمة المرور ثم أضفه من جديد.');
      if (!(await checkClient(deps, c.response?.clientDataJSON, 'webauthn.get', String(taken.challenge)))) return bad(NOT_VERIFIED);
      const raw = unb64url(c.response?.authenticatorData || ''), data = authData(raw);
      if (!same(data.rpIdHash, await sha256(new TextEncoder().encode(deps.rpId))) || !data.up || !data.uv) return bad(NOT_VERIFIED);
      if (c.response?.userHandle && b64url(uuidBytes(String(key.userId))) !== c.response.userHandle) return bad(NOT_VERIFIED);
      const signed = concat(raw, await sha256(unb64url(c.response?.clientDataJSON || '')));
      if (!(await verifySignature(Number(key.alg), key.publicKey as JsonWebKey, unb64url(c.response?.signature || ''), signed))) return bad(NOT_VERIFIED);
      const session = await deps.rpc('login', { id: key.id, counter: data.counter });
      if (session.error) return bad(String(session.error));
      return { status: 200, data: session };
    }
    return bad('إجراء غير معروف.');
  } catch (e) {
    const err = e as { code?: string; message?: string; db?: boolean };
    if (err.code === '28000') return bad(err.message || 'انتهت الجلسة. سجل الدخول مجدداً.', 401);
    if (err.db) return bad(err.message || NOT_VERIFIED);
    return bad(NOT_VERIFIED);
  }
}
