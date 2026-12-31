// The Node-only set-up of «برنامج الملفات» (owner, 23 November 2026: PowerShell is blocked by group policy on the
// office PC): the configure step hands the folders and the connection code to the running program, one folder at a
// time so a wrong path does not lose the others; mapped drive letters become network paths; the scheduled task has no
// time limit and restarts.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createFilesServer } from '../public/helper/mawatheeq-files.mjs';
import { taskXml, runnerCmd, launcherVbs, replaceRunning, mappedDrives, cleanPath, CODE } from '../public/helper/setup-mawatheeq-files.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mawatheeq-setup-'));
const scans = path.join(tmp, 'Scans'), daily = path.join(tmp, 'Daily scans');
fs.mkdirSync(scans); fs.mkdirSync(daily);
const configPath = path.join(tmp, 'mawatheeq-files.json');
const { server, listen, stop } = createFilesServer({ configPath, port: 0, bridgeLoop: false });
const port = await listen();
const site = http.createServer((req, res) => {
  if (req.url === '/app-config.json') res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ supabaseUrl: 'https://example.supabase.co', supabasePublishableKey: 'sb_publishable_test-key' }));
  else res.writeHead(404).end();
});
await new Promise(r => site.listen(0, '127.0.0.1', r));
const script = path.resolve('public/helper/setup-mawatheeq-files.mjs');

function setup(step, input) {
  return new Promise(resolve => {
    const child = spawn(process.execPath, [script, step], { env: { ...process.env, MAWATHEEQ_FILES_PORT: String(port), MAWATHEEQ_SITE: 'http://127.0.0.1:' + site.address().port, MAWATHEEQ_SETUP_WAIT: '0' } });
    let out = ''; child.stdout.on('data', c => out += c); child.stderr.on('data', c => out += c);
    child.on('close', code => resolve({ code, out }));
    child.stdin.end(input);
  });
}

const id = '0f1e2d3c-4b5a-4968-8776-655443322110', key = 'ab'.repeat(32);
// Inbox: a pasted path in quotes; daily: kept empty; cases: a folder that does not exist; orders: a good one.
let r = await setup('configure', [`"${scans}"`, '', path.join(tmp, 'missing'), daily, `${id}.${key}`, ''].join('\r\n'));
assert.equal(r.code, 0, r.out);
const saved = JSON.parse(fs.readFileSync(configPath, 'utf8'));
assert.equal(saved.roots.inbox, scans, 'a pasted path in quotes is saved without them');
assert.equal(saved.roots.orders, daily, 'a good folder after a wrong one is still saved');
assert.equal(saved.roots.cases, undefined, 'a folder that does not exist is not saved');
assert.match(r.out, /NOT SAVED/, 'a wrong folder is reported');
assert.deepEqual({ ...saved.bridge }, { url: 'https://example.supabase.co', apikey: 'sb_publishable_test-key', key, id }, 'the code and the site settings reach the program');
assert.match(r.out, /Link to the other branches: starting/);

// Enter everywhere keeps everything; a wrong code is refused and changes nothing.
r = await setup('configure', ['', '', '', '', 'not-a-code', ''].join('\n'));
assert.equal(r.code, 1); assert.match(r.out, /not a connection code/);
assert.deepEqual(JSON.parse(fs.readFileSync(configPath, 'utf8')), saved, 'nothing changes when only Enter is pressed and the code is wrong');

// Not running: says to install first.
stop(); await new Promise(r => server.close(r));
r = await setup('configure', '\n\n\n\n\n');
assert.equal(r.code, 1); assert.match(r.out, /not running on this PC/);

