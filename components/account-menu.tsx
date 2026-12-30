import {createContext,lazy,Suspense,useContext,useEffect,useState} from 'react';
import {BellRing,ChevronDown,Fingerprint,KeyRound,LayoutGrid,Lightbulb,LogOut,Megaphone,Moon,Palette,Sun} from 'lucide-react';
import {OPEN_ANNOUNCEMENTS} from '@/lib/announcements';
import {cachedAccess} from '@/lib/boot-cache';
import {isSwitchedSession} from '@/lib/local-auth';
import {passkeysAvailable} from '@/lib/passkeys';
import {loadAppearance,resolveTheme,saveAppearance} from '@/lib/appearance';
import {Popover,PopoverContent,PopoverTrigger} from './ui/popover';
import {lookJustChanged,lookSettled} from '@/lib/use-look';
import {markTipsSeen,tipsUnseen} from '@/lib/tips-seen';
// The dialogs load when first opened, not with the page.
const AppearanceDialog=lazy(()=>import('./appearance-dialog'));
const TipsDialog=lazy(()=>import('./tips'));
const PasskeysDialog=lazy(()=>import('./passkeys-dialog'));
const PhoneAlertsDialog=lazy(()=>import('./phone-alerts'));

export type AccountActions={username:string;busy:boolean;onChangePassword:()=>void;onLogout:()=>void;onSwitchWorkspace?:()=>void};
export const AccountContext=createContext<AccountActions|null>(null);

/** Account actions behind the avatar, so no floating controls cover page content. */
export default function AccountMenu() {
 const account=useContext(AccountContext),[open,setOpen]=useState(false),[appearance,setAppearance]=useState(lookJustChanged),[tips,setTips]=useState(false),[passkeys,setPasskeys]=useState(false),[alerts,setAlerts]=useState(false),[unseen,setUnseen]=useState(tipsUnseen);
 useEffect(lookSettled,[]);
 if(!account)return <div className="avatar" aria-hidden="true">م</div>;
 const run=(action:()=>void)=>{setOpen(false);action()};
 return <><Suspense fallback={null}>{appearance&&<AppearanceDialog onClose={()=>{lookSettled();setAppearance(false)}}/>}{tips&&<TipsDialog onClose={()=>setTips(false)}/>}{passkeys&&<PasskeysDialog onClose={()=>setPasskeys(false)}/>}{alerts&&<PhoneAlertsDialog onClose={()=>setAlerts(false)}/>}</Suspense><Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild><button className="account-chip account-trigger" aria-label={'حساب '+account.username} title="الحساب والمظهر وتسجيل الخروج"><span className="avatar" aria-hidden>{account.username.slice(0,1).toUpperCase()}</span><span className="account-chip-name" aria-hidden>{account.username}</span><ChevronDown size={14} aria-hidden className="account-chip-chevron"/>{unseen&&<span className="avatar-dot" aria-hidden/>}</button></PopoverTrigger>
 <PopoverContent align="end" dir="rtl" className="account-menu"><div className="account-menu-head"><small>مسجل الدخول باسم</small><b dir="ltr">{account.username}</b></div>
 {account.onSwitchWorkspace&&<button className="account-menu-item" onClick={()=>run(account.onSwitchWorkspace!)}><LayoutGrid size={16}/> تغيير مساحة العمل</button>}
 <button className="account-menu-item" onClick={()=>run(()=>setAppearance(true))}><Palette size={16}/> المظهر والحركة</button>
 {(()=>{const dark=resolveTheme(loadAppearance()).dark;return <button className="account-menu-item" onClick={()=>run(()=>{const a=loadAppearance();saveAppearance({...a,mode:dark?'light':'dark'})})}>{dark?<Sun size={16}/>:<Moon size={16}/>} {dark?'الوضع الفاتح':'الوضع الداكن'}</button>})()}
 <button className="account-menu-item" onClick={()=>run(()=>{setTips(true);markTipsSeen();setUnseen(false)})}><Lightbulb size={16}/> نصائح واختصارات{unseen&&<span className="tips-dot" aria-label="جديد"/>}</button>
 {cachedAccess()?.accountKind!=='client'&&<button className="account-menu-item" onClick={()=>run(()=>dispatchEvent(new Event(OPEN_ANNOUNCEMENTS)))}><Megaphone size={16}/> الإعلانات</button>}
 <button className="account-menu-item" onClick={()=>run(account.onChangePassword)}><KeyRound size={16}/> تغيير كلمة المرور</button>
 {passkeysAvailable()&&<button className="account-menu-item" onClick={()=>run(()=>setPasskeys(true))}><Fingerprint size={16}/> مفاتيح الدخول</button>}
 {cachedAccess()?.accountKind!=='client'&&!isSwitchedSession()&&<button className="account-menu-item" onClick={()=>run(()=>setAlerts(true))}><BellRing size={16}/> تنبيهات الهاتف</button>}
 <button className="account-menu-item danger" disabled={account.busy} onClick={()=>run(account.onLogout)}><LogOut size={16}/> خروج</button></PopoverContent></Popover></>;
}
