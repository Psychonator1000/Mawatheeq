#!/usr/bin/env node
// Mawatheeq Files: install, set up and remove, with Node.js only (owner, 23 November 2026: the office PC in Kuwait
// blocks PowerShell by group policy, so the first install and set-up tools could not run there). Started by
// install-mawatheeq-files.bat, configure-mawatheeq-files.bat and uninstall-mawatheeq-files.bat next to this file.
//
//   node setup-mawatheeq-files.mjs install     (as administrator) puts mawatheeq-files.mjs in C:\Mawatheeq\Files and
//                                              has Windows start it with the computer, hidden, before anyone signs in;
//   node setup-mawatheeq-files.mjs configure   asks for the four folders and the connection code made in Mawatheeq
//                                              (Files > the setup steps > «إنشاء رمز ربط») and hands them to the
//                                              program running on this PC;
//   node setup-mawatheeq-files.mjs uninstall   (as administrator) stops it starting with Windows, and stops it now.
//
// It only talks to the program on this PC (127.0.0.1) and reads the site's public settings (the server's address).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const TASK = 'Mawatheeq Files';
export const HOME = 'C:\\Mawatheeq\\Files';
export const LABELS = { inbox: 'Inbox from the scanner (الوارد)', daily: 'Daily scans (المسح اليومي)', cases: 'Case files (ملفات القضايا)', orders: 'Payment orders (أوامر الأداء)' };
export const CODE = /^([0-9a-f-]{36})\.([a-f0-9]{64})$/;
const ORIGIN = 'https://mawatheeq.pages.dev';
const PORT = Number(process.env.MAWATHEEQ_FILES_PORT) || 47821;
const SITE = process.env.MAWATHEEQ_SITE || ORIGIN;
const WAIT = Number(process.env.MAWATHEEQ_SETUP_WAIT ?? 20);

const xml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/**
 * The scheduled task, as Windows Task Scheduler reads it. With a password it starts at boot, hidden, before anyone
 * signs in; without one (an account Windows cannot keep a password for) it starts when that account signs in, minimised.
 * No time limit (schtasks alone would stop it after three days) and it is started again if it ever fails.
 */
export function taskXml({ user, runner, home = HOME, atLogon = false }) {
  const trigger = atLogon ? `<LogonTrigger><Enabled>true</Enabled><UserId>${xml(user)}</UserId></LogonTrigger>` : '<BootTrigger><Enabled>true</Enabled></BootTrigger>';
  const args = atLogon ? `/c start "" /min "${runner}"` : `/c "${runner}"`;
  return `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>Mawatheeq Files: the office folders for Mawatheeq, also from the other branches.</Description></RegistrationInfo>
  <Triggers>${trigger}</Triggers>
  <Principals><Principal id="Author"><UserId>${xml(user)}</UserId><LogonType>${atLogon ? 'InteractiveToken' : 'Password'}</LogonType><RunLevel>HighestAvailable</RunLevel></Principal></Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <StartWhenAvailable>true</StartWhenAvailable>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <RestartOnFailure><Interval>PT1M</Interval><Count>999</Count></RestartOnFailure>
    <Enabled>true</Enabled>
  </Settings>
  <Actions Context="Author"><Exec><Command>cmd.exe</Command><Arguments>${xml(args)}</Arguments><WorkingDirectory>${xml(home)}</WorkingDirectory></Exec></Actions>
</Task>
`;
}

/** The runner: starts the program, and again after 5 seconds whenever it stops (code 3: another copy already runs). */
export const runnerCmd = (node, home = HOME) => ['@echo off', `cd /d "${home}"`, ':loop', `"${node}" mawatheeq-files.mjs >> "${home}\\mawatheeq-files.log" 2>&1`, 'if %errorlevel%==3 exit /b 0', 'timeout /t 5 /nobreak >nul', 'goto loop', ''].join('\r\n');

/**
 * Mapped drives, so «Z:\Scans» can be given as the network path the program (started with Windows) sees. From the
 * drives Windows remembers (reg query HKCU\Network /s /v RemotePath), else from «net use», whose columns can run into
 * each other (a 24-letter share is followed by one space and the network's name: seen on the Kuwait PC).
 */
