import { liveTopicOf, pingLive } from './live';
import { checkConfig, loadBackend, rpc } from './supabase-client';
import { clearBoot } from './boot-cache';

export type LocalUser = { id: string; username: string; role: 'owner' | 'editor'; mustChangePassword: boolean };
const storageKey = 'mawatheeq.local-session.v1';
// While the owner works inside a staff account, the owner's own session waits here to be restored.
const ownerKey = 'mawatheeq.owner-session.v1';
// The owner's place while looking through a staff account, and the remembered workspace (lib/departments' key).
const ownerPlaceKey = 'mawatheeq.owner-place.v1', workspaceKey = 'mawatheeq.workspace.v1';
export const sessionEvent = 'mawatheeq-session-changed';
let token = '';

/** A session is kept on this browser (it may still have ended on the server). */
export const hasSession = () => { try { return !!(token || localStorage.getItem(storageKey)); } catch { return !!token; } };
function announce() { window.dispatchEvent(new Event(sessionEvent)); }
function saveToken(value: string) {
  token = value;
  if (!value) { device = null; deviceNow = null; }
  if (value) localStorage.setItem(storageKey, value); else { localStorage.removeItem(storageKey); clearBoot(); try { sessionStorage.removeItem('mawatheeq.assistant-law.v1'); } catch { /* private window */ } }
  announce();
}
export async function sessionRequest<T = unknown>(endpoint: string, action: string, data: Record<string, unknown> = {}): Promise<T> {
  const current = token || localStorage.getItem(storageKey) || '';
  if (!current) throw new Error('يرجى تسجيل الدخول أولاً.');
  const { data: result, error } = await rpc(endpoint, { p_token: current, p_action: action, p_data: data });
  if (error) {
    if (error.code === '28000' && current === (localStorage.getItem(storageKey) || '')) saveToken('');
    throw Object.assign(new Error(error.message), { code: error.code });
  }
  const topic = liveTopicOf(endpoint, action, data);
  if (topic) pingLive(topic);
  return result as T;
}
export const localRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_local_request', action, data);
export const clientRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_client_request', action, data);
export const officeRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_office_request', action, data);
export const attendanceRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_attendance_request', action, data);
export const commentRequest =<T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_comment_request', action, data);
export const chatRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_chat_request', action, data);
export const caseFileRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_case_file_request', action, data);
export const departmentRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_department_request', action, data);
export const connectionRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_connection_request', action, data);
export const caseDeleteRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_case_delete_request', action, data);
export const contractRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_contract_request', action, data);
export const announcementRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_announcement_request', action, data);
export const dailyRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_daily_request', action, data);
/** Raised for the books screens: a request sent for approval instead of posted, or a client taken over their credit limit. */
export const BOOKS_NOTICE = 'mawatheeq-books-notice';
export type BooksNotice = { kind: 'pending' | 'credit'; message: string };
export async function booksRequest<T = unknown>(action: string, data: Record<string, unknown> = {}): Promise<T> {
  const result = await sessionRequest<T>('mawatheeq_books_request', action, data);
  const o = result as { pendingApproval?: boolean; message?: string; creditWarning?: string } | null;
  if (o && typeof o === 'object' && !Array.isArray(o)) {
    if (o.creditWarning) dispatchEvent(new CustomEvent<BooksNotice>(BOOKS_NOTICE, { detail: { kind: 'credit', message: o.creditWarning } }));
    // Over the person's limit nothing was posted: the screen keeps the document as it was, and is told so once.
    if (o.pendingApproval) {
      const message = o.message || 'أُرسل للاعتماد ولم يُرحّل بعد.';
      dispatchEvent(new CustomEvent<BooksNotice>(BOOKS_NOTICE, { detail: { kind: 'pending', message } }));
      throw Object.assign(new Error(message), { handled: true });
    }
  }
  return result;
}
/** The current session token, for edge functions that check it in the database themselves. */
export const sessionToken = () => token || localStorage.getItem(storageKey) || '';
/** «الملفات» from another branch: the office computers that answer, and questions to them (lib/file-room.ts remoteStore). */
/** «المساعد»: the person's conversation, a question with what they may see, its answer (components/assistant.tsx). */
export const activityRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_activity_request', action, data);
export const receptionRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_reception_request', action, data);
export const consultationRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_consultation_request', action, data);
/** The accountant's additions: contracts and payments, staff affairs, cheques, the trees, attachments, search. */
export const financeRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_finance_request', action, data);
export const assistantRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_assistant_request', action, data);
export const filesRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_files_request', action, data);
/** Each person's look of the app, kept with their account (owner, 17 November 2026). */
export const appearanceRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_appearance_request', action, data);
/** «الطلبات»: what anyone asks of the office's support, and the queue for those with the tickets power (owner, 17 November 2026). */
export const ticketRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_ticket_request', action, data);
export const workFileRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_work_file_request', action, data);
/** «تحضير الملفات»: a case's papers, their approval and review, the printers' list and the advisors' handovers. */
export const paperRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_paper_request', action, data);
export const mailRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_mail_request', action, data);
/**
 * Full access only from the office (owner, 10 December 2026): this browser's own key, made once and kept here, tells the
 * server which device the session is on. An employee's first computer at the office becomes his main one; on any other
 * device, or away from the office, his permissions for outside the office apply (the server decides, on every request).
 */
