// A case's papers from both of the office's case folders in one list (owner, 23 December 2026: «no matter what code I open
// in the app, I need it to show the cumulative files of both in one window»), on made-up names shaped like the office's.
import assert from 'node:assert/strict';
import { codesIn, carries, casePart, wafiGroups, joinLines, wafiNumber, placeOf } from '../lib/case-folders.ts';
import { WAFI_DIR } from '../lib/file-room.ts';

const w = (...wafi) => ({ jasim: [], wafi }), j = (...jasim) => ({ jasim, wafi: [] }), both = (jasim, wafi) => ({ jasim: [jasim], wafi: [wafi] });
for (const [name, home, want] of [
  // A number with nothing beside it is a code of the folder it lies in, never the other system's.
  ['م حافظة منا 5-11-2026 كود 7015.pdf', 'wafi', w('7015')], ['م حافظة منا 5-11-2026 كود 7015.pdf', 'jasim', j('7015')],
  ['م صحيفة دعوى منا 3-9-2026 كود (7080).pdf', 'wafi', w('7080')], ['م حافظة منا كود 7080 (2).pdf', 'wafi', w('7080')],
  ['ايميل كود 7521 م.pdf', 'wafi', w('7521')], ['حافظة كود 898 جلسه 9-12-2026 من عيسي.pdf', 'wafi', w('898')], ['قرار كود ٧٠٨٠.pdf', 'wafi', w('7080')],
  ['صحيفة الخصم كود 1805 )3219(.pdf', 'wafi', w('1805')],
  // Both codes in one name, in the ways the office writes them.
  ['م حافظة منا 6-12-2026 كود 1287 وافي 4892 جاسم.pdf', 'wafi', both('4892', '1287')], ['م حافظة منا كود 1306وافي 5062جاسم.pdf', 'wafi', both('5062', '1306')],
  ['م مذكرة منا كود 2427 وافي جاسم 5584.pdf', 'wafi', both('5584', '2427')], ['صحيفة الخصم كود 4833 (الوافى 1320).pdf', 'wafi', both('4833', '1320')],
  ['طلب اجازة كود 4834 الوافي  1335.pdf', 'wafi', both('4834', '1335')], ['م نوتة كود 546 وافي 546 جاسم.pdf', 'wafi', both('546', '546')],
  // Said to be the other system's: so it is, wherever the paper lies.
  ['ايميل كود 1770 جاسم.pdf', 'wafi', j('1770')], ['م حافظة منا كود و658.pdf', 'jasim', w('658')],
  // Dates, automated numbers and names of people are not codes.
  ['نوتة 199 جلسة 29-10-2026.pdf', 'wafi', w()], ['صحيفة 264161290.pdf', 'wafi', w()], ['صحيفة دعوى الخصم.pdf', 'wafi', w()],
  ['م حكم ضد جاسم + معلومات مدنية كود 3126.pdf', 'jasim', j('3126')], ['مذكرة 7080.pdf', 'wafi', w('7080')],
]) assert.deepEqual(codesIn(name, home), want, name);
assert.deepEqual(codesIn('وافى 1080 - 4691 جاسم', 'wafi', true), both('4691', '1080'));
assert.deepEqual(codesIn('2344 عبدالرحمن', 'jasim', true), j('2344'));
assert.deepEqual(codesIn('New folder', 'wafi', true), w());
assert.equal(wafiNumber({ code2: '1080' }), '1080'); assert.equal(wafiNumber({ code2: 'و١٠٨٠' }), '1080'); assert.equal(wafiNumber({ code2: '1080', code2Letter: 'ك' }), ''); assert.equal(wafiNumber({}), '');
assert.equal(carries(w('658'), { code: '658', wafi: '' }), false, 'Wafi 658 is never Al Jasim 658');

