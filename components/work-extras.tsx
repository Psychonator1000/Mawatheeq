'use client';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { FileText, ListChecks, Paperclip, Plus, Trash2, X } from 'lucide-react';
import { type CheckItem, type WorkFile, checkProgress } from '@/lib/office';
import { fileRequest, workFileRequest } from '@/lib/local-auth';
import { loadBackend } from '@/lib/supabase-client';
import { checkFile, FILE_TYPES } from '@/lib/tickets';

/**
 * A task's steps (owner, 12 December 2026: management asked for a work-management program's features): lines to tick,
 * and the share ticked is the task's progress, shown in its window and on its line in the list.
 */
export function WorkChecklist({ items, onChange, disabled }: { items: CheckItem[]; onChange: (items: CheckItem[]) => void; disabled?: boolean }) {
  const [text, setText] = useState('');
  const p = checkProgress({ checklist: items });
  const add = () => { const t = text.trim(); if (!t || items.length >= 30) return; onChange([...items, { id: crypto.randomUUID().slice(0, 12), text: t.slice(0, 200), done: false }]); setText(''); };
  return <section className="work-extra wide" aria-label="خطوات المهمة">
    <div className="work-extra-head"><ListChecks size={16} aria-hidden/><b>خطوات المهمة</b>{p && <><span className="work-progress" aria-hidden><i style={{ width: p.pct + '%' }}/></span><span className="muted">{p.done} من {p.total} · {p.pct}%</span></>}</div>
    {items.length > 0 && <ul className="work-checklist">{items.map((i, n) => <li key={i.id} className={i.done ? 'done' : ''}>
      <label><input type="checkbox" checked={i.done} disabled={disabled} onChange={e => onChange(items.map((x, k) => k === n ? { ...x, done: e.target.checked } : x))}/><span>{i.text}</span></label>
      {!disabled && <button type="button" className="icon-btn" aria-label={'حذف الخطوة ' + i.text} title="حذف الخطوة" onClick={() => onChange(items.filter((_, k) => k !== n))}><X size={14}/></button>}
    </li>)}</ul>}
    {!disabled && items.length < 30 && <div className="work-check-add">
      <input aria-label="خطوة جديدة" placeholder="خطوة جديدة، مثل: مراجعة المستندات" value={text} maxLength={200} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}/>
      <button type="button" className="btn" disabled={!text.trim()} onClick={add}><Plus size={15}/> إضافة خطوة</button>
    </div>}
  </section>;
}

const size = (n: number) => n >= 1048576 ? (n / 1048576).toFixed(1) + ' م.ب' : Math.max(1, Math.round(n / 1024)) + ' ك.ب';
/** A task's own attachments: ten at most, five megabytes each; the same kinds of file as on requests. */
export function WorkFiles({ workId, initial, canAdd, canRemove }: { workId: string; initial: WorkFile[]; canAdd: boolean; canRemove: (f: WorkFile) => boolean }) {
  const [files, setFiles] = useState(initial), [busy, setBusy] = useState(''), input = useRef<HTMLInputElement>(null);
  const reload = async () => setFiles(await workFileRequest<WorkFile[]>('file_list', { workId }));
  async function upload(list: FileList | null) {
    for (const file of Array.from(list || [])) {
      const bad = checkFile(file); if (bad) { toast.error(`${file.name}: ${bad}`); continue; }
      setBusy(file.name);
      try {
        const up = await fileRequest('work_upload', { workId, name: file.name, size: file.size, mime: file.type });
        const { error } = await (await loadBackend()).storage.from('mawatheeq-work').uploadToSignedUrl(up.path, up.token!, file, { contentType: file.type, upsert: false });
        if (error) { await workFileRequest('file_forget', { path: up.path }).catch(() => {}); throw new Error('تعذر رفع الملف: ' + error.message); }
        toast.success('أُرفق ' + file.name);
      } catch (e) { toast.error((e as Error).message); }
    }
    setBusy(''); if (input.current) input.current.value = '';
    await reload().catch(() => {});
  }
  async function open(f: WorkFile) {
    try { const r = await fileRequest('work_download', { path: f.path, download: !/^image\/|^application\/pdf$/.test(f.mime) }); if (r.url) window.open(r.url, '_blank', 'noopener'); }
    catch (e) { toast.error((e as Error).message); }
  }
  async function remove(f: WorkFile) {
    if (!window.confirm(`حذف المرفق «${f.name}»؟`)) return;
    setBusy(f.path);
    try { await fileRequest('work_delete', { path: f.path }); setFiles(old => old.filter(x => x.path !== f.path)); toast.success('حُذف المرفق'); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(''); }
  }
  return <section className="work-extra wide" aria-label="مرفقات المهمة">
    <div className="work-extra-head"><Paperclip size={16} aria-hidden/><b>المرفقات</b><span className="muted">{files.length} من 10</span>
      {canAdd && files.length < 10 && <><input ref={input} type="file" multiple hidden accept={FILE_TYPES.join(',')} onChange={e => void upload(e.target.files)}/>
        <button type="button" className="btn" disabled={!!busy} onClick={() => input.current?.click()}><Plus size={15}/> {busy && !busy.startsWith('work/') ? 'جارٍ الرفع…' : 'إرفاق ملف'}</button></>}</div>
    {files.length ? <ul className="work-files">{files.map(f => <li key={f.path}>
      <button type="button" className="text-link" onClick={() => void open(f)}><FileText size={14} aria-hidden/> {f.name}</button>
      <span className="muted">{size(f.size)}{f.by ? ' · ' + f.by : ''}</span>
      {canRemove(f) && <button type="button" className="icon-btn" disabled={busy === f.path} aria-label={'حذف المرفق ' + f.name} title="حذف المرفق" onClick={() => void remove(f)}><Trash2 size={14}/></button>}
    </li>)}</ul> : <p className="muted work-files-empty">لا مرفقات بعد. الصور وPDF وWord وExcel، حتى 5 ميغابايت للملف.</p>}
  </section>;
}