export function mappedDrives(netUse, registry = '') {
  const map = {};
  for (const line of String(netUse).split(/\r?\n/)) {
    const m = line.match(/(?:^|\s)([A-Za-z]):\s+(\\\\.+)$/);
    if (!m) continue;
    let remote = m[2].replace(/\s+(Microsoft Windows Network|Web Client Network|Microsoft Terminal Services|NFS Network|VirtualBox Shared Folders)\s*$/i, '').trimEnd();
    remote = remote.split(/\s{2,}/)[0];
    if (/^\\\\[^\\]+\\/.test(remote)) map[m[1].toUpperCase()] = remote.replace(/\\+$/, '');
  }
  let key = '';
  for (const line of String(registry).split(/\r?\n/)) {
    const k = line.match(/\\Network\\([A-Za-z])\s*$/i); if (k) { key = k[1].toUpperCase(); continue; }
    const v = line.match(/^\s*RemotePath\s+REG_(?:EXPAND_)?SZ\s+(\\\\.+?)\s*$/i); if (v && key) map[key] = v[1].replace(/\\+$/, '');
  }
  return map;
}
/** A folder as typed or pasted: quotes and spaces trimmed, and a mapped drive letter turned into its network path. */
export function cleanPath(typed, drives = {}) {
  let p = String(typed || '').trim().replace(/^"(.*)"$/, '$1').trim().replace(/[\\/]+$/, '');
  const d = p.match(/^([A-Za-z]):(?:[\\/](.*))?$/);
  if (d && drives[d[1].toUpperCase()]) p = drives[d[1].toUpperCase()] + (d[2] ? '\\' + d[2].replace(/\//g, '\\') : '');
  if (/^[A-Za-z]:$/.test(p)) p += '\\';
  return p;
}

// ---- Talking to the program on this PC ----
function local(method, pathname, body) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : Buffer.from(JSON.stringify(body), 'utf8');
    const req = http.request({ host: '127.0.0.1', port: PORT, method, path: pathname, timeout: 15000, headers: { Origin: ORIGIN, ...(data ? { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': data.length } : {}) } }, res => {
      const chunks = []; res.on('data', c => chunks.push(c)); res.on('end', () => {
        let out = {}; try { out = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { /* not JSON */ }
        if (res.statusCode >= 400) reject(Object.assign(new Error(out.error || 'HTTP ' + res.statusCode), { status: res.statusCode })); else resolve(out);
      });
    });
    req.on('timeout', () => req.destroy(new Error('no answer')));
    req.on('error', reject); if (data) req.write(data); req.end();
  });
}
const status = () => local('GET', '/status');
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---- Questions in the black window ----
const lines = [], waiting = [];
let buffer = '', hiddenMode = null;
let listening = false;
function listen() {
  if (listening) return; listening = true;
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', chunk => {
    if (hiddenMode) { hiddenMode(chunk); return; }
    buffer += chunk; let i;
    while ((i = buffer.search(/\r?\n/)) >= 0) { const line = buffer.slice(0, i); buffer = buffer.slice(i + (buffer[i] === '\r' ? 2 : 1)); (waiting.shift() || (l => lines.push(l)))(line); }
  });
  process.stdin.on('end', () => { if (buffer) { (waiting.shift() || (l => lines.push(l)))(buffer); buffer = ''; } while (waiting.length) waiting.shift()(''); });
}
function ask(question) {
  listen(); process.stdout.write(question);
  process.stdin.resume();
  return new Promise(resolve => { if (lines.length) resolve(lines.shift()); else waiting.push(resolve); }).then(l => { process.stdin.pause(); return l.trim(); });
}
/** A password, shown as stars. */
function askHidden(question) {
  if (!process.stdin.isTTY) return ask(question);
  listen(); process.stdout.write(question);
  return new Promise(resolve => {
    let typed = '';
    process.stdin.setRawMode(true); process.stdin.resume();
    hiddenMode = chunk => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') { process.stdin.setRawMode(false); process.stdin.pause(); hiddenMode = null; process.stdout.write('\n'); resolve(typed); return; }
        if (ch === '\u0003') { process.stdout.write('\n'); process.exit(1); }
        if (ch === '\b' || ch === '\u007f') { if (typed) { typed = typed.slice(0, -1); process.stdout.write('\b \b'); } continue; }
        if (ch >= ' ') { typed += ch; process.stdout.write('*'); }
      }
    };
  });
}