// Two folders: Al Jasim 4691 is Wafi 1080, and Al Jasim has a 1080 of its own, another case.
const f = (name, modified = 1) => ({ name, kind: 'file', size: 10, modified }), d = (name, ...files) => ({ name, kind: 'dir', size: 0, modified: 0, files });
const tree = {
  cases: [d('4691', f('صحيفة كود 4691.pdf', 5)), d('1080', f('مذكرة كود 1080.pdf', 4)), d('4755'), f('ايميل كود 4755 جاسم.pdf')],
  inbox: [d('وافى 1080 - 4691 جاسم', f('م حافظة منا كود 1080.pdf', 9)), d('1015', f('م قرار كود 4755.pdf', 3)), d('77', f('م حكم كود 77.pdf')), d('New folder', f('x.pdf')),
    f('م نوتة كود 1080.pdf', 8), f('م نوتة كود 1015 وافي 4755 جاسم.pdf'), f('Thumbs.db'), f('~$م نوتة كود 1080.docx')],
};
let asked = 0;
const store = () => ({ list: async (root, dir) => {
  if (root === 'inbox') { assert.deepEqual(dir.slice(0, 2), WAFI_DIR); dir = dir.slice(2); }
  if (!dir.length) asked++;
  return dir.length ? tree[root].find(e => e.name === dir[0]).files : tree[root];
} });
const of = async (keys) => { const s = store(), a = await casePart(s, 'jasim', keys, true), b = await casePart(s, 'wafi', keys, true); return [...a.files, ...b.files].map(x => placeOf(x) + ':' + x.name).sort(); };
assert.deepEqual(await of({ code: '4691', wafi: '1080' }), ['jasim:صحيفة كود 4691.pdf', 'wafi:م حافظة منا كود 1080.pdf', 'wafi:م نوتة كود 1080.pdf']);
assert.deepEqual(await of({ code: '1080', wafi: '' }), ['jasim:مذكرة كود 1080.pdf'], 'Al Jasim 1080 never gets the papers of Wafi 1080');
assert.deepEqual(await of({ code: '4691', wafi: '' }), ['jasim:صحيفة كود 4691.pdf', 'wafi:م حافظة منا كود 1080.pdf'], 'With no Wafi code recorded, only what names its Al Jasim code');
assert.deepEqual(await of({ code: '4755', wafi: '1015' }), ['jasim:ايميل كود 4755 جاسم.pdf', 'wafi:م قرار كود 4755.pdf', 'wafi:م نوتة كود 1015 وافي 4755 جاسم.pdf']);
assert.deepEqual(await of({ code: '', wafi: '77' }), ['wafi:م حكم كود 77.pdf']);
// What lies in the two folders is read once a visit, not at every case opened.
asked = 0; const s = store(); await casePart(s, 'wafi', { wafi: '3' }, true); await casePart(s, 'wafi', { wafi: '4' }); assert.equal(asked, 1);
// A folder made since those names were read (the case's first paper, just saved) shows all the same.
await casePart(s, 'jasim', { code: '9001' }, true); tree.cases = [...tree.cases, d('9001', f('حكم كود 9001.pdf'))]; asked = 0;
assert.deepEqual([(await casePart(s, 'jasim', { code: '9001' })).files.map(x => x.name), asked], [['حكم كود 9001.pdf'], 0]); tree.cases = tree.cases.slice(0, -1);

// The list of case folders: one line a case, whichever code its folders go by.
const cases = [{ c: 'A', folder: '4691', wafi: '1080' }, { c: 'B', folder: '1080', wafi: '' }, { c: 'C', folder: '4755', wafi: '1015' }];
const folders = tree.cases.filter(e => e.kind === 'dir').map(e => ({ name: e.name, count: e.files.length, latest: 0, files: e.files.map(x => ({ ...x, root: 'cases', dir: [e.name] })) }));
const lines = joinLines(folders, await wafiGroups(store()), cases), line = n => { const l = lines.filter(x => x.f.name === n); assert.equal(l.length, 1, n); return l[0]; };
assert.deepEqual([line('4691').c, line('4691').f.count, line('4691').f.files.map(placeOf)], ['A', 3, ['wafi', 'wafi', 'jasim']], 'The newest first, from both');
assert.deepEqual([line('1080').c, line('1080').f.count], ['B', 1]);
assert.deepEqual([line('4755').c, line('4755').f.count], ['C', 2]);
assert.deepEqual([line('و77').c, line('و77').f.count], [undefined, 1], 'A Wafi code no case has is a line of its own, with its letter');
assert.equal(lines.length, 4);
console.log('Passed case folders: codes of both systems read from the office\'s names, a case\'s papers from Al Jasim\'s and Wafi\'s folders together, and the two systems\' equal numbers never mixed.');
