// Court levels (درجات التقاضي): first instance → appeal → cassation. The case record holds the current level;
// each level the case has left is kept in `stages` exactly as it stood when the case moved on, with its own
// case number, court, judgment and procedures. The server stamps who closed it and when, and only the office
// owner may correct or undo a closed level.
import { judgmentTypeOf, marksForJudgment, validDate, type CaseRecord, type LoggedJudgment, type Procedure } from './domain.ts';

export const LEVELS = ['ابتدائي', 'استئناف', 'تمييز'] as const;
export type Level = typeof LEVELS[number];
/** The judgment type a level ends with. */
export const LEVEL_TYPE: Record<Level, string> = { 'ابتدائي': 'حكم أول درجة', 'استئناف': 'حكم استئناف', 'تمييز': 'حكم تمييز' };
export const LEVEL_TITLE: Record<Level, string> = { 'ابتدائي': 'أول درجة', 'استئناف': 'الاستئناف', 'تمييز': 'التمييز' };
/** Short names for steps and tags. The stored value «ابتدائي» is called «أول درجة» in the office. */
export const LEVEL_LABEL: Record<Level, string> = { 'ابتدائي': 'أول درجة', 'استئناف': 'استئناف', 'تمييز': 'تمييز' };
export const levelLabel = (l: string) => LEVEL_LABEL[l as Level] || l;

export type CaseStage = {
  id: string; level: Level;
  caseNumber: string; autoNumber: string; court: string; lawyer: string; role: string;
  type: string; date: string; outcome: string; ruling: string;
  appealRecorded: string; appealConfirmation: string; absent: string;
  copyDate: string; notificationDate: string; announcementDate: string; originalDate: string;
  procedures: Procedure[];
  /** Who took the case to the next level, and the note entered when moving it. */
  appealedBy: string; movedOn: string; note: string;
  /** Set when the level ended by sending the case back to first instance (إعادة إلى أول درجة): the reason's id. */
  remand?: string;
  /** Stamped by the server when the level is closed. */
  closedAt?: string; closedBy?: string;
};
export type MoveDetails = { caseNumber: string; autoNumber: string; court: string; appealedBy: string; movedOn: string; note: string };

const s = (v: unknown) => typeof v === 'string' ? v : v == null ? '' : String(v);
export const stagesOf = (c: CaseRecord): CaseStage[] => Array.isArray(c.stages) ? c.stages as CaseStage[] : [];

/** The level the case is at now: recorded when it was moved, otherwise read from its judgment type. */
export function currentLevel(c: CaseRecord): Level {
  if (LEVELS.includes(c.stage as Level)) return c.stage as Level;
  const type = c.type === 'حكم ابتدائي' ? 'حكم أول درجة' : c.type;
  return type === 'حكم تمييز' ? 'تمييز' : type === 'حكم استئناف' ? 'استئناف' : 'ابتدائي';
}
export function nextLevel(c: CaseRecord): Level | null {
  const i = LEVELS.indexOf(currentLevel(c));
  return i < LEVELS.length - 1 ? LEVELS[i + 1] : null;
}
/** The degree an entry of the case stands in: a closed one's id, or '' for the one the case is at now. */
export const placeOf = (c: CaseRecord, id: string) => stagesOf(c).find(x => (x.procedures || []).some(p => p.id === id))?.id || '';
/**
 * One entry changed (`p`), or removed (null), in whichever degree it stands, and set in another when `to` names it: a
 * closed degree's id, or '' for the degree the case is at now.
 */
export function changeEntry(c: CaseRecord, id: string, p: Procedure | null, to = placeOf(c, id)): CaseRecord {
  const from = placeOf(c, id), put = (list: Procedure[], here: string) => {
    if (here !== from) return p && here === to ? [...list, p] : list;
    return p && to === from ? list.map(x => x.id === id ? p : x) : list.filter(x => x.id !== id);
  };
  const next: CaseRecord = { ...c, procedures: put(c.procedures || [], '') };
  if (stagesOf(c).length) next.stages = stagesOf(c).map(x => x.id === from || x.id === to ? { ...x, procedures: put(x.procedures || [], x.id) } : x);
  return next;
}
/** Moved to a new level and still waiting for that level's judgment. */
export const awaitingJudgment = (c: CaseRecord) => stagesOf(c).length > 0 && !c.date;

