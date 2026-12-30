// What the window of «الطلبات» says of a request: its heading, its place, its time and how many wait.
import type { TicketContext, TicketStatus } from './tickets.ts';

/** «من صفحة «المستندات» في القضايا». */
export const askedWhere = (c: TicketContext, room = '') =>
  c.place && c.place !== room ? `من صفحة «${c.place}»${room ? ` في ${room}` : ''}` : room ? `من مساحة ${room}` : '';
/** The heading of a request: its first sentence, cut at a word when long. */
export function ticketTitle(body: string) {
  const text = body.trim(), first = (text.match(/^[^\n]*?[.؟?!](?=\s|$)/) || text.match(/^[^\n]*/))![0].trim().replace(/\.$/, '');
  if (first.length <= 90) return first;
  const cut = first.slice(0, 90), space = cut.lastIndexOf(' ');
  return cut.slice(0, space > 50 ? space : 90).trim() + '…';
}
/** The request in full, or nothing when its heading already says all of it. */
export const ticketRest = (body: string) => body.trim().replace(/\.$/, '') === ticketTitle(body) ? '' : body.trim();
const counted = (n: number, one: string, two: string, few: string, many: string) => n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${many}`;
/** «طلبان جديدان، وطلب واحد قيد العمل.», with how many were finished. */
export function ticketCounts(c: Record<TicketStatus, number>) {
  const open = [c.new && counted(c.new, 'طلب جديد', 'طلبان جديدان', 'طلبات جديدة', 'طلباً جديداً'), c.doing && counted(c.doing, 'طلب واحد', 'طلبان', 'طلبات', 'طلباً') + ' قيد العمل'].filter(Boolean).join('، و');
  const ended = [c.done && `تم: ${c.done}`, c.declined && `مرفوض: ${c.declined}`].filter(Boolean).join(' · ');
  return (open ? open + '.' : 'لا طلبات مفتوحة.') + (ended ? ` ${ended}.` : '');
}
const kuwaitDay = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuwait' }).format(d);
const hour = (d: Date) => new Intl.DateTimeFormat('ar-KW-u-nu-latn', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kuwait' }).format(d);
/** In the list: the hour today, «أمس», then the date. */
export function ticketStamp(iso: string, now = new Date()) {
  const d = new Date(iso), day = kuwaitDay(d), [y, m, n] = day.split('-');
  return day === kuwaitDay(now) ? hour(d) : day === kuwaitDay(new Date(now.getTime() - 86400000)) ? 'أمس' : `${+n}/${+m}` + (y === kuwaitDay(now).slice(0, 4) ? '' : `/${y}`);
}
/** In the request: the day and the hour. */
export function ticketWhen(iso: string, now = new Date()) {
  const d = new Date(iso), s = ticketStamp(iso, now);
  return (kuwaitDay(d) === kuwaitDay(now) ? 'اليوم' : s) + ' ' + hour(d);
}
