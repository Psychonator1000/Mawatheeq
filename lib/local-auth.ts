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

function announce() { window.dispatchEvent(new Event(sessionEvent)); }
function saveToken(value: string) {
  token = value;
  if (value) localStorage.setItem(storageKey, value); else { localStorage.removeItem(storageKey); clearBoot(); }
  announce();
}
async function sessionRequest<T = unknown>(endpoint: string, action: string, data: Record<string, unknown> = {}): Promise<T> {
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
/** The accountant's additions: contracts and payments, staff affairs, cheques, the trees, attachments, search. */
export const financeRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_finance_request', action, data);
export const assistantRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_assistant_request', action, data);
export const filesRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_files_request', action, data);
/** Each person's look of the app, kept with their account (owner, 17 November 2026). */
export const appearanceRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_appearance_request', action, data);
/** «الطلبات»: what anyone asks of the office's support, and the queue for those with the tickets power (owner, 17 November 2026). */
export const ticketRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_ticket_request', action, data);
/** «تحضير الملفات»: a case's papers, their approval and review, the printers' list and the advisors' handovers. */
export const paperRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_paper_request', action, data);
export const mailRequest = <T = unknown>(action: string, data: Record<string, unknown> = {}) => sessionRequest<T>('mawatheeq_mail_request', action, data);
export async function restoreSession(): Promise<LocalUser | null> {
  await checkConfig();
  token = localStorage.getItem(storageKey) || '';
  if (!token) return null;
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
export async function fileRequest(action: 'upload' | 'download' | 'cleanup' | 'chat_upload' | 'chat_download' | 'case_upload' | 'case_download' | 'case_delete' | 'ticket_upload' | 'ticket_download' | 'finance_upload' | 'finance_download' | 'finance_delete', data: Record<string, unknown>) {
  const current = token || localStorage.getItem(storageKey) || '';
  const { data: result, error } = await (await loadBackend()).functions.invoke('local-files', { body: { action, sessionToken: current, ...data } });
  if (error || result?.error) throw new Error(result?.error || 'تعذر الوصول إلى ملف PDF.');
  return result as { path: string; token?: string; url?: string };
}
