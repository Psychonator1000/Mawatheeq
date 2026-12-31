// The files program comes back by itself (owner, 31 December 2026: «whenever the pc … shuts down then up again, it doesn't
// connect automatically back to the files»; it had stopped for a day with the PC on, and once hung five minutes on a dead
// connection). With synthetic folders and a synthetic server: a server or a folder that never answers does not hold it, a
// round that never ends starts it again, a second copy stops by itself without a word, «إيقاف» is respected for a while,
// and every way Windows has of starting it is used.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createFilesServer, keptStopped, LIMITS, PROGRAM_FILES, STOPPED } from '../public/helper/mawatheeq-files.mjs';
import { keepArgs, KEEP, launcherVbs, openWindowVbs, RUNNER, runnerCmd, TASK, taskXml } from '../public/helper/setup-mawatheeq-files.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mawatheeq-alive-')), sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, what, ms = 20000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(25)) { const v = await f(); if (v) return v; } assert.fail('Never: ' + what); };
const inbox = path.join(tmp, 'inbox'); fs.mkdirSync(inbox); fs.writeFileSync(path.join(inbox, 'a.pdf'), 'x');

// The server: answers, or takes the question and says nothing, as a connection that died does.
let silent = false, waiting = []; const got = [], held = [];
const site = http.createServer((req, res) => {
  const c = []; req.on('data', x => c.push(x)); req.on('end', () => {
    const q = JSON.parse(Buffer.concat(c).toString('utf8')); got.push({ action: q.p_action, ...q.p_data });
    if (silent) { held.push(res); return; }
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(q.p_action === 'hello' ? { name: 'جهاز المكتب' } : q.p_action === 'next' ? { requests: waiting.splice(0) } : {}));
  });
});
await new Promise(r => site.listen(0, '127.0.0.1', r));
const bridge = { url: 'http://127.0.0.1:' + site.address().port, apikey: 'k', key: 'ab'.repeat(32), id: '' };
const settings = name => { const p = path.join(tmp, name + '.json'); fs.writeFileSync(p, JSON.stringify({ roots: { inbox }, bridge })); return p; };
const status = port => fetch(`http://127.0.0.1:${port}/status`).then(r => r.json());

// Nothing may be waited for without end, and its own look comes well after its longest honest round.
assert.ok(LIMITS.look * LIMITS.looks > LIMITS.check + 2 * LIMITS.call + 60_000, 'A slow round, or a minute between rounds, is not taken for a stuck one');

{ // A server that stops answering, then answers again; a folder whose computer does not answer.
  const exits = [], limits = { call: 1200, check: 600, answer: 2000 }, p = createFilesServer({ configPath: settings('a'), port: 0, exit: c => exits.push(c), limits });
  const port = await p.listen();
  await until(async () => (await status(port)).bridge.state === 'on', 'connected');
  silent = true; const t = Date.now();
  await until(async () => (await status(port)).bridge.state === 'error', 'the silence noticed'); assert.ok(Date.now() - t < 15000, 'Noticed in its time, not after minutes');
  assert.match((await status(port)).bridge.error, /لا رد من الخادم/);
  silent = false; for (const r of held.splice(0)) r.destroy();
  const n = got.length; await p.tick(); assert.equal((await status(port)).bridge.state, 'on', 'Connected again at its next round'); assert.ok(got.length > n);
  // The folder's computer is away: every question about it stays open. It is said not to be there, and asked about once.
  const { stat, realpath } = fsp; let open = 0; fsp.stat = fsp.realpath = () => { open++; return new Promise(() => {}); };
  const s = await status(port); assert.equal(s.roots.inbox.ok, false); await status(port); await status(port); assert.equal(open, 1, 'Not one more question left open each minute');
  // What was asked from afar meanwhile is answered with why, and its place is freed for the next.
  got.length = 0; waiting = Array.from({ length: 8 }, (_, i) => ({ id: 'q' + i, kind: 'list', root: 'inbox', path: '', depth: 0 })); await p.tick(); await p.settle();
  assert.deepEqual(got.filter(g => g.action === 'fail').map(g => g.id).sort(), ['q0', 'q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7']);
  fsp.stat = stat; fsp.realpath = realpath; got.length = 0; waiting = [{ id: 'after', kind: 'list', root: 'inbox', path: '', depth: 0 }]; await p.tick(); await p.settle();
  assert.deepEqual(got.filter(g => g.id === 'after').map(g => g.action), ['chunk', 'done'], 'It goes on answering once the folder is back');
  assert.deepEqual(exits, []); p.stop(); p.server.close(); p.server.closeAllConnections();
}

{ // A round that never ends, whatever holds it: it starts again. One that goes on is left alone, and so is one stopped.
  const exits = [], limits = { look: 40, looks: 4 }, never = () => new Promise(() => {});
  const p = createFilesServer({ configPath: settings('b'), port: 0, exit: c => exits.push(c), limits, fetchImpl: never }); await p.listen();
  await until(() => exits.length, 'started again'); assert.equal(exits[0], 1, 'Any code but 3: its runner starts it again'); p.stop(); p.server.close();
  const fine = [], q = createFilesServer({ configPath: settings('c'), port: 0, exit: c => fine.push(c), limits: { look: 1500, looks: 4 } }); await q.listen(); await sleep(6500); assert.deepEqual(fine, [], 'Working: left alone'); q.stop(); q.server.close(); q.server.closeAllConnections();
}

