import { setReportDesk, type ReportDesk } from '@/lib/report-waiting';
import { stopAppearanceSync, syncAppearance } from '@/lib/appearance-sync';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Fingerprint, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import WorkspaceHub from '@/components/workspace-hub';
import { AccountContext } from '@/components/account-menu';
// The moving background and pointer effects belong to the look before (owner, 28 December 2026); they load after the
// first screen, and their stylesheet stays in its place.
import '@/components/motion.css';
import { lazy, Suspense } from 'react';
// Chat loads after sign-in, not with the login page.
const Chat = lazy(() => import('@/components/chat'));
const PaperFiles = lazy(() => import('@/components/paper-files'));
const Tickets = lazy(() => import('@/components/tickets'));
const PapersInbox = lazy(() => import('@/components/papers-inbox'));
const Assistant = lazy(() => import('@/components/assistant'));
const MotionLayer = lazy(() => import('@/components/motion-layer'));
const DeskBackdrop = lazy(() => import('@/components/desk/backdrop'));
import ConnectionStatus from '@/components/connection-status';
import DeviceBanner from '@/components/device-banner';
import AnnouncementStrip from '@/components/announcement-strip';
import OfficeWatch from '@/components/office-watch';
import {workspaceStorageKey} from '@/lib/departments';
import { signInWithPasskey, addPasskey, passkeyReady, passkeyUsedHere } from '@/lib/passkeys';
import { hasSession, restoreSession, signIn, signOut, changePassword, localRequest, dailyRequest, sessionEvent, isSwitchedSession, returnToOwner, type LocalUser } from '@/lib/local-auth';
import type { Permissions } from '@/lib/permissions';
import { cachedUser, cachedAccess, rememberUser, rememberAccess } from '@/lib/boot-cache';
import { canSee, effectiveView, toolOff } from '@/lib/view-map';
import BrandLogo from '@/components/brand-logo';
import { DeskDress } from '@/components/desk/dress';
import { DeskBoot } from '@/components/desk/waiting';
import { useLook } from '@/lib/use-look';
import { userIdle } from '@/lib/live';
import { usageMeter } from '@/lib/work-time';
import { noteErrors } from '@/lib/tickets';
import { keepAlertPage, keepAlerts, openedByAlert, restAlerts } from '@/lib/phone-alerts';
// The last error shown is remembered from the start, so a request («الطلبات») can say what went wrong.
if (typeof window !== 'undefined') { noteErrors(); openedByAlert(); }

/** After leaving a staff account, the owner lands back on the staff list they switched from. */
function backToStaffList() { sessionStorage.setItem(workspaceStorageKey, 'legal'); history.replaceState(null, '', '#settings'); }

