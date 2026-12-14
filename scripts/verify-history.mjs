// Every commit is the owner's own (owner, 14 December 2026: «never repeat that mistake again»): authored and committed by
// Psychonator1000, with no co-author or session lines, on the whole history this copy holds. A commit made on the GitHub
// website itself keeps GitHub as its committer.
import { execFileSync } from 'node:child_process';

const OWNER = 'Psychonator1000 <cephalonuyanra@gmail.com>', WEB = 'GitHub <noreply@github.com>';
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const shallow = git('rev-parse', '--is-shallow-repository').trim() === 'true';
const log = git('log', '--format=%H%x1f%an <%ae>%x1f%cn <%ce>%x1f%B%x1e', 'HEAD');
const wrong = [];
for (const entry of log.split('\x1e').map(x => x.trim()).filter(Boolean)) {
  const [hash, author, committer, body] = entry.split('\x1f');
  if (author !== OWNER) wrong.push(`${hash.slice(0, 7)} authored by ${author}`);
  if (committer !== OWNER && committer !== WEB) wrong.push(`${hash.slice(0, 7)} committed by ${committer}`);
  if (/^\s*(co-authored-by|[a-z-]*-session):/im.test(body || '')) wrong.push(`${hash.slice(0, 7)} has a co-author or session line`);
}
if (wrong.length) { console.error('Commits that are not the owner\'s own:\n' + wrong.join('\n')); process.exit(1); }
console.log(`Passed history: ${log.split('\x1e').filter(x => x.trim()).length} commits${shallow ? ' (shallow copy)' : ''}, every one the owner's own, with no co-author or session lines.`);
