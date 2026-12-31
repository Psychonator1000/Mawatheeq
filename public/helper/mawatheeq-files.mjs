#!/usr/bin/env node
// برنامج الملفات لمواثيق (Mawatheeq Files): lets «الملفات» work in any browser (Zen, Firefox, Chrome…), owner,
// 12 November 2026: «make me use zen as well … don't delete originals».
//
// It runs on an office computer that sees the network share, and works only inside the four folders set from the
// app (الوارد، المسح اليومي، ملفات القضايا، أوامر الأداء). It lists them, sends a file to the browser for a preview,
// copies a file into its place, and renames a file when asked. It never deletes or overwrites a file: a copy goes under
// a free name, a file already there with the same name and size is left as it is, and a new name already taken is refused.
//
// Safety: it listens on this computer only (127.0.0.1), answers only Mawatheeq's own pages, and refuses any path that
// leaves the folders it was given.
//
// From another branch (owner, 15 November 2026: «see the files and download them here from egypt»): only when it is
// allowed from the app, it also connects out to Mawatheeq's server with its own key, takes what a colleague elsewhere
// asks (a folder's listing, or one file) and sends it back in pieces. From afar nothing is ever written, moved or
// deleted, and nothing outside the four folders is reachable. Nobody can connect to this computer from outside.
//
// Usage: node mawatheeq-files.mjs          (Node.js 18 or later; no packages to install)
// Settings live in mawatheeq-files.json next to this file (the folders are chosen from the app).
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

export const VERSION = '1.9.1';
/** A piece of an answer sent to the server, and the largest file sent to another branch. */
export const CHUNK = 768 * 1024, MAX_REMOTE_FILE = 50 * 1024 * 1024;
/** The most moves, copies and renames one question from afar may carry (as the server allows). */
export const MAX_BATCH = 100;
export const ROOT_KEYS = ['inbox', 'daily', 'cases', 'orders'];
/** The day's folder of Mawatheeq's names (the app's KEPT_DIR). */
const KEPT_DIR = 'مواثيق';
const DEFAULT_PORT = 47821;
/** Mawatheeq's own site: its settings, and the program's newer versions for «تحديث». */
const DEFAULT_SITE = 'https://app.mawatheeq.net';
/** How long anything may take before it is given up (owner, 31 December 2026: «whenever the pc … shuts down then up again, it
 * doesn't connect automatically back to the files»; a question left on a dead connection had held it five minutes): a
 * word with the server, a piece of a file, whether a folder is there, and one answer. `looks`: how many times in a row
 * (every `look`) its work may be found not moving before it starts again. */
export const LIMITS = { call: 30_000, piece: 120_000, check: 8_000, answer: 300_000, look: 30_000, looks: 6 };
/** Left by «إيقاف» in its own folder, so the start-up that looks after it lets it be: until Windows starts again, its
 * shortcut is opened, or half a day has passed. */
export const STOPPED = 'stopped';
export function keptStopped(home, now = Date.now(), up = os.uptime()) {
  try { const at = fs.statSync(path.join(home, STOPPED)).mtimeMs; return at > now - up * 1000 && at > now - 12 * 3600_000; } catch { return false; }
}
const soon = (p, ms, otherwise) => { let t; return Promise.race([p, new Promise(r => { t = setTimeout(() => r(otherwise), ms); })]).finally(() => clearTimeout(t)); };
/** The program's files, all kept in its own folder and brought up to date together. */
export const PROGRAM_FILES = ['mawatheeq-files.mjs', 'setup-mawatheeq-files.mjs', 'mawatheeq-files-window.html'];
// The office's site on Cloudflare (owner, 17 November 2026) and, until it is retired, its first address on GitHub.
// The office's own address (its Cloudflare account, 1 December 2026) beside the first.
const DEFAULT_ORIGINS = ['https://mawatheeq-office.pages.dev', 'https://app.mawatheeq.net', 'http://localhost:8080', 'http://127.0.0.1:8080', 'http://localhost:4175', 'http://127.0.0.1:4175'];
const TYPES = { '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.tif': 'image/tiff', '.tiff': 'image/tiff', '.json': 'application/json' };

/** A folder or file name that stays inside its folder: no separators, no «.» or «..», nothing Windows refuses. */
export function safePart(p) {
  const s = String(p ?? '');
  if (!s || s === '.' || s === '..' || s.length > 200 || /[\\/:*?"<>|\u0000-\u001f]/.test(s)) throw Object.assign(new Error('اسم غير صالح: ' + s.slice(0, 40)), { status: 400 });
  return s;
}
/** «a/b/c» → ['a','b','c'], each part checked. */
/** `job` for each of `items`, at most `n` at a time; what they gave, in the items' order. */
async function together(items, n, job) {
  const out = new Array(items.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (next < items.length) { const i = next++; out[i] = await job(items[i]); } }));
  return out;
}
export const parts = p => String(p || '').split('/').filter(x => x !== '').map(safePart);

