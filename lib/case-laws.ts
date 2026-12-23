/**
 * The articles a case rests on (owner, 23 December 2026: «I expected it to be able to utilize the laws we have to immediately
 * answer»): from what the case is about, who its client is and what was ruled in it, shown before anything is written. They
 * are articles that fit the case; which ones the court relied on is in the judgment itself.
 */
import { findLaw, type Hit, type LawBook } from './law-library.ts';

export type CaseForLaws = { client?: string; subject?: string; ruling?: string; outcome?: string; events?: { kind?: string; what?: string }[]; earlierLevels?: { ruling?: string }[] };
const flat = (s: string) => s.replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[ً-ْ]/g, '');
const INSURER = /تامين|تكافل/, LABOUR = /عمالي|نهايه (?:ال)?خدم/, CLAIM = /مطالبه|سداد|مديوني/;
/** Subjects that name no matter of their own: a search by their words alone brings articles about something else. */
const BARE = /^(?:و?(?:ال)?(?:مطالبه|بمبلغ|مبلغ|ماليه|ومقداره|وقدره|دينار|فلس|كويتي|جنح|جنحه|تجاريه|عاديه|شكوي|الغاء|وتحويل|تعويض|بالتعويض|وتعويض|استئناف|دعوي|د|ك|من|عن|في|و)\s*)+$/;

export function caseLaws(b: LawBook, c: CaseForLaws, most = 7): Hit[] {
  const subject = flat(String(c.subject || '')).replace(/[0-9٠-٩./()+-]+/g, ' ').replace(/(?<![ء-ي])د\s*ك(?![ء-ي])/g, ' ').replace(/\s+/g, ' ').trim(), client = flat(String(c.client || ''));
  const ruled = flat([c.ruling, ...(c.earlierLevels || []).map(l => l.ruling), ...(c.events || []).map(e => e.what)].filter(Boolean).join(' \n '));
  const about: string[] = [], decided: string[] = [];
  if (LABOUR.test(subject)) about.push('labor:51', 'labor:52', 'labor:70', 'labor:55', 'labor:146');
  else if (INSURER.test(client) && (CLAIM.test(subject) || /تعويض/.test(subject))) about.push('civil:801', 'civil:227', 'civil:230');
  else if (/تعويض/.test(subject)) about.push('civil:227', 'civil:230', 'civil:231');
  else if (CLAIM.test(subject) && !/اجره|ايجار|نفقه/.test(subject)) about.push('civil:196', 'civil:197', 'evid:1');
  if (/(?:زياده|رفع).*اجره/.test(subject)) about.push('rent:11');
  // What was ruled in it, in the register's own words.
  if (/وقف (?:ال\S+ )?تعليق|وقف السير|وقف الدعوي/.test(ruled)) decided.push('proc:90');
  if (/رفض (?:ال)?(?:دعوي|استئناف)|لعدم الثبوت|لعدم ثبوت/.test(ruled)) decided.push('evid:1');
  if (/فوائد|فائده قانوني/.test(ruled)) decided.push('com:110');
  if (/مصروفات|مصاريف|اتعاب/.test(ruled)) decided.push('proc:119');
  if (/اتعاب/.test(ruled)) decided.push('proc:119 مكرر');
  const at = (key: string): Hit | undefined => { const i = key.indexOf(':'), law = b.laws.find(l => l.id === key.slice(0, i)), article = law?.arts.find(a => a.k === key.slice(i + 1)); return law && article && { law, article, id: key, direct: false }; };
  // A subject with a matter of its own is searched for as well: «اخلاء», «اسقاط حضانه», «خيانه امانه».
  const searched = about.length || !subject || BARE.test(subject) ? [] : findLaw(b, subject).hits.slice(0, 4);
  const all = [...about.map(at), ...searched, ...decided.map(at)].filter((h): h is Hit => !!h);
  return all.filter((h, i) => all.findIndex(x => x.law.id === h.law.id && x.article.k === h.article.k) === i).slice(0, most);
}
