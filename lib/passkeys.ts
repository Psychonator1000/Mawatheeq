// Passkeys (owner, 23 November 2026: «can we add passkey feature in the app? so that we don't have to enter password each
// time … can't they do it through their phones as well?»): sign in with this PC's Windows Hello (PIN, fingerprint, face)
// or a phone's Face ID or fingerprint, on the phone itself or from a PC by the QR code the browser shows. The password
// still works. The «passkey» edge function checks the signature; the database keeps the public keys.
import { loadBackend } from './supabase-client';
import { sharedBackend } from './client-api';
import { adoptSession, bindDevice, passkeyRequest, sessionToken, type LocalUser } from './local-auth';

export type Passkey = { id: string; name: string; createdAt: string; lastUsed: string | null };
type Described = { type: 'public-key'; id: string; transports?: AuthenticatorTransport[] };
type CreationJSON = Omit<PublicKeyCredentialCreationOptions, 'challenge' | 'user' | 'excludeCredentials'> & { challenge: string; user: { id: string; name: string; displayName: string }; excludeCredentials?: Described[] };
type RequestJSON = Omit<PublicKeyCredentialRequestOptions, 'challenge' | 'allowCredentials'> & { challenge: string };

const b64url = (buf: ArrayBuffer | Uint8Array) => { const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf); let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64url = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4)), c => c.charCodeAt(0));

/** Whether this browser can use passkeys here (the shared site, over https or on this computer). */
export function passkeysAvailable(): boolean {
  return sharedBackend && typeof window !== 'undefined' && window.isSecureContext && typeof window.PublicKeyCredential === 'function' && !!navigator.credentials;
}

/**
 * What this device can do (owner, 24 November 2026: Windows asked for a USB security key on an office PC): `here` a
 * passkey of its own (Windows Hello, Face ID, a fingerprint), `phone` reaching a phone by QR code and Bluetooth. With
 * neither, Windows can offer only a USB security key, which the office does not use, so the app does not open it.
 */
export async function passkeyReady(): Promise<{ here: boolean; phone: boolean }> {
  if (!passkeysAvailable()) return { here: false, phone: false };
  const PKC = window.PublicKeyCredential as unknown as { getClientCapabilities?: () => Promise<Record<string, boolean>>; isUserVerifyingPlatformAuthenticatorAvailable?: () => Promise<boolean> };
  const caps = await PKC.getClientCapabilities?.().catch(() => undefined);
  const here = caps && ('passkeyPlatformAuthenticator' in caps || 'userVerifyingPlatformAuthenticator' in caps)
    ? !!(caps.passkeyPlatformAuthenticator || caps.userVerifyingPlatformAuthenticator)
    : await (PKC.isUserVerifyingPlatformAuthenticatorAvailable?.() ?? Promise.resolve(false)).catch(() => false);
  return { here, phone: !!caps?.hybridTransport };
}
/** Whether a passkey was added or used from this device (this browser), so pressing the button can work here. */
const HERE_KEY = 'mawatheeq.passkey-here.v1';
export function passkeyUsedHere(): boolean { try { return !!localStorage.getItem(HERE_KEY); } catch { return false; } }
function markUsedHere() { try { localStorage.setItem(HERE_KEY, new Date().toISOString()); } catch { /* private window */ } }

async function call<T>(action: string, data: Record<string, unknown> = {}): Promise<T> {
  const { data: result, error } = await (await loadBackend()).functions.invoke('passkey', { body: { action, ...data } });
  if (error || result?.error) {
    let message = result?.error || '';
    const ctx = (error as { context?: Response } | null)?.context;
    if (!message && ctx && typeof ctx.json === 'function') { try { message = (await ctx.json()).error || ''; } catch { /* not JSON */ } }
    throw new Error(message || 'تعذر الوصول إلى خدمة مفاتيح المرور. حاول مرة أخرى بعد قليل.');
  }
  return result as T;
}
/** What the browser says when the person closes its window or the device has no passkey: told plainly, not as a fault. */
function browserError(e: unknown): Error {
  const name = (e as DOMException)?.name;
  if (name === 'NotAllowedError' || name === 'AbortError') return Object.assign(new Error('أُلغي الطلب أو انتهت مهلته.'), { cancelled: true });
  if (name === 'InvalidStateError') return new Error('مفتاح مرور لحسابك موجود بالفعل على هذا الجهاز.');
  if (name === 'SecurityError') return new Error('لا تعمل مفاتيح المرور إلا من عنوان مواثيق نفسه.');
  return e instanceof Error ? e : new Error('تعذر استخدام مفتاح المرور.');
}

/** A name for the passkey from the device, so the list tells them apart («Windows · Chrome», «iPhone»). */
export function deviceName(ua = navigator.userAgent): string {
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'جهاز';
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  return browser && !/iPhone|iPad/.test(os) ? `${os} · ${browser}` : os;
}

/** Adds a passkey of this device (or of a phone, from the browser's choices) to the signed-in account. */
export async function addPasskey(name = deviceName()): Promise<void> {
  const o = await call<{ challengeId: string; publicKey: CreationJSON }>('register_options', { sessionToken: sessionToken() });
  const pk = o.publicKey;
  let cred: PublicKeyCredential;
  try {
    cred = await navigator.credentials.create({ publicKey: { ...pk, challenge: unb64url(pk.challenge), user: { ...pk.user, id: unb64url(pk.user.id) },
      excludeCredentials: (pk.excludeCredentials || []).map(c => ({ ...c, id: unb64url(c.id) })) } }) as PublicKeyCredential;
  } catch (e) { throw browserError(e); }
  const r = cred.response as AuthenticatorAttestationResponse;
  await call('register_finish', { sessionToken: sessionToken(), challengeId: o.challengeId, name,
    credential: { id: cred.id, response: { clientDataJSON: b64url(r.clientDataJSON), attestationObject: b64url(r.attestationObject), transports: typeof r.getTransports === 'function' ? r.getTransports() : [] } } });
  markUsedHere();
}

/** Signs in with a passkey: the browser offers this device's, a phone's by QR code, or a security key. */
export async function signInWithPasskey(): Promise<LocalUser> {
  const o = await call<{ challengeId: string; publicKey: RequestJSON }>('login_options');
  let cred: PublicKeyCredential;
  try { cred = await navigator.credentials.get({ publicKey: { ...o.publicKey, challenge: unb64url(o.publicKey.challenge), allowCredentials: [] } }) as PublicKeyCredential; }
  catch (e) { throw browserError(e); }
  const r = cred.response as AuthenticatorAssertionResponse;
  const session = await call<{ token: string; user: LocalUser }>('login_finish', { challengeId: o.challengeId,
    credential: { id: cred.id, response: { clientDataJSON: b64url(r.clientDataJSON), authenticatorData: b64url(r.authenticatorData), signature: b64url(r.signature), userHandle: r.userHandle ? b64url(r.userHandle) : '' } } });
  if (!session?.token || !session.user) throw new Error('تعذر بدء الجلسة.');
  adoptSession(session.token);
  await bindDevice();
  markUsedHere();
  return session.user;
}

export const listPasskeys = (userId = '') => passkeyRequest<Passkey[]>('list', userId ? { userId } : {});
export const removePasskey = (id: string, userId = '') => passkeyRequest<{ removed: number }>('remove', { id, ...(userId ? { userId } : {}) });
export const removeAllPasskeys = (userId: string) => passkeyRequest<{ removed: number }>('remove_all', { userId });