export type DeviceStatus = { status: 'main' | 'other' | 'retired' | 'none'; away: boolean; enforced: boolean; full: boolean; requested: boolean; office: string | null; mobile?: boolean };
export const deviceEvent = 'mawatheeq-device-status';
export const deviceRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_device_request', action, data);
const deviceKeyName = 'mawatheeq.device.v1';
let device: { token: string; at: number; status: Promise<DeviceStatus | null> } | null = null, deviceNow: DeviceStatus | null = null;
function deviceKey(): string {
  let key = localStorage.getItem(deviceKeyName) || '';
  if (!/^[a-f0-9]{64}$/.test(key)) {
    key = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(deviceKeyName, key);
  }
  return key;
}
/** What the device shows in employee setup: its system and browser, read from the browser itself. */
/** A phone's make from its model code, as Android browsers give it («SM-S918B» → Samsung). */
export function phoneMake(model: string): string {
  const m = model.trim();
  if (!m || /^K$/i.test(m)) return '';
  const makes: [RegExp, string][] = [[/^(SM-|GT-|SAMSUNG|Galaxy)/i, 'Samsung'], [/^Pixel/i, 'Google'], [/^(Redmi|POCO|Mi |MI |M2\d|2\d{3}[A-Z0-9]{4,})/, 'Xiaomi'],
    [/^(CPH|OPPO)/i, 'OPPO'], [/^RMX/i, 'realme'], [/^(HUAWEI|ELS-|ANA-|NOH-|VOG-|LYA-)/i, 'Huawei'], [/^(HONOR|Honor)/, 'Honor'],
    [/^(V2\d{3}|vivo)/i, 'vivo'], [/^(moto|Moto|XT\d)/, 'Motorola'], [/^(LM-|LG)/, 'LG'], [/^(Nokia|TA-)/i, 'Nokia'], [/^(ONEPLUS|OnePlus|[A-Z]{2}\d{4}$)/, 'OnePlus'],
    [/^(Infinix|X6\d{2})/i, 'Infinix'], [/^(TECNO)/i, 'Tecno']];
  const make = makes.find(([re]) => re.test(m))?.[1] || '';
  return make && !m.toLowerCase().startsWith(make.toLowerCase()) ? `${make} ${m}` : m;
}
/** What this device is, as its browser can tell: the phone's make and model on Android (asked of the browser where it
 * answers, at most a second), «iPhone» or «iPad» on Apple's (they never give the model), the system on a computer. */
