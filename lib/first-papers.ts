// Makes the first sitting's papers for a case entered from outside its own window (a hearing scheduled in «المهام
// والجلسات», a claim filed from «قضايا تحت الدراسة»), and says what they still need. See lib/first-sitting.ts.
import { toast } from 'sonner';
import { currentLevel } from './case-stages';
import { sharedBackend } from './client-api';
import type { CaseRecord } from './domain';
import { makeFirstPapers, session, type SittingInfo } from './first-sitting';
import { paperRequest } from './local-auth';
import { fullCase } from './shared-backend';

/** `filed`: the case was just filed with its first sitting; otherwise it must have no sessions yet. Never throws: the sitting is saved already. */
export async function firstPapers(caseId: string, date: string, filed = false): Promise<void> {
  if (!sharedBackend || !caseId || !date) return;
  try {
    if ((await paperRequest<SittingInfo>('first_sitting', { caseId })).has.length) return;
    const row = await fullCase(caseId), c = { ...row.payload, id: row.id, revision: row.revision } as CaseRecord;
    if (!filed && (c.procedures || []).some(session)) return;
    const { words } = await makeFirstPapers(c, currentLevel(c), date, paperRequest);
    if (words) toast.info(words, { duration: 9000 });
  } catch (e) { toast.error('حُفظت الجلسة، لكن تعذر إنشاء نوتتها وحافظتها: ' + (e as Error).message); }
}
