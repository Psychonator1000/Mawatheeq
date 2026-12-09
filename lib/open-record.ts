// Opening a record from anywhere in the app (chat references, for example): the request waits until the case
// workspace is showing and its records are loaded, then the workspace opens it.
export type OpenRef = { type: 'case' | 'client' | 'work'; id: string; tab?: string; paperId?: string };
/** A paper to open in the case window's «تحضير الملفات» once it shows (from the papers' header list). */
export const paperFocus = { id: '' };
export const OPEN_EVENT = 'mawatheeq-open';
let pending: OpenRef | null = null;
export function requestOpen(ref: OpenRef) { pending = ref; window.dispatchEvent(new Event(OPEN_EVENT)); }
export const pendingOpen = () => pending;
export function takeOpen() { const r = pending; pending = null; return r; }
// Opening another workspace from a page (an empty list that says «set this up in «فريق المكتب»» offers a button).
export const OPEN_WORKSPACE_EVENT = 'mawatheeq-open-workspace';
export function openWorkspace(workspace: string) { window.dispatchEvent(new CustomEvent(OPEN_WORKSPACE_EVENT, { detail: { workspace } })); }
/** A workspace with no page this account may see (every one hidden in its page settings) leaves the account's list. */
export const EMPTY_WORKSPACE_EVENT = 'mawatheeq-empty-workspace';
export function emptyWorkspace(workspace: string) { window.dispatchEvent(new CustomEvent(EMPTY_WORKSPACE_EVENT, { detail: { workspace } })); }

/** Opening the mail page from elsewhere (its name lives here so the start page does not load the mail code). */
export const OPEN_MAIL_EVENT = 'mawatheeq-open-mail';
