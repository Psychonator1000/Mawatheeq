// A delivery of payment orders read whole from «الملفات» and saved as collection files as each one is read (owner,
// 24 November 2026: «in the files section I want to be able to add awamr al adaa in the collection by a click of a
// button … they should be saved once read»): the same saving as an order checked on screen (lib/order-import.ts,
// orderSave), with the client guessed from the creditor's name, and the delivery recorded on the file.
import { departmentPages, newDepartmentRecord, type CollectionRecord } from './departments';
import type { DocumentData } from './document-fields';
import { departmentRequest } from './local-auth';
import { existingOrderFile, fallbackClient, filesPerClient, guessClient, orderSave } from './order-import';

type Known = { files: CollectionRecord[]; clients: { id: string; name: string }[] };
let known: Promise<Known> | null = null;
/** The clients guessed for each delivery so far: an order whose creditor the scan missed goes to theirs. */
const guessed = new Map<string, string[]>();

/** Read afresh on the next order (after a batch, or a file saved elsewhere). */
export function forgetKnown() { known = null; guessed.clear(); }

/** Saves one read order: «made» a new file, «completed» an existing one's empty fields, «same» nothing to add. */
export async function saveReadOrder(data: DocumentData, fileName: string, delivery: string): Promise<'made' | 'completed' | 'same'> {
  known ??= Promise.all([
    departmentPages<CollectionRecord>('collections', 'records_page').then(r => r.filter(x => x.kind === 'file')),
    departmentRequest<{ id: string; name: string }[]>('client_options', { workspace: 'collections' }).catch(() => []),
  ]).then(([files, clients]) => ({ files, clients }));
  const k = await known.catch(e => { known = null; throw e; });
  const source = 'أمر أداء (PDF): ' + fileName, held = filesPerClient(k.files), have = existingOrderFile(data, k.files, source);
  const guess = String(have?.payload.clientEntityId || '') || guessClient(data.company || '', k.clients, held);
  const list = guessed.get(delivery) || [];
  if (guess) guessed.set(delivery, [...list, guess]);
  const client = guess || fallbackClient(list, held);
  const out = orderSave(data, source, client, k.files, k.clients);
  let id = have?.id || '';
  if (out) {
    const record = out.have ? { ...out.have, payload: out.payload } as CollectionRecord : newDepartmentRecord('collections', 'file', out.payload) as unknown as CollectionRecord;
    await departmentRequest('save_record', { workspace: 'collections', record });
    id = record.id;
    k.files = [...k.files.filter(f => f.id !== id), { ...record, revision: (record.revision || 0) + 1 }];
  }
  if (id) await departmentRequest('set_delivery', { workspace: 'collections', items: [id], delivery }).catch(() => {});
  return !out ? 'same' : out.have ? 'completed' : 'made';
}