/** Close the current level into the history and open the next one with its own number and court. */
export function moveToNextLevel(c: CaseRecord, d: MoveDetails, id = crypto.randomUUID()): CaseRecord {
  const level = currentLevel(c), next = nextLevel(c);
  if (!next) throw new Error('القضية في التمييز، وهي آخر درجة.');
  // A judgment of the next degree already in the log (the rolls bring it before the case is moved) goes with that degree,
  // so its deadline is not closed away with this one.
  const ahead = (c.procedures || []).filter(p => judgmentTypeOf(p) === LEVEL_TYPE[next] && p.date > s(c.date));
  const closed: CaseStage = {
    id, level, caseNumber: s(c.caseNumber), autoNumber: s(c.autoNumber), court: s(c.court), lawyer: s(c.lawyer), role: s(c.role),
    type: s(c.type), date: s(c.date), outcome: s(c.outcome), ruling: s(c.ruling),
    appealRecorded: s(c.appealRecorded), appealConfirmation: s(c.appealConfirmation), absent: s(c.absent),
    copyDate: s(c.copyDate), notificationDate: s(c.notificationDate), announcementDate: s(c.announcementDate), originalDate: s(c.originalDate),
    procedures: (c.procedures || []).filter(p => !ahead.includes(p)), appealedBy: d.appealedBy, movedOn: d.movedOn, note: d.note.trim(),
  };
  return {
    ...c, stages: [...stagesOf(c), closed], stage: next, type: LEVEL_TYPE[next],
    caseNumber: d.caseNumber.trim(), autoNumber: d.autoNumber.trim(), court: d.court.trim(),
    date: '', outcome: 'غير محدد', ruling: '', procedures: ahead.map(p => ({ ...p, fromStage: id })),
    appealRecorded: '', appealConfirmation: '', noActionConfirmation: '', absent: '',
    copyDate: '', notificationDate: '', announcementDate: '', originalDate: '',
  };
}

/** Why a higher court sends a case back to first instance (إعادة الدعوى إلى أول درجة). The rule behind all three:
 *  the parties are entitled to two levels of court on the merits, so when the first court never decided the merits,
 *  the case goes back for it to decide them. */
export type RemandReason = { id: string; label: string; why: string; from: Level[] };
export const REMAND_REASONS: RemandReason[] = [
  { id: 'jurisdiction', from: ['استئناف', 'تمييز'], label: 'إلغاء حكم عدم الاختصاص',
    why: 'حكمت محكمة أول درجة بعدم اختصاصها ولم تنظر الموضوع، فلما ألغت المحكمة الأعلى هذا الحكم أعادت الدعوى إليها لتفصل في الموضوع، حتى لا يُحرم الخصوم من درجة من درجتي التقاضي.' },
  { id: 'objection', from: ['استئناف', 'تمييز'], label: 'إلغاء حكم بقبول دفع شكلي أو فرعي منع نظر الموضوع',
    why: 'انتهت محكمة أول درجة عند دفع شكلي أو فرعي (عدم القبول، اعتبار الدعوى كأن لم تكن، السقوط أو التقادم) ولم تنظر الموضوع، فلما ألغت المحكمة الأعلى هذا الحكم أعادت الدعوى لتفصل في الموضوع لأول مرة، حفاظاً على درجتي التقاضي.' },
  { id: 'cassation', from: ['تمييز'], label: 'تمييز الحكم لسبب يستلزم نظر الموضوع من جديد',
    why: 'ميّزت محكمة التمييز الحكم لسبب يجعل الموضوع لم يُنظر نظراً صحيحاً من أول درجة، فأعادت الدعوى لتُنظر من جديد أمام أول درجة.' },
];
/** When the case is NOT sent back: shown with the reasons so the move is not used by mistake. */
export const REMAND_RULE = 'إذا كانت محكمة أول درجة قد فصلت في الموضوع ثم ألغت المحكمة الأعلى حكمها، فإنها تتصدى للموضوع وتحكم فيه بنفسها ولا تعيد القضية. الإعادة تكون فقط إذا لم تنظر أول درجة الموضوع أصلاً. يُراجع المحامي منطوق الحكم قبل التسجيل.';
export const remandReason = (id?: string) => REMAND_REASONS.find(r => r.id === id);
export const remandReasonsFor = (c: CaseRecord) => REMAND_REASONS.filter(r => r.from.includes(currentLevel(c)));
export type RemandDetails = { reason: string; date: string; ruling: string; caseNumber: string; autoNumber: string; court: string; note: string };

/** Close the appeal or cassation level with the judgment that sent the case back, and reopen first instance with an
 *  empty judgment and log: the new first-instance judgment starts the appeal deadlines again. */