// ---- Windows ----
const run = (cmd, args, opts = {}) => spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, ...opts });
const isAdmin = () => run('net', ['session']).status === 0;
const taskExists = () => run('schtasks', ['/query', '/tn', TASK]).status === 0;
/** The process listening on the program's port, if any. */
function listener() {
  const out = run('netstat', ['-ano', '-p', 'tcp']).stdout || '';
  for (const line of out.split(/\r?\n/)) { const m = line.trim().split(/\s+/); if (m.length >= 5 && m[1] === '127.0.0.1:' + PORT && /LISTEN/i.test(m[3])) return m[4]; }
  return '';
}
/** Stops a copy of the program already running (a task from before, or the black window of start-mawatheeq-files.bat). */
async function stopRunning() {
  if (taskExists()) run('schtasks', ['/end', '/tn', TASK]);
  for (let round = 0; round < 3; round++) {
    await sleep(1500);
    const pid = listener(); if (!pid) return;
    run('taskkill', ['/pid', pid, '/f', '/t']);
    await sleep(7000);
    if (!listener()) return;
    await ask('Mawatheeq Files is still running in another window (start-mawatheeq-files.bat). Close that black window, then press Enter here. ');
  }
}

async function install() {
  if (process.platform !== 'win32') { console.log('This sets up Windows only.'); return 1; }
  if (!isAdmin()) { console.log('Right-click install-mawatheeq-files.bat and choose "Run as administrator".'); return 1; }
  const here = path.dirname(fileURLToPath(import.meta.url)), src = path.join(here, 'mawatheeq-files.mjs');
  if (!fs.existsSync(src)) { console.log('mawatheeq-files.mjs was not found next to this file. Download all the files into one folder first.'); return 1; }
  fs.mkdirSync(HOME, { recursive: true });
  if (path.resolve(here).toLowerCase() !== HOME.toLowerCase()) fs.copyFileSync(src, path.join(HOME, 'mawatheeq-files.mjs'));
  const runner = path.join(HOME, 'run-mawatheeq-files.cmd');
  fs.writeFileSync(runner, runnerCmd(process.execPath), 'ascii');

  const fallback = process.env.USERDOMAIN && process.env.USERNAME ? process.env.USERDOMAIN + '\\' + process.env.USERNAME : process.env.USERNAME || '';
  console.log('\nThe program needs the Windows account that opens the office folders (the account normally used on this PC).');
  const user = (await ask(`Account [${fallback}]: `)) || fallback;
  const password = await askHidden('Password of that account (Windows keeps it, only to start the program with the computer): ');
  const file = path.join(HOME, 'task.xml');
  const register = (atLogon) => {
    fs.writeFileSync(file, Buffer.from('\ufeff' + taskXml({ user, runner, atLogon }), 'utf16le'));
    // At sign-in the account is in the task itself; giving it here without a password would make Windows ask for one.
    const r = run('schtasks', ['/create', '/tn', TASK, '/xml', file, ...(atLogon ? [] : ['/ru', user, '/rp', password]), '/f']);
    fs.rmSync(file, { force: true });
    return r;
  };
  let r = register(false), atLogon = false;
  if (r.status !== 0) {
    console.log('\nWindows did not accept that account and password: ' + (r.stderr || r.stdout || '').trim());
    const again = (await ask('Start it instead whenever this account signs in (no password needed; it waits for the sign-in after a restart)? (Y/N) ')).toLowerCase();
    if (!again.startsWith('y')) { console.log('Nothing was installed. Run this again with the right password.'); return 1; }
    r = register(true); atLogon = true;
    if (r.status !== 0) { console.log('Windows refused the task: ' + (r.stderr || r.stdout || '').trim()); return 1; }
  }
  // Only now, with the task in place, the copy running so far (a black window, or a task from before) is stopped.
  console.log('Stopping the copy running so far...');
  await stopRunning();
  run('schtasks', ['/run', '/tn', TASK]);
  // The other branches reach the folders only while this PC is awake.
  run('powercfg', ['/change', 'standby-timeout-ac', '0']); run('powercfg', ['/change', 'hibernate-timeout-ac', '0']);
  let s = null;
  for (let i = 0; i < 20 && !s; i++) { await sleep(1000); s = await status().catch(() => null); }
  console.log('');
  if (!s) { console.log('Installed, but the program has not answered yet. Look at ' + HOME + '\\mawatheeq-files.log, or restart the PC and run configure-mawatheeq-files.bat.'); return 1; }
  console.log(`Done. Mawatheeq Files ${s.version} now runs with this computer${atLogon ? ' (from when this account signs in)' : ', hidden,'} and starts again by itself if it stops.`);
  console.log('Next: double-click configure-mawatheeq-files.bat to choose the four folders and paste the connection code.');
  return 0;
}

