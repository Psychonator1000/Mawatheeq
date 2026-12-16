// The files program as an app (owner, 16 December 2026: «turn it into an app with a ui so I can download it from my
// webapp»), with synthetic folders: its own window served on this computer, what that window may do (folders, the link
// with a code, update, restart, stop) and what other sites may not; and the one-file setup that installs it.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createFilesServer, PROGRAM_FILES, VERSION } from '../public/helper/mawatheeq-files.mjs';
import { openWindowVbs, shortcutsVbs, SHORTCUT } from '../public/helper/setup-mawatheeq-files.mjs';
import { HELPER_SETUP, HELPER_INSTALL_FILES } from '../lib/file-room.ts';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mawatheeq-window-'));
const home = path.join(tmp, 'program'); fs.mkdirSync(home);
for (const f of PROGRAM_FILES) fs.copyFileSync(path.join('public/helper', f), path.join(home, f));
const inbox = path.join(tmp, 'inbox'); fs.mkdirSync(inbox);
const SITE = 'https://site.example', exits = [], fetched = [];
const bump = v => v.replace(/\.(\d+)$/, (_, n) => '.' + (Number(n) + 1));
let siteVersion = VERSION;
const fetchImpl = async (url) => {
  fetched.push(url);
  if (url === SITE + '/app-config.json') return new Response(JSON.stringify({ supabaseUrl: 'https://synthetic.supabase.co', supabasePublishableKey: 'sb_publishable_x' }));
  if (url === SITE + '/helper/mawatheeq-files.mjs') return new Response(`export const VERSION = '${siteVersion}';\nexport function createFilesServer() {}\n`);
  if (url.startsWith(SITE + '/helper/')) return new Response('new ' + url.split('/').pop());
  return new Response('', { status: 404 });
};
const { server, listen } = createFilesServer({ configPath: path.join(tmp, 'config.json'), port: 0, fetchImpl, bridgeLoop: false, site: SITE, home, exit: c => exits.push(c) });
const port = await listen(), self = `http://127.0.0.1:${port}`;
function call(method, url, { body, origin, fetchSite } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: url, headers: { Host: `127.0.0.1:${port}`, ...(origin ? { Origin: origin } : {}), ...(fetchSite ? { 'Sec-Fetch-Site': fetchSite } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) } }, res => {
      const c = []; res.on('data', x => c.push(x)); res.on('end', () => { const text = Buffer.concat(c).toString('utf8'); resolve({ status: res.statusCode, headers: res.headers, text, data: res.headers['content-type']?.includes('json') ? JSON.parse(text) : null }); });
    });
    req.on('error', reject); if (body) req.write(JSON.stringify(body)); req.end();
  });
}
const wait = () => new Promise(r => setTimeout(r, 500));
try {
  // Its window: opened from the shortcut (the address bar), never inside another site's page.
  let r = await call('GET', '/', { fetchSite: 'none' });
  assert.equal(r.status, 200); assert.match(r.text, /برنامج الملفات/); assert.equal(r.headers['x-frame-options'], 'DENY');
  assert.match(r.headers['content-security-policy'], /frame-ancestors 'none'/); assert.match(r.headers['content-security-policy'], /connect-src 'self'/);
  assert.equal((await call('GET', '/', { fetchSite: 'cross-site' })).status, 403, 'Not for another site');
  // What it did lately: for its window, not for other sites.
  r = await call('GET', '/log', { fetchSite: 'same-origin' }); assert.equal(r.status, 200); assert.ok(Array.isArray(r.data));
  assert.equal((await call('GET', '/log', { fetchSite: 'cross-site' })).status, 403);
  assert.equal((await call('GET', '/log', { origin: 'https://evil.example' })).status, 403);
  // The folders, set from the window.
  r = await call('PUT', '/roots', { origin: self, body: { inbox, typed: true } });
  assert.equal(r.status, 200); assert.equal(r.data.roots.inbox.ok, true); assert.equal(r.data.home, home);
  assert.equal((await call('PUT', '/roots', { origin: 'https://evil.example', body: { inbox: tmp } })).status, 403);
  r = await call('GET', '/log', { fetchSite: 'same-origin' }); assert.ok(r.data.some(l => l.text === 'حُفظت المجلدات.'), 'Its window shows what it did');
  // Linked with the code made in Mawatheeq: the server's address read from the site.
  assert.equal((await call('POST', '/link', { origin: self, body: { code: 'not a code' } })).status, 400);
  const code = '11111111-2222-4333-8444-555555555555.' + 'ab'.repeat(32);
  r = await call('POST', '/link', { origin: self, body: { code: ' ' + code + '\n' } });
  assert.equal(r.status, 200); assert.equal(r.data.bridge.on, true); assert.equal(r.data.bridge.id, '11111111-2222-4333-8444-555555555555');
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, 'config.json'), 'utf8')).bridge.url, 'https://synthetic.supabase.co');
  assert.equal((await call('POST', '/link', { origin: 'https://app.mawatheeq.net', body: { code } })).status, 403, 'From its own window only');
  // Update: nothing newer, nothing done; a newer one replaces its files from the site, then it starts again.
  r = await call('GET', '/update', { fetchSite: 'same-origin' }); assert.deepEqual(r.data, { current: VERSION, latest: VERSION, newer: false });
  r = await call('POST', '/update', { origin: self }); assert.deepEqual(r.data, { version: VERSION, updated: false });
  assert.equal((await call('POST', '/update', { origin: 'https://app.mawatheeq.net' })).status, 403, 'Never from a web page');
  siteVersion = bump(VERSION);
  r = await call('POST', '/update', { origin: self }); assert.deepEqual(r.data, { version: siteVersion, updated: true });
  await wait(); assert.deepEqual(exits, [0], 'Started again after the update');
  assert.match(fs.readFileSync(path.join(home, 'mawatheeq-files.mjs'), 'utf8'), new RegExp(siteVersion.replace(/\./g, '\\.')));
  assert.equal(fs.readFileSync(path.join(home, 'mawatheeq-files-window.html'), 'utf8'), 'new mawatheeq-files-window.html');
  assert.ok(!fs.readdirSync(home).some(f => f.endsWith('.new')), 'Nothing half-written left');
  assert.ok(fetched.every(u => u.startsWith(SITE)), 'Only from Mawatheeq\'s own site');
  // Restart and stop, from its window only (stopping ends the loop that starts it again: code 3).
  assert.equal((await call('POST', '/stop', { origin: 'https://app.mawatheeq.net' })).status, 403);
  await call('POST', '/restart', { origin: self }); await call('POST', '/stop', { origin: self }); await wait();
  assert.deepEqual(exits, [0, 0, 3]);
} finally { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); }