export function remandToFirstLevel(c: CaseRecord, d: RemandDetails, id = crypto.randomUUID()): CaseRecord {
  const level = currentLevel(c), reason = remandReason(d.reason);
  if (level === 'ابتدائي') throw new Error('القضية في أول درجة، ولا تُعاد إليها.');
  if (!reason || !reason.from.includes(level)) throw new Error('اختر سبب الإعادة.');
  const date = d.date || s(c.date), first = [...stagesOf(c)].reverse().find(x => x.level === 'ابتدائي');
  const closed: CaseStage = {
    id, level, caseNumber: s(c.caseNumber), autoNumber: s(c.autoNumber), court: s(c.court), lawyer: s(c.lawyer), role: s(c.role),
    type: s(c.type) || LEVEL_TYPE[level], date, outcome: s(c.outcome), ruling: d.ruling.trim() || s(c.ruling) || 'إلغاء الحكم وإعادة الدعوى إلى محكمة أول درجة',
    appealRecorded: s(c.appealRecorded), appealConfirmation: s(c.appealConfirmation), absent: s(c.absent),
    copyDate: s(c.copyDate), notificationDate: s(c.notificationDate), announcementDate: s(c.announcementDate), originalDate: s(c.originalDate),
    procedures: [...(c.procedures || [])], appealedBy: '', movedOn: date, note: ['إعادة إلى أول درجة: ' + reason.label, d.note.trim()].filter(Boolean).join(' · '),
    remand: reason.id,
  };
  return {
    ...c, stages: [...stagesOf(c), closed], stage: 'ابتدائي', type: LEVEL_TYPE['ابتدائي'],
    caseNumber: d.caseNumber.trim() || first?.caseNumber || '', autoNumber: d.autoNumber.trim() || first?.autoNumber || s(c.autoNumber), court: d.court.trim() || first?.court || '',
    date: '', outcome: 'غير محدد', ruling: '', procedures: [],
    appealRecorded: '', appealConfirmation: '', noActionConfirmation: '', absent: '',
    copyDate: '', notificationDate: '', announcementDate: '', originalDate: '',
  };
}
/** The level the case was last sent back from, while it is at first instance again. */
export function remandedFrom(c: CaseRecord): CaseStage | undefined {
  const st = stagesOf(c), last = st[st.length - 1];
  return last?.remand && currentLevel(c) === 'ابتدائي' ? last : undefined;
}

/** Owner only: reopen the last closed level, while the new level has no judgment or procedures yet. */
export function canUndoMove(c: CaseRecord) {
  const last = stagesOf(c).at(-1);
  return !!last && !c.date && (c.procedures || []).every(p => p.fromStage === last.id) && !s(c.ruling);
}
export function undoLastMove(c: CaseRecord): CaseRecord {
  const stages = stagesOf(c), last = stages[stages.length - 1];
  if (!last || !canUndoMove(c)) throw new Error('لا يمكن التراجع بعد تسجيل حكم أو إجراءات في الدرجة الجديدة.');
  return {
    ...c, stages: stages.slice(0, -1), stage: last.level, type: last.type, caseNumber: last.caseNumber, autoNumber: last.autoNumber, court: last.court,
    lawyer: last.lawyer || c.lawyer, role: last.role || c.role, date: last.date, outcome: last.outcome, ruling: last.ruling,
    appealRecorded: last.appealRecorded, appealConfirmation: last.appealConfirmation, absent: last.absent,
    copyDate: last.copyDate, notificationDate: last.notificationDate, announcementDate: last.announcementDate, originalDate: last.originalDate,
    procedures: [...last.procedures, ...(c.procedures || []).map(p => { const back = { ...p }; delete back.fromStage; return back; })],
  };
}

/**
 * The judgment in the log entered on the case, for whoever opened it to check and save: its date, degree and words. A
 * judgment newer than the case's own takes nothing of the old one: not its result, not its appeal marks.
 */
export function enterLogged(saved: CaseRecord, c: CaseRecord, j: LoggedJudgment): CaseRecord {
  const newer = validDate(c.date), level = LEVELS.find(l => LEVEL_TYPE[l] === j.type), words = /^للحكم$/.test(j.text) ? '' : j.text;
  return marksForJudgment(saved, { ...c, date: j.date, type: j.type || c.type, ...(c.stage && level ? { stage: level } : {}),
    ruling: newer ? words : s(c.ruling) || words, ...(newer ? { outcome: 'غير محدد' } : {}) });
}
/** Its degree is above the one the case is at: the case is moved there first. */
export const loggedAbove = (c: CaseRecord, j: LoggedJudgment) => LEVELS.findIndex(l => LEVEL_TYPE[l] === j.type) > LEVELS.indexOf(currentLevel(c));

/** Every case number the case has carried, for search and the pinned summary. */
export const allCaseNumbers = (c: CaseRecord) => [...stagesOf(c).map(x => x.caseNumber), s(c.caseNumber)].filter(Boolean);

/** «Both parties appealed» is shown as «طاعن ومطعون ضده»; the stored value stays «الطرفان». */
export const appealedByLabel = (v: string) => (v === 'الطرفان' ? 'طاعن ومطعون ضده' : v);