export default function SharedApp() {
  // A returning account opens straight away from the last visit; the session is confirmed in the background.
  const look = useLook();
  const [user, setUser] = useState<LocalUser | null>(cachedUser);
  const [known, setKnown] = useState<{ id: string; access: Permissions } | null>(null);
  const drawn = useRef('null');
  // The rights as they arrive; the same as those drawn from what was kept from the last visit, nothing is drawn again.
  const learn = useCallback((id: string, value: Permissions) => { const kept = drawn.current, now = JSON.stringify(value);
    setKnown(old => (old?.id === id ? JSON.stringify(old.access) : kept) === now ? old : { id, access: value }); }, []);
  const [ready, setReady] = useState(() => !!user);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);
  // What this device can do with passkeys (lib/passkeys.ts): the button only where it can work, and a word first where
  // Windows could only ask for a USB security key (owner, 24 November 2026).
  const [passkeyCan, setPasskeyCan] = useState<{ here: boolean; phone: boolean } | null>(null), [passkeyNote, setPasskeyNote] = useState(false);
  useEffect(() => { let live = true; void passkeyReady().then(c => { if (live) setPasskeyCan(c); }); return () => { live = false; }; }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const generation = useRef(0);

  // «Online» on «فريق المكتب»: the open app says it is here once a minute while it is open at all (owner, 18 November
  // 2026: people showed offline while the app sat behind another window), and whether the person is away — the app in the
  // background or untouched for ten minutes. Not when the owner is looking through someone else's account.
  const userId = user?.id;
  useEffect(() => {
    if (!userId || isSwitchedSession()) return;
    let last = '';
    // «وقت العمل»: with it go the seconds the app was in front of the person and in use since the last time (lib/work-time.ts).
    const isAway = () => document.hidden || userIdle(), meter = usageMeter(() => !isAway());
    const ping = (force = false) => { meter.look(); const away = isAway(), now = String(away);
      // A change between at work and away is said at once; otherwise once a minute.
      if (!force && now === last) return; last = now; const used = meter.take();
      void dailyRequest<Partial<ReportDesk>>('ping', { away, used }).then(setReportDesk, () => meter.back(used)); };
    ping(true);
    const timer = window.setInterval(() => ping(true), 60000), check = window.setInterval(() => ping(), 15000);
    const change = () => ping();
    document.addEventListener('visibilitychange', change); addEventListener('focus', change);
    return () => { setReportDesk(null); window.clearInterval(timer); window.clearInterval(check); document.removeEventListener('visibilitychange', change); removeEventListener('focus', change); };
  }, [userId]);
  // A phone this person turned the alerts on for goes on telling them after they sign in again.
  useEffect(() => { if (userId) void keepAlerts(userId).catch(() => undefined); }, [userId]);
  // The look of the app kept with the account (lib/appearance-sync.ts); not while the owner works inside a staff account.
  useEffect(() => {
    if (!userId || isSwitchedSession()) return;
    void syncAppearance(userId);
    return () => stopAppearanceSync();
  }, [userId]);

  useEffect(() => {
    let active = true;
    async function refresh() {
      const current = ++generation.current;
      try {
        const found = await restoreSession();
        if (active && current === generation.current) { rememberUser(found); setUser(found); }
      } catch (reason) {
        if (active && current === generation.current) setError(reason instanceof Error ? reason.message : 'تعذر الاتصال.');
      } finally { if (active && current === generation.current) setReady(true); }
    }
    void refresh();
    const onRefresh = () => void refresh();
    const onStorage = (event: StorageEvent) => {
      if (event.key && event.key !== 'mawatheeq.local-session.v1') return;
      ++generation.current; setUser(null); setReady(false);
      setChangingPassword(false); setPassword(''); setNewPassword(''); setConfirmPassword(''); setMessage(''); setError('');
      sessionStorage.removeItem(workspaceStorageKey);
      void refresh();
    };
    window.addEventListener(sessionEvent, onRefresh);
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onRefresh);
    const timer = window.setInterval(() => { if (!document.hidden && !userIdle()) onRefresh(); }, 120000);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener(sessionEvent, onRefresh);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', onRefresh);
    };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      const found = await signIn(username, password);
      rememberUser(found);
      offerPasskey();
      sessionStorage.removeItem(workspaceStorageKey); keepAlertPage();
      ++generation.current;
      setUser(found); setReady(true); setPassword('');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'تعذر تسجيل الدخول.'); }
    finally { setBusy(false); }
  }
  // Passkeys (owner, 23 November 2026: «so that we don't have to enter password each time»).
  async function passkeySubmit(anyway = false) {
    if (!anyway && !passkeyCan?.phone && !passkeyUsedHere()) { setPasskeyNote(true); return; }
    setPasskeyNote(false); setBusy(true); setError(''); setMessage('');
    try {
      const found = await signInWithPasskey();
      rememberUser(found);
      sessionStorage.removeItem(workspaceStorageKey); keepAlertPage();
      ++generation.current;
      setUser(found); setReady(true); setPassword('');
    } catch (reason) { if (!(reason as { cancelled?: boolean })?.cancelled) setError(reason instanceof Error ? reason.message : 'تعذر الدخول بمفتاح المرور.'); }
    finally { setBusy(false); }
  }
  async function updatePassword(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      if (newPassword !== confirmPassword) throw new Error('كلمتا المرور الجديدتان غير متطابقتين.');
      const updated = await changePassword(password, newPassword);
      rememberUser(updated);
      sessionStorage.removeItem(workspaceStorageKey);
      ++generation.current;
      setUser(updated); setChangingPassword(false);
      setPassword(''); setNewPassword(''); setConfirmPassword('');
      setMessage('تم تغيير كلمة المرور وتسجيل خروج الجلسات الأخرى.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'تعذر تغيير كلمة المرور.'); }
    finally { setBusy(false); }
  }
  async function logout() {
    setBusy(true);
    // Signing out of a staff account the owner switched into returns to the owner's own session.
    if (isSwitchedSession()) { backToStaffList(); try { await returnToOwner(); } finally { setBusy(false); } return; }
    try { await restAlerts(); await signOut(); }
    catch { /* The local session is cleared even when the network is unavailable. */ }
    finally {
      ++generation.current;
      sessionStorage.removeItem(workspaceStorageKey);
      setUser(null); setReady(true); setChangingPassword(false); setBusy(false);
      setPassword(''); setNewPassword(''); setConfirmPassword(''); setMessage(''); setError('');
    }
  }

  const passwordRequired = !!user?.mustChangePassword;
  const passwordForm = user && (passwordRequired || changingPassword);
  // The buttons at the foot of the bar follow the account's own rights: from its last visit at once, and on a first
  // sign-in only once they have come, so an account never sees for a moment what it may not open.
  const rights = user ? known?.id === user.id ? known.access : cachedAccess() : null, staff = !!rights && rights.accountKind !== 'client';
  useEffect(() => { drawn.current = JSON.stringify(rights); });
  const behind = <Suspense fallback={null}>{look==='classic'?<MotionLayer />:<DeskBackdrop />}</Suspense>;
  if (ready && user && !passwordForm) return <AccountContext.Provider value={{ username: user.username, busy, onChangePassword: () => { setChangingPassword(true); setMessage(''); setError(''); }, onLogout: () => void logout() }}>
    {behind}
    <DeskDress.Provider value={look==='desk'}><Suspense fallback={null}>{staff&&!toolOff(rights,'chat')&&<Chat userId={user.id} />}{rights&&canSee(effectiveView(rights),'page:paper')&&<PaperFiles userId={user.id} />}{staff&&<PapersInbox userId={user.id} />}<Tickets key={user.id} userId={user.id} />{staff&&<Assistant />}</Suspense>{user.role==='owner'&&<OfficeWatch key={'office-'+user.id} />}</DeskDress.Provider>
    <ConnectionStatus />
    <DeviceBanner />
    {user.role !== 'owner' && isSwitchedSession() && <div className="switch-banner" role="status"><span>أنت الآن داخل حساب <b dir="ltr">{user.username}</b> بصلاحياته فقط.</span><button className="btn" disabled={busy} onClick={() => { setBusy(true); backToStaffList(); void returnToOwner().finally(() => setBusy(false)); }}>العودة إلى حسابي</button></div>}
    <DeskDress.Provider value={look==='desk'}>{staff&&<AnnouncementStrip key={'ann-'+user.id} />}</DeskDress.Provider>
    <AuthorizedWorkspace key={user.id} id={user.id} owner={user.role==='owner'} onAccess={learn} />
    {error && <div className="auth-message error" role="alert">{error}</div>}
  </AccountContext.Provider>;

  // Signed in, the session being confirmed: the app's own frame, not the sign-in page.
  if (!ready && !error && look==='desk' && hasSession()) return <>{behind}<ConnectionStatus /><DeskBoot label="جارٍ فتح مساحة العمل…"/></>;
  return <>{behind}<ConnectionStatus /><main className={'auth-page'+(look==='desk'?' dk dk-auth':'')} dir={look==='desk'?'rtl':undefined}><section className="auth-card">
    <div className="auth-brand"><BrandLogo full/><h1 className="sr-only">مواثيق</h1><p>مساحة المكتب المشتركة للأحكام والتنفيذ والمستندات.</p></div>
    {!ready ? <p role="status">جارٍ فتح مساحة العمل…</p> : passwordForm ? <>
      <h2>تغيير كلمة المرور</h2><p>{passwordRequired ? 'عيّن كلمة مرور خاصة بك لفتح مساحة المكتب.' : 'تُسجّل الجلسات الأخرى خروجها عند تغيير كلمة المرور.'}</p>
      <form onSubmit={updatePassword}>
        <label className="field"><span>كلمة المرور الحالية</span><input type="password" dir="ltr" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} /></label>
        <label className="field"><span>كلمة المرور الجديدة</span><input type="password" dir="ltr" autoComplete="new-password" required minLength={12} maxLength={72} value={newPassword} onChange={event => setNewPassword(event.target.value)} /></label>
        <label className="field"><span>تأكيد كلمة المرور الجديدة</span><input type="password" dir="ltr" autoComplete="new-password" required minLength={12} maxLength={72} value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} /></label>
        <p>12 حرفاً على الأقل.</p><button className="btn primary" disabled={busy}>{busy ? 'جارٍ الحفظ…' : 'حفظ كلمة المرور'}</button>
      </form>
      <div className="auth-links">{!passwordRequired && <button className="text-link" onClick={() => { setChangingPassword(false); setPassword(''); setNewPassword(''); setConfirmPassword(''); setError(''); }}>العودة إلى المكتب</button>}<button className="text-link" disabled={busy} onClick={() => void logout()}>تسجيل الخروج</button></div>
    </> : <>
      <h2 style={{ marginBottom: 20 }}>تسجيل الدخول</h2>
      <form onSubmit={submit}>
        <label className="field"><span>اسم المستخدم</span><input type="text" dir="ltr" autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={32} value={username} onChange={event => setUsername(event.target.value)} /></label>
        <label className="field"><span>كلمة المرور</span><input type="password" dir="ltr" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} /></label>
        <button className="btn primary" disabled={busy}>{busy ? 'جارٍ الدخول…' : 'فتح مساحة العمل'}</button>
      </form>
      {(passkeyCan?.here || passkeyCan?.phone) && <div className="passkey-signin"><span className="passkey-or">أو</span><button type="button" className="btn" disabled={busy} onClick={() => void passkeySubmit()}><Fingerprint size={17} /> الدخول بمفتاح المرور</button><small>برمز PIN أو بصمة هذا الجهاز، أو بهاتفك.</small>
        {passkeyNote && <p className="passkey-note" role="status">لم يُضف مفتاح مرور من هذا الجهاز بعد. ادخل بكلمة المرور، ثم أضفه من قائمة حسابك ← «مفاتيح الدخول». <button type="button" className="text-link" onClick={() => void passkeySubmit(true)}>لدي مفتاح على هذا الجهاز</button></p>}</div>}
      <p style={{ marginTop: 20 }}>أدخل اسم المستخدم وكلمة المرور الخاصين بالمكتب.</p>
    </>}
    {message && <div className="auth-message" role="status">{message}</div>}
    {error && <div className="auth-message error" role="alert">{error}</div>}
    {error && !ready && <button className="btn" onClick={() => window.location.reload()}><RefreshCw size={16} /> إعادة المحاولة</button>}
  </section></main></>;
}