// The one-file setup: Windows line endings, the pinned Node.js checked against its published checksum, the program's
// files from Mawatheeq's site, and the install that opens the window; no PowerShell.
{const cmd = fs.readFileSync('public/' + HELPER_SETUP, 'utf8');
 assert.ok(cmd.split('\n').slice(0, -1).every(l => l.endsWith('\r')), 'Windows line endings throughout');
 assert.match(cmd, /set "NODE_VER=v\d+\.\d+\.\d+"/); assert.match(cmd, /set "NODE_SHA=[0-9a-f]{64}"/);
 assert.match(cmd, /certutil -hashfile "%ZIP%" SHA256 \| findstr \/i \/x "%NODE_SHA%"/, 'Checked before it is used');
 assert.match(cmd, /https:\/\/nodejs\.org\/dist\/%NODE_VER%\/node-%NODE_VER%-win-x64\.zip/);
 assert.match(cmd, /set "SITE=https:\/\/app\.mawatheeq\.net"/);
 assert.ok(cmd.includes(`for %%f in (${PROGRAM_FILES.join(' ')})`), 'Every file of the program');
 assert.match(cmd, /setup-mawatheeq-files\.mjs" install --window/);
 assert.ok(!/powershell/i.test(cmd.split('\n').filter(l => !/^REM /.test(l)).join('\n')), 'No PowerShell: the office PC blocks it');
 assert.ok(HELPER_INSTALL_FILES.includes('helper/mawatheeq-files-window.html'), 'The manual install brings the window too');
 const opener = openWindowVbs('C:\\Mawatheeq\\Files\\start-hidden.vbs');
 assert.match(opener, /wscript\.exe ""C:\\Mawatheeq\\Files\\start-hidden\.vbs""/, 'Starts it if it is not running');
 assert.match(opener, /msedge --app=http:\/\/127\.0\.0\.1:47821\//); assert.match(opener, /If Err\.Number <> 0 Then/, 'Another browser when Edge is not there');
 const sc = shortcutsVbs('C:\\Mawatheeq\\Files\\open-window.vbs');
 assert.equal((sc.match(/CreateShortcut/g) || []).length, 1); assert.match(sc, /SpecialFolders\("Desktop"\), sh\.SpecialFolders\("Programs"\)/);
 assert.ok(sc.includes(`\\${SHORTCUT}.lnk`)); assert.match(shortcutsVbs('', 'C:\\x', true), /DeleteFile/);}
console.log('Passed files window: its own window opened from its shortcut (never inside another site), its log, folders and link with a code set from it, update from Mawatheeq\'s site only then started again, restart and stop from the window only; and the one-file setup (pinned Node.js checked against its checksum, every program file, no PowerShell).');