async function deviceLabel(): Promise<{ label: string; mobile: boolean }> {
  const ua = navigator.userAgent;
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  let system = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(ua) ? 'Android'
    : /Windows/.test(ua) ? 'Windows' : /Macintosh/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : 'جهاز';
  if (system === 'Android') {
    let model = /Android[^;)]*;\s*([^;)]+?)(?:\s+Build\/[^;)]*)?\)/.exec(ua)?.[1] || '';
    const hints = (navigator as Navigator & { userAgentData?: { getHighEntropyValues?: (h: string[]) => Promise<{ model?: string }> } }).userAgentData;
    if (hints?.getHighEntropyValues) {
      try {
        const v = await Promise.race([hints.getHighEntropyValues(['model']), new Promise<null>(r => setTimeout(() => r(null), 1000))]);
        if (v?.model) model = v.model;
      } catch { /* the browser keeps it to itself */ }
    }
    const named = phoneMake(model);
    if (named) system = named;
  }
  const browser = /SamsungBrowser\//.test(ua) ? 'Samsung Internet' : /Edg[A]?\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\/|FxiOS/.test(ua) ? 'Firefox'
    : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  return { label: [system, browser].filter(Boolean).join(' · ').slice(0, 120), mobile };
}
function showDevice(status: DeviceStatus | null) { deviceNow = status; window.dispatchEvent(new Event(deviceEvent)); }
export const deviceStatus = () => deviceNow;
/** Ties the session to this browser's device, once a session. Never stops the sign-in: without it the session is limited. */
export function bindDevice(): Promise<DeviceStatus | null> {
  const current = token || localStorage.getItem(storageKey) || '';
  if (!current || isSwitchedSession()) return Promise.resolve(null);
  if (device?.token === current) {
    // Seen again (every return to the page): where the device is now, at most once a minute.
    if (Date.now() - device.at > 60000) { device.at = Date.now(); deviceRequest<DeviceStatus>('status').then(showDevice, () => undefined); }
    return device.status;
  }
  const status = deviceLabel().then(about => deviceRequest<DeviceStatus>('bind', { key: deviceKey(), ...about })).then(s => { showDevice(s); return s; }, () => { if (device?.token === current) device = null; return null; });
  device = { token: current, at: Date.now(), status };
  return status;
}
/** Asks an admin to make this device the employee's main one. */
export async function requestMainDevice(): Promise<void> { showDevice(await deviceRequest<DeviceStatus>('request')); }
export async function restoreSession(): Promise<LocalUser | null> {
  await checkConfig();
  token = localStorage.getItem(storageKey) || '';
  if (!token) return null;
  await bindDevice();
  try { return await localRequest<LocalUser>('session'); }
  catch (error) { if (!token) return null; throw error; }
}
/** A session started another way than the password (a passkey: lib/passkeys.ts), kept as the password's is. */
export function adoptSession(newToken: string) { saveToken(newToken); }
/** Each person's passkeys, and anyone's for those with the staff power. */
export const passkeyRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_passkey_request', action, data);
export async function signIn(username: string, password: string): Promise<LocalUser> {
  const { data, error } = await rpc<{ token?: string; user?: LocalUser; error?: string }>('mawatheeq_local_login', { p_username: username.trim(), p_password: password });
  if (error || data?.error) throw new Error(data?.error || error?.message || 'تعذر تسجيل الدخول.');
  if (!data?.token || !data?.user) throw new Error('تعذر بدء الجلسة.');
  saveToken(data.token);
  await bindDevice();
  return data.user as LocalUser;
}
export async function signOut(): Promise<void> {
  if (isSwitchedSession()) return returnToOwner();
  try { if (token || localStorage.getItem(storageKey)) await localRequest('logout'); }
  finally { saveToken(''); }
}
export function isSwitchedSession(): boolean {
  try { return !!localStorage.getItem(ownerKey); } catch { return false; }
}
/** Owner only: open a staff account without its password. The owner's session is kept to return to. */
export async function switchToUser(id: string): Promise<LocalUser> {
  const owner = token || localStorage.getItem(storageKey) || '';
  const result = await officeRequest<{ token: string; user: LocalUser }>('switch_user', { id });
  localStorage.setItem(ownerKey, owner);
  // Where the owner was (the workspace, «فريق المكتب» usually, and the page), to come back to it on «العودة إلى حسابي».
  try { localStorage.setItem(ownerPlaceKey, JSON.stringify({ workspace: sessionStorage.getItem(workspaceKey) || '', hash: location.hash })); sessionStorage.removeItem(workspaceKey); } catch { /* Back to the chooser instead. */ }
  // The account opens on its own first page, not on the owner's.
  history.replaceState(null, '', location.pathname + location.search);
  saveToken(result.token);
  return result.user;
}
/** Ends the staff session opened by the owner and restores the owner's own session. */
export async function returnToOwner(): Promise<void> {
  const owner = localStorage.getItem(ownerKey) || '';
  try { await localRequest('logout'); } catch { /* The switched session also expires on its own. */ }
  localStorage.removeItem(ownerKey);
  try {
    const place = JSON.parse(localStorage.getItem(ownerPlaceKey) || 'null') as { workspace?: string; hash?: string } | null;
    localStorage.removeItem(ownerPlaceKey);
    if (place?.workspace) sessionStorage.setItem(workspaceKey, place.workspace); else sessionStorage.removeItem(workspaceKey);
    if (place && place.hash !== location.hash) history.replaceState(null, '', location.pathname + location.search + (place.hash || ''));
  } catch { /* The owner's own start page instead. */ }
  saveToken(owner);
}
export async function changePassword(currentPassword: string, newPassword: string): Promise<LocalUser> {
  return localRequest<LocalUser>('password', { currentPassword, newPassword });
}
export async function fileRequest(action: 'upload' | 'download' | 'cleanup' | 'chat_upload' | 'chat_download' | 'case_upload' | 'case_download' | 'case_delete' | 'ticket_upload' | 'ticket_download' | 'finance_upload' | 'finance_download' | 'finance_delete' | 'work_upload' | 'work_download' | 'work_delete', data: Record<string, unknown>) {
  const current = token || localStorage.getItem(storageKey) || '';
  const { data: result, error } = await (await loadBackend()).functions.invoke('local-files', { body: { action, sessionToken: current, ...data } });
  if (error || result?.error) throw new Error(result?.error || 'تعذر الوصول إلى ملف PDF.');
  return result as { path: string; token?: string; url?: string };
}
