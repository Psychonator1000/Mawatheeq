// Matching a lawyer account to the lawyer name written on the cases («المحامي»), with the same spelling
// normalization the server uses (ي/ى, أ/ا, ة/ه, extra spaces).
import type { CaseRecord } from './domain';
import type { Permissions } from './permissions';
import { plainName } from './staff-accounts.ts';
import { guessGender } from './document-fields.ts';

// Kept in step with mawatheeq_private.normalized() on the server.
export const lawyerKey = (v: unknown) => String(v ?? '').normalize('NFKC').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/[\u064B-\u065Fـ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

/** Distinct lawyer names on the cases with how many cases carry each, busiest first. */
export function lawyerLabels(records: Pick<CaseRecord, 'lawyer' | 'lawyer2'>[]): [string, number][] {
  const m = new Map<string, number>();
  // Either lawyer of a case counts (a second lawyer, owner, 8 December 2026).
  for (const c of records) for (const v of [c.lawyer, c.lawyer2]) { const l = String(v || '').replace(/\s+/g, ' ').trim(); if (l) m.set(l, (m.get(l) || 0) + 1); }
  return [...m].sort((a, b) => b[1] - a[1]);
}

/**
 * The case lawyer name an account stands for: the same name, or else the only case name that is the account name
 * shortened or extended by whole words («ا/ ايه» ↔ «ا/ ايه زينهم»). Never guesses between several candidates.
 */
export function matchLawyer(name: string, labels: string[]): string | undefined {
  // Names compare without their courtesy title: the account «احمد» is the cases' «ا/ احمد».
  const key = (v: string) => lawyerKey(plainName(v)), k = key(name); if (!k) return undefined;
  const exact = labels.find(l => key(l) === k); if (exact) return exact;
  const near = labels.filter(l => { const lk = key(l); return lk && (k.startsWith(lk + ' ') || lk.startsWith(k + ' ')); });
  return near.length === 1 ? near[0] : undefined;
}

/** How many of the loaded cases an account can open. */
export function visibleCases(p: Pick<Permissions, 'caseScope' | 'caseIds' | 'lawyerNames'>, records: Pick<CaseRecord, 'id' | 'lawyer' | 'lawyer2'>[]) {
  if (p.caseScope === 'all') return records.length;
  const ids = new Set(p.caseIds), names = new Set((p.lawyerNames || []).map(lawyerKey));
  return records.filter(c => ids.has(c.id) || (names.size > 0 && (names.has(lawyerKey(c.lawyer)) || (!!c.lawyer2 && names.has(lawyerKey(c.lawyer2)))))).length;
}

type Person = { displayName?: string; username?: string; enabled?: boolean; permissions?: Pick<Permissions, 'jobRole' | 'jobRoles' | 'lawyerNames' | 'accountKind'> };
/**
 * Whether the person named on a case is an advisor (owner, 8 December 2026: «is ayah a lawyer? no … if it's an advisor
 * then type it advisor»): the office account whose name, or one of whose case names, is this name, and whose main job is
 * «مستشار». A name with no account falls back to the case's own choice.
 */
export function isCounsel(name: unknown, people: Person[], fallback = false): boolean {
  const key = lawyerKey(name);
  if (!key) return false;
  const p = people.find(m => [m.displayName, plainName(String(m.displayName || '')), ...(m.permissions?.lawyerNames || [])].some(n => n && lawyerKey(n) === key));
  if (!p?.permissions) return fallback;
  const main = p.permissions.jobRoles?.[0] || p.permissions.jobRole;
  return main ? main === 'counsel' : p.permissions.accountKind === 'counsel';
}
/** «المستشار» or «المحامي» for the person named on a case. */
/** «المستشار/المستشارة» or «المحامي/المحامية» for the person named on a case, by the first name (owner, 8 December 2026: «be gender specific»). */
export const personTitle = (name: unknown, people: Person[], fallback = false) => {
  const woman = guessGender(String(name ?? '')) === 'f';
  return isCounsel(name, people, fallback) ? (woman ? 'المستشارة' : 'المستشار') : (woman ? 'المحامية' : 'المحامي');
};