async function configure() {
  let s = await status().catch(() => null);
  if (!s) { console.log('Mawatheeq Files is not running on this PC. Run install-mawatheeq-files.bat (as administrator) first.'); return 1; }
  console.log(`Mawatheeq Files ${s.version} is running on this PC.\n`);
  const drives = process.platform === 'win32' ? mappedDrives(run('net', ['use']).stdout, run('reg', ['query', 'HKCU\\Network', '/s', '/v', 'RemotePath']).stdout) : {};
  console.log('The four folders: type or paste the full network path of each, such as \\\\SERVER\\Share\\Scans.');
  console.log('Press Enter without typing to keep what is set now.\n');
  for (const k of Object.keys(LABELS)) {
    const now = s.roots?.[k]?.path || '';
    const typed = await ask(`${LABELS[k]}\n  now: ${now || '(not set)'}${now ? (s.roots[k].ok ? ' - OK' : ' - NOT REACHABLE') : ''}\n  new: `);
    if (!typed) { console.log(''); continue; }
    const p = cleanPath(typed, drives);
    if (p !== typed.replace(/^"(.*)"$/, '$1').trim()) console.log('  using: ' + p);
    try { s = await local('PUT', '/roots', { [k]: p }); console.log('  ' + (s.roots[k].ok ? 'OK' : 'saved, but NOT REACHABLE') + '\n'); }
    catch (e) { console.log('  NOT SAVED' + (e.status === 400 ? ' (this PC cannot find that folder)' : '') + ': ' + e.message + '\n'); }
  }

  const code = await ask('Connection code made in Mawatheeq (Files > «إنشاء رمز ربط» > copy; right-click here to paste).\nPress Enter without pasting to keep the current link: ');
  if (code) {
    const m = code.replace(/\s+/g, '').match(CODE);
    if (!m) { console.log('That is not a connection code. Copy it again from Mawatheeq and run this again.'); return 1; }
    let app;
    try { const res = await fetch(SITE + '/app-config.json'); app = await res.json(); }
    catch (e) { console.log('Could not read Mawatheeq\'s settings from ' + SITE + ': ' + e.message); return 1; }
    try { s = await local('PUT', '/bridge', { url: app.supabaseUrl, apikey: app.supabasePublishableKey, id: m[1], key: m[2] }); }
    catch (e) { console.log('The program refused the code: ' + e.message); return 1; }
    for (let i = 0; i < WAIT && s.bridge?.state !== 'on' && !s.bridge?.error; i++) { await sleep(1000); s = await status().catch(() => s); }
  }
  console.log('\nFolders:');
  for (const k of Object.keys(LABELS)) console.log(`  ${LABELS[k]}: ${s.roots?.[k]?.path || '(not set)'}${s.roots?.[k]?.path ? (s.roots[k].ok ? ' - OK' : ' - NOT REACHABLE') : ''}`);
  console.log('Link to the other branches: ' + (s.bridge?.on ? s.bridge.state : 'off') + (s.bridge?.error ? ' - ' + s.bridge.error : ''));
  if (s.bridge?.state === 'on') console.log('\nDone. The other branches can now open these folders, with no browser open on this PC.');
  return 0;
}

async function uninstall() {
  if (process.platform !== 'win32') { console.log('This removes the Windows set-up only.'); return 1; }
  if (!isAdmin()) { console.log('Right-click uninstall-mawatheeq-files.bat and choose "Run as administrator".'); return 1; }
  const had = taskExists();
  if (had) { run('schtasks', ['/end', '/tn', TASK]); run('schtasks', ['/delete', '/tn', TASK, '/f']); }
  await sleep(1500);
  const pid = listener(); if (pid) run('taskkill', ['/pid', pid, '/f', '/t']);
  console.log(had ? 'Mawatheeq Files no longer starts with Windows.' : 'Mawatheeq Files was not set to start with Windows.');
  console.log('Its folder ' + HOME + ' and its settings are left as they are; delete the folder by hand if it is no longer wanted.');
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const step = { install, configure, uninstall }[process.argv[2]];
  if (!step) { console.log('Use: node setup-mawatheeq-files.mjs install | configure | uninstall'); process.exit(1); }
  step().then(code => process.exit(code), e => { console.log('Stopped: ' + (e?.message || e)); process.exit(1); });
}
