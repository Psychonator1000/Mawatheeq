// «الطلبات» (owner, 17 November 2026): anything asked of the office's support (the app, the computers, an errand), kept in
// one queue. Everyone sees their own requests and the answers; those holding the tickets power see the whole queue.
// Each request carries where it was asked from (page, screen, the last error the app showed) so it can be acted on.
import { toast } from 'sonner';
import { fileRequest, ticketRequest } from './local-auth';
import { loadBackend } from './supabase-client';

export type TicketKind = 'app' | 'it' | 'errand' | 'other';
export type TicketStatus = 'new' | 'doing' | 'done' | 'declined';
export const TICKET_KINDS: Record<TicketKind, string> = { app: 'البرنامج', it: 'الأجهزة والشبكة', errand: 'مهمة', other: 'أخرى' };
export const TICKET_STATUSES: Record<TicketStatus, string> = { new: 'جديد', doing: 'قيد العمل', done: 'تم', declined: 'مرفوض' };
export const STATUS_TONE: Record<TicketStatus, string> = { new: 'amber', doing: 'wine', done: 'green', declined: 'faded' };

export type Ticket = {
  id: number; kind: TicketKind; body: string; urgent: boolean; status: TicketStatus; createdAt: string; updatedAt: string; closedAt: string | null;
  mine: boolean; by: { id: string; name: string }; handledBy: string | null; page: string; notes: number; files: number; unread: boolean;
};
export type TicketNote = { id: number; kind: 'note' | 'status'; body: string; status: TicketStatus | null; at: string; by: string; mine: boolean };
export type TicketFile = { path: string; name: string; size: number; mime: string };
export type TicketFull = Ticket & { context: TicketContext; thread: TicketNote[]; attachments: TicketFile[] };
export type TicketSummary = { admin: boolean; unread: number; open: number; stamp: string | null };
export type TicketList = { admin: boolean; tickets: Ticket[]; counts: Record<TicketStatus, number> };
export type TicketContext = { page?: string; /** The page's name as the red bar or the side menu gives it. */ place?: string; workspace?: string; screen?: string; browser?: string; error?: string; errorAt?: string; offline?: boolean };

export const TICKETS_EVENT = 'mawatheeq-tickets';
export const changed = () => dispatchEvent(new Event(TICKETS_EVENT));

// The last error the app showed, remembered from the moment the app starts so a request can carry it.
let lastError: { text: string; at: number } | null = null;
let watching = false;
export function noteErrors() {
  if (watching) return; watching = true;
  const original = toast.error.bind(toast);
  toast.error = ((message: Parameters<typeof toast.error>[0], data?: Parameters<typeof toast.error>[1]) => {
    lastError = { text: String(typeof message === 'function' ? '' : message).slice(0, 400), at: Date.now() };
    return original(message, data);
  }) as typeof toast.error;
  addEventListener('error', e => { if (e.message) lastError = { text: String(e.message).slice(0, 400), at: Date.now() }; });
  addEventListener('unhandledrejection', e => { const m = (e.reason as Error)?.message; if (m) lastError = { text: String(m).slice(0, 400), at: Date.now() }; });
}

const browserName = () => { const u = navigator.userAgent; return /Edg\//.test(u) ? 'Edge' : /Firefox\//.test(u) ? 'Firefox' : /Chrome\//.test(u) ? 'Chrome' : /Safari\//.test(u) ? 'Safari' : 'متصفح آخر'; };
/** The open page's name, read from the red bar (or the side menu of the look before): a page's name, never a client's. */
const placeName = () => (document.querySelector('.dk-secs .dk-subs .cur b') || document.querySelector('.dk-secs .dk-go[aria-current=page] .dk-nm')
  || document.querySelector('[data-sidebar=sidebar] .nav-button[data-active=true] span'))?.textContent?.trim().slice(0, 60) || '';
/** Where the request is asked from; an error shown in the last ten minutes goes with it. */
export function askedFrom(): TicketContext {
  const recent = lastError && Date.now() - lastError.at < 600000 ? lastError : null;
  let workspace = '';
  try { workspace = sessionStorage.getItem('mawatheeq.workspace.v1') || ''; } catch { /* private mode */ }
  const place = placeName();
  return {
    page: location.hash || '#', ...(place ? { place } : {}), workspace, screen: `${innerWidth}×${innerHeight}`, browser: browserName(),
    ...(recent ? { error: recent.text, errorAt: new Date(recent.at).toISOString() } : {}), ...(navigator.onLine ? {} : { offline: true }),
  };
}

export const MAX_FILE = 5 * 1024 * 1024, MAX_FILES = 5;
export const FILE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf', 'text/plain', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/msword', 'application/vnd.ms-excel'];
/** Large screenshots are shrunk before they are sent: at most 1920 pixels wide, as WebP. Other files go as they are. */
export async function shrink(file: File): Promise<File> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size < 400 * 1024) return file;
  try {
    const bitmap = await createImageBitmap(file), scale = Math.min(1, 1920 / bitmap.width);
    const canvas = document.createElement('canvas'); canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close();
    const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/webp', 0.85));
    return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.\w+$/, '') + '.webp', { type: 'image/webp' }) : file;
  } catch { return file; }
}
/** A pasted screenshot gets a readable name. */
export function pastedName(f: File) {
  const stamp = new Date().toISOString().slice(0, 19).replace('T', ' ').replace(/:/g, '-');
  return !f.name || /^image\.\w+$/i.test(f.name) ? `لقطة شاشة ${stamp}.${f.type.split('/')[1] || 'png'}` : f.name;
}
export function checkFile(f: File) {
  if (f.size > MAX_FILE) return 'حجم الملف يجب ألا يتجاوز 5 ميغابايت.';
  if (!FILE_TYPES.includes(f.type)) return 'الصور وPDF وWord وExcel فقط.';
  return '';
}
/** Sends one file with a request; an upload that does not finish is forgotten so it does not count against the five. */
export async function attachFile(ticketId: number, file: File) {
  const up = await fileRequest('ticket_upload', { ticketId, name: file.name, size: file.size, mime: file.type });
  const { error } = await (await loadBackend()).storage.from('mawatheeq-tickets').uploadToSignedUrl(up.path, up.token!, file, { contentType: file.type, upsert: false });
  if (error) { await ticketRequest('file_forget', { path: up.path }).catch(() => {}); throw new Error('تعذر رفع الملف: ' + error.message); }
}
export async function openFile(f: TicketFile) {
  const r = await fileRequest('ticket_download', { path: f.path, download: !/^image\/|^application\/pdf$/.test(f.mime) });
  if (r.url) window.open(r.url, '_blank', 'noopener');
}
export function ticketTime(iso: string) {
  const d = new Date(iso), sameDay = d.toDateString() === new Date().toDateString();
  return new Intl.DateTimeFormat('ar-KW-u-nu-latn', sameDay ? { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kuwait' } : { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kuwait' }).format(d);
}