// Paths and the scheduled task.
const drives = mappedDrives('Status       Local     Remote                    Network\r\n-----\r\nOK           Z:        \\\\SRV\\Office              Microsoft Windows Network\r\nUnavailable  Y:        \\\\SRV2\\Scan Share         Microsoft Windows Network\r\n');
assert.deepEqual(drives, { Z: '\\\\SRV\\Office', Y: '\\\\SRV2\\Scan Share' });
// As on the Kuwait PC: a 24-letter share runs into the network's name with one space; the remembered drives win.
const kuwait = 'Status       Local     Remote                    Network\r\n\r\n-------------------------------------------------------------------------------\r\nOK           X:        \\\\192.168.1.10\\scanx      Microsoft Windows Network\r\nOK           Y:        \\\\192.168.1.10\\xerox scan Microsoft Windows Network\r\nOK           W:        \\\\192.168.1.10\\a very long share name here\r\n                                                Microsoft Windows Network\r\nThe command completed successfully.\r\n';
assert.deepEqual(mappedDrives(kuwait), { X: '\\\\192.168.1.10\\scanx', Y: '\\\\192.168.1.10\\xerox scan', W: '\\\\192.168.1.10\\a very long share name here' });
const reg = '\r\nHKEY_CURRENT_USER\\Network\\Y\r\n    RemotePath    REG_SZ    \\\\192.168.1.10\\xerox scan\r\n\r\nHKEY_CURRENT_USER\\Network\\Z\r\n    RemotePath    REG_SZ    \\\\SRV\\Other\r\n\r\nEnd of search: 2 match(es) found.\r\n';
assert.deepEqual(mappedDrives('', reg), { Y: '\\\\192.168.1.10\\xerox scan', Z: '\\\\SRV\\Other' });
assert.equal(mappedDrives('OK           Z:        \\\\SRV\\Office              Microsoft Windows Network', reg).Z, '\\\\SRV\\Other', 'the remembered drive wins');
assert.equal(cleanPath('Y:\\المسح اليومي', mappedDrives(kuwait)), '\\\\192.168.1.10\\xerox scan\\المسح اليومي');
assert.equal(cleanPath('"Z:\\Scans\\Daily\\"', drives), '\\\\SRV\\Office\\Scans\\Daily', 'a mapped drive becomes its network path');
assert.equal(cleanPath('Z:', drives), '\\\\SRV\\Office');
assert.equal(cleanPath('  \\\\SRV\\Office\\Inbox  ', drives), '\\\\SRV\\Office\\Inbox');
assert.ok(CODE.test(`${id}.${key}`) && !CODE.test(key));
// No account or password asked (owner, 2 December 2026): started at this account's sign-in, as that account, hidden.
const boot = taskXml({ user: 'OFFICE\\Clerk & Co', launcher: 'C:\\Mawatheeq\\Files\\start-hidden.vbs' });
assert.match(boot, /<LogonTrigger><Enabled>true<\/Enabled><UserId>OFFICE\\Clerk &amp; Co<\/UserId><\/LogonTrigger>/); assert.match(boot, /<LogonType>InteractiveToken<\/LogonType>/);
assert.ok(!/Password|BootTrigger/.test(boot), 'no password and no start before sign-in'); assert.match(boot, /<RunLevel>LeastPrivilege<\/RunLevel>/, 'no administrator needed');
assert.match(taskXml({ user: 'PC\\A', launcher: 'C:\\l.vbs', admin: true }), /<RunLevel>HighestAvailable<\/RunLevel>/);
assert.match(boot, /<Command>wscript.exe<\/Command>/, 'no window'); assert.equal(launcherVbs('C:\\a b\\r.cmd'), 'CreateObject("WScript.Shell").Run """C:\\a b\\r.cmd""", 0, False\r\n');
assert.match(boot, /<ExecutionTimeLimit>PT0S<\/ExecutionTimeLimit>/, 'no three-day limit');
assert.match(boot, /<RestartOnFailure><Interval>PT1M<\/Interval><Count>999<\/Count><\/RestartOnFailure>/);
assert.match(boot, /<Arguments>&quot;C:\\Mawatheeq\\Files\\start-hidden.vbs&quot;<\/Arguments>/);
// Updating over a copy its hidden runner brings back: taken as updated, with nothing asked; an older one is asked about.
{
  const go = async (versions) => { let up = 0, asked = 0, killed = 0; const wait = async () => {};
    const end = await replaceRunning({ want: '1.8.1', wait, listener: () => versions[up] ? '42' : '', kill: () => { killed++; up++; }, status: async () => ({ version: versions[up] }), ask: async () => { asked++; } });
    return { end, asked, killed }; };
  assert.deepEqual(await go(['1.6.1', '1.8.1']), { end: 'updated', asked: 0, killed: 1 });
  assert.deepEqual(await go(['1.8.1', '1.8.1']), { end: 'updated', asked: 0, killed: 1 });
  assert.deepEqual(await go(['1.6.1']), { end: 'stopped', asked: 0, killed: 1 });
  assert.deepEqual(await go([]), { end: 'stopped', asked: 0, killed: 0 });
  assert.deepEqual(await go(['1.6.1', '1.6.1', '1.8.1']), { end: 'updated', asked: 1, killed: 2 });
}
const runner = runnerCmd('C:\\Program Files\\nodejs\\node.exe');
assert.match(runner, /\r\n"C:\\Program Files\\nodejs\\node.exe" mawatheeq-files.mjs\r\n/, 'its log is its own to write (scripts/verify-files-alive.mjs)');
assert.match(runner, /if %errorlevel%==3 exit \/b 0/); assert.ok(runner.includes('\r\n'));
// The batch files start Node only: nothing of PowerShell is left in the set-up.
for (const f of ['install', 'configure', 'uninstall']) {
  const bat = fs.readFileSync(`public/helper/${f}-mawatheeq-files.bat`, 'utf8');
  assert.ok(!/powershell/i.test(bat), f + ' needs no PowerShell'); assert.match(bat, new RegExp(`setup-mawatheeq-files.mjs" ${f}`));
}
assert.ok(!fs.readdirSync('public/helper').some(f => f.endsWith('.ps1')));
await new Promise(r => site.close(r));
fs.rmSync(tmp, { recursive: true, force: true });
console.log('Passed files set-up without PowerShell: folders one at a time (quotes trimmed, a wrong one reported and the rest kept), mapped drives turned into network paths, the connection code with the site settings, Enter keeps everything, a wrong code changes nothing, not running explained, a hidden start at sign-in with no account or password asked, no time limit, restarting.');