{ // Itself, as Windows starts it: with its own log, once, and not again for a while after «إيقاف».
  const home = path.join(tmp, 'program'); fs.mkdirSync(home); for (const f of PROGRAM_FILES) fs.copyFileSync(path.join('public/helper', f), path.join(home, f));
  const log = path.join(home, 'mawatheeq-files.log'), flag = path.join(home, STOPPED), probe = http.createServer(); await new Promise(r => probe.listen(0, '127.0.0.1', r)); const port = probe.address().port; await new Promise(r => probe.close(r));
  const start = (hidden = true) => { const c = spawn(process.execPath, [path.join(home, 'mawatheeq-files.mjs')], { env: { ...process.env, MAWATHEEQ_FILES_PORT: String(port), ...(hidden ? { MAWATHEEQ_FILES_LOG: log } : {}) } }); c.out = ''; c.stdout.on('data', x => c.out += x); c.stderr.on('data', x => c.out += x); c.end = new Promise(r => c.on('close', r)); return c; };
  const up = () => status(port).then(s => s.version, () => ''), post = what => fetch(`http://127.0.0.1:${port}/${what}`, { method: 'POST', headers: { Origin: 'http://127.0.0.1:' + port } });
  const first = start(); await until(up, 'running'); await until(() => fs.existsSync(log) && fs.readFileSync(log, 'utf8').includes('يعمل هذا الجهاز منذ'), 'its own log');
  const lines = fs.readFileSync(log, 'utf8'); const second = start(); assert.equal(await second.end, 3, 'A second copy stops, for good'); assert.equal(second.out, ''); assert.equal(fs.readFileSync(log, 'utf8'), lines, 'and writes nothing, every few minutes, all day');
  const seen = start(false); assert.equal(await seen.end, 3); assert.match(seen.out, /يعمل بالفعل/, 'In a window of its own it says why');
  await post('stop'); assert.equal(await first.end, 3); assert.ok(fs.existsSync(flag)); assert.equal(await start().end, 3, 'Stopped from its window: Windows does not bring it back within minutes');
  const old = new Date(Date.now() - 13 * 3600_000); fs.utimesSync(flag, old, old); const next = start(); await until(up, 'back by itself half a day later'); assert.ok(!fs.existsSync(flag)); await post('restart'); assert.equal(await next.end, 0, 'Started again by its runner');
  // Windows started since: a stop from before does not count. Its shortcut takes it away at once.
  fs.writeFileSync(flag, ''); assert.equal(keptStopped(home), true); assert.equal(keptStopped(home, Date.now() + 60_000, 30), false); fs.rmSync(flag); assert.equal(keptStopped(home), false);
  const hand = (fs.writeFileSync(flag, ''), start(false)); await until(up, 'started by hand'); assert.ok(!fs.existsSync(flag)); await post('restart'); await hand.end;
}

{ // What Windows is given: a runner with no shared log, the task that looks every five minutes, the shortcut.
  const run = runnerCmd('C:\\Mawatheeq\\Files\\node\\node.exe'); assert.ok(!run.includes('>>'), 'A log opened by the runner is locked for the next copy'); assert.match(run, /set "MAWATHEEQ_FILES_LOG=C:\\Mawatheeq\\Files\\mawatheeq-files\.log"\r\n/);
  assert.match(run, /:loop\r\n"C:\\Mawatheeq\\Files\\node\\node\.exe" mawatheeq-files\.mjs\r\nif %errorlevel%==3 exit \/b 0\r\ntimeout \/t 5 \/nobreak >nul\r\ngoto loop/); assert.notEqual(RUNNER, 'run-mawatheeq-files.cmd', 'The runner still open from before is never written over');
  const vbs = 'C:\\Mawatheeq\\Files\\start-hidden.vbs', a = keepArgs(vbs); assert.equal(a.join(' '), `/create /tn ${KEEP} /sc minute /mo 5 /tr wscript.exe //B //Nologo ${vbs} /f`); assert.notEqual(KEEP, TASK); assert.ok(!/ru|rp/.test(a.filter(x => /^\/r/.test(x)).join()), 'No account or password');
  const x = taskXml({ user: 'PC\\A', launcher: vbs, every: 5 }); assert.match(x, /<TimeTrigger><Repetition><Interval>PT5M<\/Interval><StopAtDurationEnd>false<\/StopAtDurationEnd><\/Repetition><StartBoundary>/, 'Every five minutes, without end'); assert.ok(!/LogonTrigger|Password/.test(x)); assert.match(x, /<DisallowStartIfOnBatteries>false</); assert.match(x, /<MultipleInstancesPolicy>IgnoreNew</);
  const o = openWindowVbs(vbs); assert.ok(o.indexOf('DeleteFile "C:\\Mawatheeq\\Files\\stopped"') > 0 && o.indexOf('DeleteFile') < o.indexOf('start-hidden')); assert.match(launcherVbs('C:\\r.cmd'), /, 0, False/);
}
site.close(); site.closeAllConnections(); fs.rmSync(tmp, { recursive: true, force: true });
console.log('Passed files program coming back: a server or a folder that never answers is given up in its time and tried again, what was asked meanwhile is answered with why, a stuck round starts it again, a second copy stops without a word, «إيقاف» kept for half a day or until Windows starts, and a task every five minutes beside the one at sign-in.');
process.exit(0);