/**
 * After a sign-in with the password, once on each device that can: an offer to add a passkey, so the next sign-in needs
 * none (owner, 23 November 2026). «مفاتيح الدخول» in the account menu does the same at any time.
 */
const passkeyOfferKey = 'mawatheeq.passkey-offer.v1';
function offerPasskey() {
  try { if (localStorage.getItem(passkeyOfferKey)) return; } catch { return; }
  void passkeyReady().then(({ here }) => {
    if (!here) return;
    try { localStorage.setItem(passkeyOfferKey, new Date().toISOString()); } catch { /* private window */ }
    setTimeout(() => toast.message('ادخل في المرة القادمة دون كلمة المرور', { description: 'أضف مفتاح مرور: رمز PIN أو بصمة هذا الجهاز. يمكنك ذلك لاحقاً من قائمة حسابك ← «مفاتيح الدخول».', duration: 15000,
      action: { label: 'إضافة مفتاح', onClick: () => { addPasskey().then(() => toast.success('أُضيف مفتاح المرور.'), e => { if (!(e as { cancelled?: boolean }).cancelled) toast.error((e as Error).message); }); } } }), 1500);
  }, () => undefined);
}

function AuthorizedWorkspace({id,owner,onAccess}:{id:string;owner:boolean;onAccess:(id:string,value:Permissions)=>void}) {
  const [access,setAccess]=useState<Permissions|null>(cachedAccess),[error,setError]=useState(''),desk=useLook()==='desk';
  useEffect(()=>{let active=true;localRequest<Permissions>('access').then(value=>{if(active){onAccess(id,value);rememberAccess(value);setAccess(old=>old&&JSON.stringify(old)===JSON.stringify(value)?old:value)}}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[id,onAccess]);
  if(!access&&desk&&!error)return <DeskBoot label="جارٍ تحميل صلاحياتك…"/>;
  if(!access)return <main className={'auth-page'+(desk?' dk dk-auth':'')} dir={desk?'rtl':undefined}><section className="auth-card"><h1>مواثيق</h1>{error?<><p role="alert">{error}</p><button className="btn" onClick={()=>location.reload()}>إعادة المحاولة</button></>:<p role="status">جارٍ تحميل صلاحياتك…</p>}</section></main>;
  return <WorkspaceHub access={access} owner={owner}/>;
}