export function createFilesServer({ configPath, port = DEFAULT_PORT, origins = DEFAULT_ORIGINS, log: say = () => {}, fetchImpl = globalThis.fetch, bridgeLoop = true,
  site = DEFAULT_SITE, home = path.dirname(fileURLToPath(import.meta.url)), exit = code => process.exit(code), limits: given = {}, boot = false, askEarly = null } = {}) {
  const limits = { ...LIMITS, ...given };
  // What it did lately, for its own window (owner, 16 December 2026: «turn it into an app with a ui»).
  const recent = [], started = Date.now();
  // Whether it starts before anyone signs in to Windows: «on», «off», or '' where that is not for this copy to say.
  let early = boot ? 'on' : '';
  const log = m => { recent.push({ at: Date.now(), text: String(m) }); if (recent.length > 300) recent.shift(); say(m); };
  let config = { roots: {} };
  try { config = { roots: {}, ...JSON.parse(fs.readFileSync(configPath, 'utf8')) }; } catch { /* First run: no folders yet. */ }
  const allowed = new Set([...origins, ...(config.origins || [])]);
  const save = () => fs.writeFileSync(configPath, JSON.stringify(config, null, 2));

  async function rootDir(key) {
    if (!ROOT_KEYS.includes(key)) throw Object.assign(new Error('مجلد غير معروف.'), { status: 400 });
    const dir = config.roots[key];
    if (!dir) throw Object.assign(new Error('لم يُحدد هذا المجلد في برنامج الملفات بعد.'), { status: 409 });
    return dir;
  }
  /** The real path of a place inside a root; refuses anything that ends up outside it (links included). */
  async function inside(key, rel, { create = false } = {}) {
    const base = await rootDir(key), target = path.join(base, ...rel);
    if (create) await fsp.mkdir(target, { recursive: true });
    const [realBase, realTarget] = await Promise.all([fsp.realpath(base), fsp.realpath(target)]);
    const r = path.relative(realBase, realTarget);
    if (r.startsWith('..') || path.isAbsolute(r)) throw Object.assign(new Error('المسار خارج المجلد.'), { status: 403 });
    return realTarget;
  }
  /** Whether a folder is there now. One whose computer does not answer counts as not there after a moment, and is not
   * asked about again until it does: each question left waiting holds one of the few hands that also read the files. */
  const asked = new Map();
  function there(dir) {
    if (!dir) return false;
    if (!asked.has(dir)) asked.set(dir, fsp.stat(dir).then(s => s.isDirectory(), () => false).finally(() => asked.delete(dir)));
    return soon(asked.get(dir), limits.check, false);
  }
  async function status() {
    const roots = {}, ok = await Promise.all(ROOT_KEYS.map(k => there(config.roots[k])));
    ROOT_KEYS.forEach((k, i) => { roots[k] = { path: config.roots[k] || '', ok: ok[i] }; });
    return { app: 'mawatheeq-files', version: VERSION, home, started, boot, early, roots, bridge: { on: !!config.bridge?.key, id: config.bridge?.id || '', state: bridge.state, error: bridge.error, name: bridge.name } };
  }
  async function list(key, rel) {
    const dir = await inside(key, rel), found = (await fsp.readdir(dir, { withFileTypes: true })).filter(e => e.isFile() || e.isDirectory());
    // Several at a time (owner, 23 December 2026: «it takes that long?»): over a network share each answer is mostly
    // waiting, and one after another a folder of thousands took most of a minute.
    return (await together(found, 16, async e => {
      try { const s = await fsp.stat(path.join(dir, e.name)); return { name: e.name, kind: e.isDirectory() ? 'dir' : 'file', size: e.isDirectory() ? 0 : s.size, modified: Math.round(s.mtimeMs) }; }
      catch { return null; /* Gone or unreadable: left out. */ }
    })).filter(Boolean);
  }
  /** Copies a file into a folder (made if needed). Never overwrites: the same name and size is «already there», otherwise «name (2).pdf». The original stays. */
  async function copy(from, to, name) {
    const src = await inside(from.root, parts(from.path));
    const s = await fsp.stat(src);
    if (!s.isFile()) throw Object.assign(new Error('ليس ملفاً.'), { status: 400 });
    const dir = await inside(to.root, parts(to.path), { create: true }), want = safePart(name);
    const ext = path.extname(want), stem = want.slice(0, want.length - ext.length);
    for (let i = 1; i < 1000; i++) {
      const n = i === 1 ? want : `${stem} (${i})${ext}`, dest = path.join(dir, n);
      const there = await fsp.stat(dest).catch(() => null);
      if (there) { if (there.isFile() && there.size === s.size) return { name: n, copied: false }; continue; }
      try { await fsp.copyFile(src, dest, fs.constants.COPYFILE_EXCL); }
      catch (e) { if (e.code === 'EEXIST') continue; throw e; }
      // Keep the scan's own date, so a copy filed by day sorts and reads like the original.
      await fsp.utimes(dest, s.atime, s.mtime).catch(() => {});
      if ((await fsp.stat(dest)).size !== s.size) throw new Error('لم تكتمل نسخة الملف.');
      return { name: n, copied: true };
    }
    throw new Error('يوجد ملفات كثيرة بالاسم نفسه في هذا المجلد.');
  }
  /** A scan of «الوارد» moved into its day of «المسح اليومي» («25-11-2026», made if needed) (owner, 25 November 2026:
   * «add a button that MOVES (cuts) the files … to their appropriate daily scan»): the same name and size already there
   * (the automatic copy) and the inbox's own is only removed; another file of that name, «name (2).pdf». Never lost: the
   * scan is in its day before it leaves the inbox. */
  async function moveToDay(rel, day) {
    if (!/^\d{1,2}-\d{1,2}-\d{4}$/.test(String(day || ''))) throw Object.assign(new Error('يوم غير صالح.'), { status: 400 });
    // Scans only: the staff's Word and Excel files stay in the inbox (owner, 26 November 2026).
    if (path.extname(String(rel[rel.length - 1] || '')).toLowerCase() !== '.pdf') throw Object.assign(new Error('تُنقل ملفات PDF فقط.'), { status: 400 });
    const src = await inside('inbox', rel), s = await fsp.stat(src);
    if (!s.isFile()) throw Object.assign(new Error('ليس ملفاً.'), { status: 400 });
    const dir = await inside('daily', [day], { create: true }), want = path.basename(src);
    const ext = path.extname(want), stem = want.slice(0, want.length - ext.length);
    for (let i = 1; i < 1000; i++) {
      const n = i === 1 ? want : `${stem} (${i})${ext}`, dest = path.join(dir, n);
      const there = await fsp.stat(dest).catch(() => null);
      if (there) { if (there.isFile() && there.size === s.size) { await fsp.rm(src); log('نُقل من الوارد (موجود في يومه): ' + want); return { name: n, moved: true }; } continue; }
      try { await fsp.rename(src, dest); }
      catch (e) {
        // Another drive: copied, checked, then taken out of the inbox.
        if (e.code !== 'EXDEV') throw e;
        await fsp.copyFile(src, dest, fs.constants.COPYFILE_EXCL);
        await fsp.utimes(dest, s.atime, s.mtime).catch(() => {});
        if ((await fsp.stat(dest)).size !== s.size) { await fsp.rm(dest, { force: true }); throw new Error('لم يكتمل نقل الملف.'); }
        await fsp.rm(src);
      }
      log('نُقل من الوارد إلى ' + day + ': ' + n);
      return { name: n, moved: true };
    }
    throw new Error('يوجد ملفات كثيرة بالاسم نفسه في هذا اليوم.');
  }
  /** A Word paper made by the app, written into a folder (made if needed) (owner, 24 November 2026: the papers of a
   * delivery of payment orders saved in its own folder): one of that name replaced, or left as it was, as chosen. */
  async function writePaper(key, rel, name, buf, replace) {
    const want = safePart(name);
    if (path.extname(want).toLowerCase() !== '.docx') throw Object.assign(new Error('أوراق Word فقط.'), { status: 400 });
    if (buf.length > 20_000_000) throw Object.assign(new Error('الملف كبير جداً.'), { status: 413 });
    const dir = await inside(key, rel, { create: true }), dest = path.join(dir, want), there = await fsp.stat(dest).catch(() => null);
    if (there && !there.isFile()) throw Object.assign(new Error('يوجد مجلد بهذا الاسم.'), { status: 409 });
    if (there && !replace) return { name: want, written: false };
    // Written beside it first, then put in its place, so a cut never leaves half a paper.
    const part = dest + '.mawatheeq-part';
    await fsp.writeFile(part, buf);
    await fsp.rename(part, dest).catch(async e => { await fsp.rm(part, { force: true }); throw e; });
    return { name: want, written: true };
  }
  /** Another name for a file in its folder (owner, 15 November 2026: «make it so that I can rename files»): the same kind
   * of file, never over another file, nothing else moved. */
  async function rename(key, rel, from, to) {
    const a = safePart(from), b = safePart(to);
    if (path.extname(a).toLowerCase() !== path.extname(b).toLowerCase()) throw Object.assign(new Error('لا يتغير نوع الملف عند إعادة التسمية.'), { status: 400 });
    const src = await inside(key, [...rel, a]), st = await fsp.stat(src);
    if (!st.isFile()) throw Object.assign(new Error('ليس ملفاً.'), { status: 400 });
    if (a === b) return { name: b };
    const dest = path.join(path.dirname(src), b);
    if (a.toLowerCase() !== b.toLowerCase() && await fsp.stat(dest).catch(() => null)) throw Object.assign(new Error('يوجد ملف بهذا الاسم في المجلد.'), { status: 409 });
    await fsp.rename(src, dest);
    log('أُعيدت تسمية ملف: ' + a + ' ← ' + b);
    return { name: b };
  }
  /** The app's own small notes (which scan went where): only hidden «.mawatheeq…json» files, at the top of a folder. */
  async function writeNote(key, name, text) {
    if (!/^\.mawatheeq[a-z-]*\.json$/.test(name)) throw Object.assign(new Error('ملف غير مسموح.'), { status: 403 });
    if (String(text).length > 5_000_000) throw Object.assign(new Error('الملف كبير جداً.'), { status: 413 });
    try { JSON.parse(text); } catch { throw Object.assign(new Error('ملاحظة غير صالحة.'), { status: 400 }); }
    const dir = await inside(key, []), dest = path.join(dir, name), tmp = dest + '.tmp';
    await fsp.writeFile(tmp, text); await fsp.rename(tmp, dest);
    return { ok: true };
  }
  async function setRoots(body) {
    // Typed in its own window: a mapped drive («Z:\Scans») becomes the network path the program sees when it starts by itself.
    if (body?.typed && process.platform === 'win32') {
      const { mappedDrives, cleanPath } = await import(new URL('./setup-mawatheeq-files.mjs', import.meta.url).href);
      const { spawnSync } = await import('node:child_process'), run = (c, a) => spawnSync(c, a, { encoding: 'utf8', windowsHide: true }).stdout || '';
      const drives = mappedDrives(run('net', ['use']), run('reg', ['query', 'HKCU\\Network', '/s', '/v', 'RemotePath']));
      for (const k of ROOT_KEYS) if (typeof body[k] === 'string' && body[k].trim()) body[k] = cleanPath(body[k], drives);
    }
    const next = { ...config.roots };
    for (const k of ROOT_KEYS) if (typeof body?.[k] === 'string') {
      const p = body[k].trim();
      if (!p) { delete next[k]; continue; }
      if (!path.isAbsolute(p)) throw Object.assign(new Error(`اكتب المسار الكامل لمجلد ${k} (مثل Z:\\الوارد أو \\\\SERVER\\Share\\الوارد).`), { status: 400 });
      const st = await fsp.stat(p).catch(() => null);
      if (!st?.isDirectory()) throw Object.assign(new Error('لا يوجد مجلد بهذا المسار على هذا الجهاز: ' + p), { status: 400 });
      next[k] = p;
    }
    config.roots = next; save();
    log('حُفظت المجلدات.');
    return status();
  }

  // ---- answering another branch ---------------------------------------------------------------------------------
  const bridge = { state: 'off', error: '', name: '', hello: 0 };
  let timer = null, stopped = false;
  async function call(action, data = {}) {
    const b = config.bridge;
    const r = await fetchImpl(`${b.url}/rest/v1/rpc/mawatheeq_files_bridge`, { method: 'POST',
      headers: { apikey: b.apikey, Authorization: 'Bearer ' + b.apikey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_key: b.key, p_action: action, p_data: { version: VERSION, ...data } }),
      signal: AbortSignal.timeout(action === 'chunk' || action === 'upload' ? limits.piece : limits.call) });
    const text = await r.text(); let body = null;
    try { body = text ? JSON.parse(text) : null; } catch { /* Not JSON. */ }
    if (!r.ok) throw Object.assign(new Error(body?.message || 'تعذر الاتصال بالخادم (' + r.status + ').'), { code: body?.code });
    return body;
  }
  /** A folder's listing with its sub-folders' listings, `depth` levels down, at most `budget.n` entries in all. */
  async function tree(key, rel, depth, budget) {
    const entries = await list(key, rel);
    budget.n -= entries.length;
    if (depth > 0) await together(entries.filter(e => e.kind === 'dir' && !e.name.startsWith('.')), 6, async e => {
      if (budget.n <= 0) return;
      try { e.children = await tree(key, [...rel, e.name], depth - 1, budget); } catch { /* Unreadable: listed without. */ }
    });
    return entries;
  }
  const problem = e => e.code === 'ENOENT' ? 'الملف أو المجلد غير موجود.' : e.code === 'EACCES' || e.code === 'EPERM' ? 'لا يملك جهاز المكتب إذن الوصول إلى هذا المسار.' : e.message;
  async function send(id, buf, mime) {
    const chunks = Math.max(1, Math.ceil(buf.length / CHUNK));
    for (let n = 0; n < chunks; n++) await call('chunk', { id, n, data: buf.subarray(n * CHUNK, (n + 1) * CHUNK).toString('base64') });
    await call('done', { id, size: buf.length, chunks, mime });
  }
  /** A move, copy, kept name or rename asked from afar, as from this computer: what it gave, or why not. */
  async function perform(q) {
    // A file renamed from afar (owner, 16 November 2026): in the day's scans or a case's folder only, as from this computer.
    if (q.kind === 'rename') {
      const p = parts(q.path);
      if ((q.root !== 'daily' && q.root !== 'cases' && q.root !== 'orders') || !p.length) throw new Error('إعادة التسمية عن بُعد في المسح اليومي وملفات القضايا وأوامر الأداء فقط.');
      return await rename(q.root, p.slice(0, -1), p[p.length - 1], String(q.to || '').trim());
    }
    // A named scan of the day put in its case's folder too, under the same name, as from this computer.
    if (q.kind === 'copy') {
      const p = parts(q.path);
      if (q.root !== 'daily' || !p.length) throw new Error('النسخ عن بُعد من المسح اليومي إلى ملفات القضايا فقط.');
      return await copy({ root: 'daily', path: p.join('/') }, { root: 'cases', path: safePart(String(q.to || '').trim()) }, p[p.length - 1]);
    }
    // A scan of the day kept under Mawatheeq's name in that day's «مواثيق» folder (owner, 24 November 2026): the scan
    // itself is left as the office named it.
    if (q.kind === 'keep') {
      const p = parts(q.path);
      if (q.root !== 'daily' || p.length < 2) throw new Error('الحفظ باسم مواثيق في المسح اليومي فقط.');
      return await copy({ root: 'daily', path: p.join('/') }, { root: 'daily', path: [...p.slice(0, -1), KEPT_DIR].join('/') }, String(q.to || '').trim());
    }
    // A scan of the inbox moved into its day of the daily scans, as from this computer.
    if (q.kind === 'move') {
      const p = parts(q.path);
      if (q.root !== 'inbox' || !p.length) throw new Error('النقل عن بُعد من الوارد إلى المسح اليومي فقط.');
      return await moveToDay(p, String(q.to || '').trim());
    }
    throw new Error('طلب غير معروف.');
  }
  async function answer(q) {
    try {
      // The whole folder in one compressed answer (as the browser on the office computer sends it).
      if (q.kind === 'list') return await send(q.id, zlib.gzipSync(Buffer.from(JSON.stringify(await tree(q.root, parts(q.path), Math.min(4, Number(q.depth) || 0), { n: 200000 })))), 'application/json+gzip');
      if (['rename', 'copy', 'keep', 'move'].includes(q.kind)) return await send(q.id, Buffer.from(JSON.stringify(await perform(q))), 'application/json');
      // Many of those at once (owner, 14 December 2026): the list comes with the question, given once; each is done in
      // turn and answered on its own line, so one that cannot be done leaves the others done.
      if (q.kind === 'batch') {
        const { data } = await call('upload', { id: q.id });
        const ops = data ? JSON.parse(Buffer.from(data, 'base64').toString('utf8')) : null;
        if (!Array.isArray(ops) || !ops.length || ops.length > MAX_BATCH) throw new Error('القائمة غير صالحة.');
        const out = [];
        for (const op of ops) {
          try {
            if (!op || typeof op !== 'object' || !['rename', 'copy', 'keep', 'move'].includes(op.kind)) throw new Error('طلب غير معروف.');
            out.push({ ok: true, ...await perform({ kind: op.kind, root: op.root, path: op.path, to: op.to }) });
          } catch (e) { out.push({ ok: false, error: problem(e) }); }
        }
        log('رُتب من فرع آخر: ' + out.filter(x => x.ok).length + ' من ' + out.length);
        return await send(q.id, Buffer.from(JSON.stringify(out)), 'application/json');
      }
      // A Word paper from afar into a folder of the payment orders; the paper comes with the question, given once.
      if (q.kind === 'write') {
        const p = parts(q.path);
        if (q.root !== 'orders' || p.length < 2) throw new Error('حفظ الأوراق عن بُعد في مجلدات أوامر الأداء فقط.');
        const { data } = await call('upload', { id: q.id });
        if (!data) throw new Error('لم يصل الملف.');
        return await send(q.id, Buffer.from(JSON.stringify(await writePaper('orders', p.slice(0, -1), p[p.length - 1], Buffer.from(data, 'base64'), q.to === 'replace'))), 'application/json');
      }
      if (q.kind !== 'read') throw new Error('طلب غير معروف.');
      const file = await inside(q.root, parts(q.path)), st = await fsp.stat(file);
      if (!st.isFile()) throw new Error('ليس ملفاً.');
      if (st.size > MAX_REMOTE_FILE) throw new Error('الملف أكبر من 50 ميغابايت؛ افتحه من جهاز المكتب.');
      await send(q.id, await fsp.readFile(file), TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream');
      log('أُرسل إلى فرع آخر: ' + [q.root, q.path].join('/'));
    } catch (e) {
      await call('fail', { id: q.id, error: problem(e) }).catch(() => {});
    }
  }
  /** One round: say it is here (each minute, with which folders it has), then answer what is waiting. The wait before the next. */
  // Questions being answered now. New ones are taken while slow ones are still on their way (owner, 24 November 2026:
  // «super slow, slow loading, slow everything»: a batch waited for its slowest answer, a whole folder's listing or a
  // big file, before any other question was taken, so a colleague's clicks queued behind it for up to two minutes).
  const answering = new Set();
  const MAX_AT_ONCE = 8;
  async function tick() {
    if (!config.bridge?.key) { bridge.state = 'off'; return 5000; }
    try {
      if (Date.now() - bridge.hello > 60000) {
        const s = await status(), roots = {};
        for (const k of ROOT_KEYS) roots[k] = { label: s.roots[k].path ? path.win32.basename(s.roots[k].path) || s.roots[k].path : '', ok: s.roots[k].ok };
        bridge.name = (await call('hello', { roots }))?.name || ''; bridge.hello = Date.now();
      }
      if (answering.size >= MAX_AT_ONCE) return 300;
      const r = await call('next');
      if (bridge.state !== 'on') log('متصل بالخادم: يمكن فتح الملفات من الفروع.');
      bridge.state = 'on'; bridge.error = '';
      for (const q of r?.requests || []) { const p = soon(answer(q), limits.answer, 'late').then(async late => { if (late) await call('fail', { id: q.id, error: 'لم يصل رد من مجلد المكتب.' }).catch(() => {}); }).finally(() => answering.delete(p)); answering.add(p); }
      return answering.size || r?.requests?.length ? 300 : r?.busy ? 1000 : 4000;
    } catch (e) {
      const why = e.name === 'TimeoutError' || e.name === 'AbortError' ? 'لا رد من الخادم. تُعاد المحاولة.' : e.cause ? `تعذر الوصول إلى الخادم (${e.cause.code || e.cause.message || e.message}). تُعاد المحاولة.` : e.message;
      if (bridge.error !== why) log('الوصول من الفروع: ' + why);
      bridge.state = e.code === '28000' ? 'revoked' : 'error'; bridge.error = why;
      return e.code === '28000' ? 60000 : 10000;
    }
  }
  // Its work is looked at from beside it: a round that never ends (whatever holds it) starts the program again.
  let rounds = 0, seen = -1, still = 0, watch = null;
  function look() {
    if (!timer || stopped || !config.bridge?.key) { still = 0; return; }
    if (rounds !== seen) { seen = rounds; still = 0; return; }
    if (++still >= limits.looks) { still = 0; log('توقف العمل مع الخادم. يبدأ البرنامج من جديد.'); exit(1); }
  }
  function startBridge() {
    if (!bridgeLoop || timer || stopped || !config.bridge?.key || typeof fetchImpl !== 'function') return;
    if (!watch) { watch = setInterval(look, limits.look); watch.unref?.(); }
    const loop = async () => { const wait = await tick(); rounds++; if (stopped || !config.bridge?.key) { timer = null; return; } timer = setTimeout(loop, wait); timer.unref?.(); };
    timer = setTimeout(loop, 0); timer.unref?.();
  }
  /** Turned on (or off, with no key) from the app on this computer: the server's address, its public key, this computer's own key. */
  async function setBridge(body) {
    const key = String(body?.key || '');
    if (!key) { delete config.bridge; save(); bridge.state = 'off'; bridge.error = ''; log('أُوقف الوصول من الفروع.'); return status(); }
    if (!/^[a-f0-9]{64}$/.test(key) || !/^https:\/\/[^\s/]+$/.test(String(body.url || '')) || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(String(body.apikey || ''))) throw Object.assign(new Error('بيانات الاتصال غير صالحة.'), { status: 400 });
    config.bridge = { url: body.url, apikey: body.apikey, key, id: /^[0-9a-f-]{36}$/.test(String(body.id || '')) ? body.id : '' }; save(); bridge.hello = 0; bridge.state = 'starting'; bridge.error = '';
    log('سُمح بالوصول من الفروع.'); startBridge();
    return status();
  }

  /** Linked from its own window with the code made in Mawatheeq (Files > «إنشاء رمز ربط»): the server's address is read from the site. */
  async function linkWithCode(body) {
    const m = String(body?.code || '').replace(/\s+/g, '').match(/^([0-9a-f-]{36})\.([a-f0-9]{64})$/);
    if (!m) throw Object.assign(new Error('هذا ليس رمز ربط. انسخه من جديد من مواثيق.'), { status: 400 });
    const res = await fetchImpl(site + '/app-config.json'); if (!res.ok) throw new Error('تعذرت قراءة إعدادات مواثيق.');
    const app = await res.json();
    return setBridge({ url: app.supabaseUrl, apikey: app.supabasePublishableKey, id: m[1], key: m[2] });
  }
  /** The newest version on Mawatheeq's site, read from its program file. */
  async function newest() {
    const res = await fetchImpl(site + '/helper/mawatheeq-files.mjs', { cache: 'no-store' });
    if (!res.ok) throw new Error('تعذر الوصول إلى موقع مواثيق.');
    const text = await res.text(), v = text.match(/export const VERSION = '(\d+\.\d+\.\d+)'/)?.[1];
    if (!v || !/createFilesServer/.test(text)) throw new Error('ملف البرنامج على الموقع غير مكتمل.');
    return { version: v, text };
  }
  const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
  /** «تحديث»: the program's files from the site, each written beside its old copy then put in its place; then it starts again. */
  async function update() {
    const { version, text } = await newest();
    if (!newer(version, VERSION)) return { version: VERSION, updated: false };
    const files = { 'mawatheeq-files.mjs': text };
    for (const f of PROGRAM_FILES.slice(1)) {
      const res = await fetchImpl(site + '/helper/' + f, { cache: 'no-store' });
      if (!res.ok) throw new Error('تعذر تنزيل ' + f + '.');
      files[f] = await res.text();
    }
    for (const [f, t] of Object.entries(files)) { const dest = path.join(home, f); await fsp.writeFile(dest + '.new', t); }
    for (const f of Object.keys(files)) { const dest = path.join(home, f); await fsp.rename(dest + '.new', dest); }
    log('حُدّث البرنامج إلى ' + version + '؛ يبدأ من جديد الآن.');
    setTimeout(() => exit(0), 400).unref?.();
    return { version, updated: true };
  }
  const later = code => { setTimeout(() => exit(code), 400).unref?.(); return { ok: true }; };

  const readBody = req => new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on('data', c => { n += c.length; if (n > 6_000_000) { reject(Object.assign(new Error('الطلب كبير جداً.'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(Object.assign(new Error('طلب غير صالح.'), { status: 400 })); } });
    req.on('error', reject);
  });

  const server = http.createServer(async (req, res) => {
    const origin = req.headers.origin, host = String(req.headers.host || '');
    // Only this computer's own address (no other name pointing here), and only Mawatheeq's pages.
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) { res.writeHead(421).end(); return; }
    const cors = origin && allowed.has(origin) ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin', 'Access-Control-Allow-Private-Network': 'true' } : {};
    // Its own window (owner, 16 December 2026: «an app with a ui»), served from this address: the window's own requests,
    // and the window itself opened from its shortcut. Another site's page can neither send these nor read the answers.
    const own = origin === 'http://' + host, site_ = req.headers['sec-fetch-site'];
    const ownRead = !origin && req.method === 'GET' && (site_ === 'same-origin' || site_ === 'none');
    if (req.method === 'OPTIONS') {
      if (!cors['Access-Control-Allow-Origin']) { res.writeHead(403).end(); return; }
      res.writeHead(204, { ...cors, 'Access-Control-Allow-Methods': 'GET, POST, PUT', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' }).end(); return;
    }
    const url = new URL(req.url, 'http://127.0.0.1');
    // A page of another site gets nothing; opening the status in the address bar (no origin) shows that it runs.
    // The browser asks for an icon with the window; there is none.
    if (req.method === 'GET' && url.pathname === '/favicon.ico') { res.writeHead(204).end(); return; }
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/window') && (ownRead || (!origin && !site_))) {
      const page = await fsp.readFile(path.join(home, 'mawatheeq-files-window.html'), 'utf8').catch(() => '<!doctype html><meta charset="utf-8"><p dir="rtl">برنامج الملفات ' + VERSION + ' يعمل. نافذته غير موجودة في مجلده؛ ثبّته من جديد من صفحة «الملفات» في مواثيق.</p>');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'" });
      res.end(page); return;
    }
    if (origin ? !(cors['Access-Control-Allow-Origin'] || own) : !(req.method === 'GET' && (url.pathname === '/status' || (ownRead && (url.pathname === '/log' || url.pathname === '/update'))))) { res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' }).end('مرفوض'); return; }
    // Updating, restarting and stopping: from its own window only.
    if (['/update', '/restart', '/stop', '/link', '/early', '/yield'].includes(url.pathname) && req.method === 'POST' && !own) { res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' }).end('مرفوض'); return; }
    const json = (code, data) => { res.writeHead(code, { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)); };
    try {
      if (req.method === 'GET' && url.pathname === '/status') return json(200, await status());
      if (req.method === 'GET' && url.pathname === '/log') return json(200, recent);
      if (req.method === 'GET' && url.pathname === '/update') { const n = await newest(); return json(200, { current: VERSION, latest: n.version, newer: newer(n.version, VERSION) }); }
      if (req.method === 'POST' && url.pathname === '/update') return json(200, await update());
      if (req.method === 'POST' && url.pathname === '/link') return json(200, await linkWithCode(await readBody(req)));
      if (req.method === 'POST' && url.pathname === '/restart') { log('يبدأ البرنامج من جديد.'); return json(200, later(0)); }
      // Code 3 ends the loop that starts it again; the shortcut starts it next time.
      if (req.method === 'POST' && url.pathname === '/stop') { log('أُوقف البرنامج من نافذته.'); try { fs.writeFileSync(path.join(home, STOPPED), ''); } catch { /* Started again within minutes, then. */ } return json(200, later(3)); }
      // Its start before anyone signs in: asked for here, given by an administrator in a window of Windows' own.
      if (req.method === 'POST' && url.pathname === '/early') { if (!askEarly || boot) return json(409, { error: boot ? 'يعمل من قبل الدخول إلى ويندوز.' : 'هذا للبرنامج المثبّت على ويندوز.' }); askEarly(); log('طُلب التشغيل قبل الدخول إلى ويندوز.'); return json(200, { ok: true }); }
      // A copy that opens none of its folders gives its place to one that does (scripts/verify-files-alive.mjs).
      if (req.method === 'POST' && url.pathname === '/yield') { if (Object.values((await status()).roots).some(r => r.ok)) return json(409, { error: 'المجلدات متاحة هنا.' }); log('ترك مكانه لنسخة تصل إلى المجلدات.'); return json(200, later(3)); }
      if (req.method === 'PUT' && url.pathname === '/roots') return json(200, await setRoots(await readBody(req)));
      if (req.method === 'PUT' && url.pathname === '/bridge') return json(200, await setBridge(await readBody(req)));
      if (req.method === 'GET' && url.pathname === '/list') return json(200, await list(url.searchParams.get('root'), parts(url.searchParams.get('path'))));
      if (req.method === 'GET' && url.pathname === '/read') {
        const file = await inside(url.searchParams.get('root'), parts(url.searchParams.get('path'))), st = await fsp.stat(file);
        if (!st.isFile()) return json(400, { error: 'ليس ملفاً.' });
        res.writeHead(200, { ...cors, 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-store' });
        fs.createReadStream(file).on('error', () => res.destroy()).pipe(res); return;
      }
      if (req.method === 'POST' && url.pathname === '/copy') { const b = await readBody(req); return json(200, await copy(b.from || {}, b.to || {}, b.name)); }
      if (req.method === 'POST' && url.pathname === '/move') { const b = await readBody(req); return json(200, await moveToDay(parts(b.path), String(b.to || ''))); }
      if (req.method === 'POST' && url.pathname === '/rename') { const b = await readBody(req); return json(200, await rename(b.root, parts(b.path), String(b.from || ''), String(b.to || ''))); }
      if (req.method === 'POST' && url.pathname === '/write') { const b = await readBody(req); return json(200, await writePaper(b.root, parts(b.path), String(b.name || ''), Buffer.from(String(b.data || ''), 'base64'), b.replace === true)); }
      if (req.method === 'POST' && url.pathname === '/note') { const b = await readBody(req); return json(200, await writeNote(b.root, String(b.name || ''), String(b.text ?? ''))); }
      return json(404, { error: 'غير موجود.' });
    } catch (e) {
      const code = e.status || (e.code === 'ENOENT' ? 404 : e.code === 'EACCES' || e.code === 'EPERM' ? 403 : 500);
      if (code >= 500) log('خطأ: ' + e.message);
      return json(code, { error: e.code === 'ENOENT' ? 'الملف أو المجلد غير موجود.' : e.code === 'EACCES' || e.code === 'EPERM' ? 'لا يملك هذا الجهاز إذن الوصول إلى هذا المسار.' : e.message });
    }
  });
  return { server, tick, settle: () => Promise.all([...answering]), note: log, early: v => { if (!boot) early = v; }, opens: async () => Object.values((await status()).roots).some(r => r.ok), stop: () => { stopped = true; clearTimeout(timer); timer = null; clearInterval(watch); watch = null; },
    listen: () => new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', () => { startBridge(); resolve(server.address().port); }); }) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const port = Number(process.env.MAWATHEEQ_FILES_PORT) || DEFAULT_PORT;
  const configPath = process.env.MAWATHEEQ_FILES_CONFIG || path.join(here, 'mawatheeq-files.json');
  // Started with no window (by Windows), it keeps its own log, which two copies may open at once.
  const file = process.env.MAWATHEEQ_FILES_LOG || '', hidden = !!file, boot = !!process.env.MAWATHEEQ_FILES_BOOT;
  const stamp = () => new Date().toLocaleString('en-GB'), log = m => {
    const line = `[${stamp()}] ${m}`;
    if (file) try { fs.appendFileSync(file, line + '\r\n'); return; } catch { /* Not writable by this account. */ }
    console.log(line);
  };
  if (hidden && keptStopped(here)) process.exit(3);
  try { fs.rmSync(path.join(here, STOPPED), { force: true }); } catch { /* Not this account's to remove. */ }
  for (const e of ['uncaughtException', 'unhandledRejection']) process.on(e, x => { log('توقف البرنامج: ' + (x?.stack || x)); process.exit(1); });
  // Installed for good: its start-up is seen to by the set-up beside it.
  const setup = process.platform === 'win32' ? await import('./setup-mawatheeq-files.mjs').then(m => m.keepStarting && here.toLowerCase() === m.HOME.toLowerCase() ? m : null, () => null) : null;
  const program = createFilesServer({ configPath, port, log, boot, askEarly: setup?.askEarly || null });
  /** The place taken by a copy that opens none of the folders this one does (another account's, or one started before
   * anyone signed in that Windows does not let into the network): asked for, and taken once it is free. */
  const place = async () => {
    try { return await program.listen(); } catch (e) {
      if (e.code !== 'EADDRINUSE' || !hidden) throw e;
      const self = 'http://127.0.0.1:' + port, ask = (what, method = 'GET') => fetch(self + what, { method, headers: { Origin: self }, signal: AbortSignal.timeout(15_000) }).then(r => r.ok ? r.json() : null, () => null);
      const other = await ask('/status');
      if (!other?.roots || Object.values(other.roots).some(r => r.ok) || !await program.opens() || !await ask('/yield', 'POST')) throw e;
      for (let i = 0; ; i++) { await new Promise(r => setTimeout(r, 500)); try { return await program.listen(); } catch (x) { if (i >= 20) throw x; } }
    }
  };
  place().then(async p => {
    try { if (file && fs.statSync(file).size > 2_000_000) fs.writeFileSync(file, fs.readFileSync(file).subarray(-500_000)); } catch { /* Kept as it is. */ }
    log(`برنامج الملفات لمواثيق ${VERSION} يعمل. افتح صفحة «الملفات» في مواثيق من هذا الجهاز. (http://127.0.0.1:${p})`);
    if (!hidden) log('لا تغلق هذه النافذة أثناء العمل على الملفات.');
    try { program.note(`يعمل هذا الجهاز منذ ${Math.round(os.uptime() / 60)} دقيقة، بحساب ${os.userInfo().username}.`); } catch { /* Not known. */ }
    // It sees to its own start-up each time it starts, so an update brings that up to date as well.
    if (boot) program.note('بدأ قبل الدخول إلى ويندوز.');
    else if (setup) { program.early(setup.isEarly() ? 'on' : 'off'); try { program.note(setup.keepStarting()); } catch (e) { program.note('التشغيل التلقائي: ' + e.message); } }
  }, e => { if (e.code === 'EADDRINUSE') { if (!hidden) console.error('برنامج الملفات يعمل بالفعل على هذا الجهاز.'); process.exit(3); } log(e.message); process.exit(1); });
}
