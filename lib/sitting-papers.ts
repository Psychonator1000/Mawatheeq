// The paper of a sitting, photographed in court (owner, 30 December 2026: «Fix, then build both»). It is kept with the
// case's papers under «محاضر الجلسات» until it is moved into the case's folder on the office's network, like any other.
import { caseFileRequest, fileRequest } from './local-auth';
import { loadBackend } from './supabase-client';
import { formatDate } from './domain';
import { MAX_CASE_FILE, type CaseFile } from './case-files';

export const PAPER_CATEGORY = 'محاضر الجلسات', PAPER_TITLE = 'ورقة جلسة';
export const isSittingPaper = (f: Pick<CaseFile, 'title' | 'category'>) => f.category === PAPER_CATEGORY && f.title.startsWith(PAPER_TITLE);

// Wide enough to read a page of the court's print; about 300 KB each.
const LONGEST = 1900;
/** The photo as the office keeps it: upright, no larger than it needs to be read. */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
  const picture = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!picture) { if (/^image\/(jpeg|png|webp)$/.test(file.type) && file.size <= MAX_CASE_FILE) return file; throw new Error('تعذرت قراءة الصورة. التقطها مرة أخرى.'); }
  const k = Math.min(1, LONGEST / Math.max(picture.width, picture.height)), canvas = document.createElement('canvas');
  canvas.width = Math.round(picture.width * k); canvas.height = Math.round(picture.height * k);
  const pen = canvas.getContext('2d')!; pen.imageSmoothingQuality = 'high'; pen.fillStyle = '#fff'; pen.fillRect(0, 0, canvas.width, canvas.height); pen.drawImage(picture, 0, 0, canvas.width, canvas.height); picture.close();
  const small = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/jpeg', .74));
  if (!small) throw new Error('تعذر تجهيز الصورة. التقطها مرة أخرى.');
  return small.size < file.size || file.type !== 'image/jpeg' ? small : file;
}

/** One paper saved with its case; `n` tells the pages of one sitting apart. */
export async function saveSittingPaper(caseId: string, date: string, photo: Blob, n: number): Promise<void> {
  const mime = photo.type || 'image/jpeg', title = `${PAPER_TITLE} ${formatDate(date).replaceAll('/', '-')}${n > 1 ? ` (${n})` : ''}`;
  const up = await fileRequest('case_upload', { caseId, size: photo.size, mime });
  const { error } = await (await loadBackend()).storage.from('mawatheeq-case-files').uploadToSignedUrl(up.path, up.token!, photo, { contentType: mime, upsert: false });
  if (error) throw new Error('تعذر رفع الصورة.');
  await caseFileRequest('add', { caseId, path: up.path, name: title + (mime === 'image/png' ? '.png' : mime === 'image/webp' ? '.webp' : '.jpg'), title, category: PAPER_CATEGORY, docDate: date, size: photo.size, mime });
}
/** The papers of a case's sittings still kept in the app, the newest sitting first. */
export const sittingPapers = async (caseId: string) => (await caseFileRequest<{ files: CaseFile[] }>('list', { caseId })).files.filter(isSittingPaper)
  .sort((a, b) => (b.docDate || '').localeCompare(a.docDate || '') || a.createdAt.localeCompare(b.createdAt));
/** A paper in a window of its own. The window is opened by the press itself: a phone blocks one opened after a wait. */
export async function openPaper(id: string): Promise<void> {
  const w = window.open('', '_blank');
  try {
    const { url } = await fileRequest('case_download', { id }); if (!url) throw new Error('تعذر فتح الورقة.');
    if (w) { w.opener = null; w.location.href = url; } else window.location.assign(url);
  } catch (e) { w?.close(); throw e; }
}
