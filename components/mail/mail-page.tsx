import {lazy,Suspense,useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {PenLine,Search,Send,Reply,ReplyAll,Forward,Paperclip,RefreshCw,Settings2,Check,RotateCcw,EyeOff,Image as ImageIcon,X,CornerDownLeft,AlertTriangle} from 'lucide-react';
import {toast} from 'sonner';
import {mailRequest} from '@/lib/local-auth';
import {nightRequest,type MailLabel} from '@/lib/night';
import {openWorkspace,requestOpen} from '@/lib/open-record';
import {VIA_HINT,addressText,framedHtml,inWindow,mailChanged,mailFunction,onMailChanged,parseAddresses,personOf,quoteFor,sizeText,syncMail,uploadAttachment,
 type MailAccount,type MailContext,type MailMessage,type MailSummary} from '@/lib/mail';
import {Field} from '../shared';
import {OfficeSelect} from '../office-shared';
import FilterSelect from '../filter-select';
import Needs from '../needs';
import {EditorDialog} from '../departments/shared';
import {useEscape} from '@/lib/use-escape';
import {usePageLock} from '@/lib/page-lock';

const MailSettings=lazy(()=>import('./mail-settings'));
const fail=(e:unknown)=>toast.error((e as Error).message);
const stamp=(iso:string)=>{const d=new Date(iso),now=new Date();return d.toDateString()===now.toDateString()?d.toLocaleTimeString('ar-KW',{hour:'2-digit',minute:'2-digit'}):d.toLocaleDateString('ar-KW',{day:'numeric',month:'short',year:d.getFullYear()===now.getFullYear()?undefined:'numeric'})};
const full=(iso:string)=>new Date(iso).toLocaleString('ar-KW',{dateStyle:'medium',timeStyle:'short'});

type Draft={accountId:string;to:string;cc:string;subject:string;text:string;replyToId?:string;inReplyTo?:string;references?:string;attachments:{path:string;name:string;mime:string;size:number}[]};

/**
 * «البريد»: one window for all of a person's mail, whichever page it was opened from: their own mailboxes, the ones handed over
 * to them, the ones they were added to and the shared ones, with who read each message, who answered it and who follows it up.
 * The office's owner may also choose a colleague's mailbox; it is never mixed into their own list.
 */
export default function MailPage({focusId,onClose}:{focusId?:string;onClose:()=>void}){
 usePageLock(true);
 const canvas=useRef<HTMLElement>(null);
 const [ctx,setCtx]=useState<MailContext|null>(null),[error,setError]=useState(''),[rows,setRows]=useState<MailSummary[]|null>(null),[more,setMore]=useState(false);
 const [labels,setLabels]=useState<Record<string,MailLabel>>({});
 const [account,setAccount]=useState(''),[folder,setFolder]=useState<'inbox'|'sent'|'all'>(focusId?'all':'inbox'),[filter,setFilter]=useState(''),[q,setQ]=useState('');
 const [selected,setSelected]=useState(focusId||''),[message,setMessage]=useState<MailMessage|null>(null),[draft,setDraft]=useState<Draft|null>(null),[settings,setSettings]=useState(false),[fetching,setFetching]=useState(false),[v,setV]=useState(0);
 // Escape leaves the mail; from its settings it goes back to the messages first, so a box being typed in is not lost with the page.
 useEscape(!draft,()=>{if(settings)setSettings(false);else onClose()});
 // The open message (kept until the next one loads, hidden once nothing is selected).
 const shown=message&&message.id===selected?message:null;
 const loadCtx=useCallback(()=>mailRequest<MailContext>('context').then(c=>{setCtx(c);setError('')}).catch(e=>setError((e as Error).message)),[]);
 useEffect(()=>{void loadCtx()},[loadCtx]);
 // The person's own window first, then the colleagues' mailboxes the office's owner may choose.
 const own=(ctx?.accounts||[]).filter(inWindow),accounts=[...own,...(ctx?.accounts||[]).filter(a=>a.via==='admin')];
 const byId=useMemo(()=>new Map((ctx?.accounts||[]).map(a=>[a.id,a])),[ctx]);
 const senders=accounts.filter(a=>a.rights.includes('send')&&a.canSend&&a.active);
 const me=ctx?.members.find(m=>m.id===ctx.me);
 // The list follows the filters and refreshes when new mail arrives.
 useEffect(()=>{if(!ctx)return;let live=true;const t=setTimeout(()=>{mailRequest<MailSummary[]>('list',{accountId:account,folder,filter,q,limit:60}).then(r=>{if(live){setRows(r);setMore(r.length===60)}}).catch(e=>{if(live)setError((e as Error).message)})},q?250:0);
  return()=>{live=false;clearTimeout(t)}},[ctx,account,folder,filter,q,v]);
 useEffect(()=>{canvas.current?.scrollTo({top:0})},[selected]);
 // The case each letter is about and what it asks for, when the assistant has read it.
 const shownIds=(rows||[]).filter(r=>r.folder==='inbox').map(r=>r.id).slice(0,200).join(',');
 useEffect(()=>{if(!shownIds)return;let live=true;nightRequest<Record<string,MailLabel>>('mail',{ids:shownIds.split(',')}).then(r=>{if(live)setLabels(r)},()=>{});return()=>{live=false}},[shownIds]);
 useEffect(()=>onMailChanged(()=>setV(x=>x+1)),[]);
 useEffect(()=>{if(!selected)return;let live=true;mailRequest<MailMessage>('get',{id:selected}).then(m=>{if(!live)return;setMessage(m);if(m.folder==='inbox'){setRows(r=>r&&r.map(x=>x.id===m.id?{...x,read:true}:x));mailChanged()}}).catch(e=>{if(live){fail(e);setSelected('')}});return()=>{live=false}},[selected]);
 const loadMore=()=>{if(!rows?.length)return;mailRequest<MailSummary[]>('list',{accountId:account,folder,filter,q,limit:60,before:rows[rows.length-1].sentAt}).then(r=>{setRows(x=>[...(x||[]),...r]);setMore(r.length===60)},fail)};
 const fetchNow=()=>{setFetching(true);void syncMail(true).then(()=>{setV(x=>x+1);return loadCtx()}).finally(()=>setFetching(false))};
 const changed=(m:Partial<MailSummary>&{id:string})=>{setRows(r=>r&&r.map(x=>x.id===m.id?{...x,...m}:x));setMessage(x=>x&&x.id===m.id?{...x,...m}:x)};
 const sign=me?'\n\n'+me.name:'';
 const compose=(d:Partial<Draft>={})=>setDraft({accountId:(senders.find(s=>s.id===account)||senders[0])?.id||'',to:'',cc:'',subject:'',text:sign,attachments:[],...d});
 function replyTo(m:MailMessage,mode:'reply'|'all'|'forward'){
  const acc=byId.get(m.accountId),own=(acc?.address||'').toLowerCase(),from=senders.some(s=>s.id===m.accountId)?m.accountId:senders[0]?.id||'';
  const re=()=>m.subject.replace(/^((re|fw|fwd|رد|إعادة توجيه)\s*:\s*)+/i,'');
  if(mode==='forward'){compose({accountId:from,subject:'إعادة توجيه: '+re(),text:sign+`\n\n---------- رسالة معاد توجيهها ----------\nمن: ${personOf(m)} <${m.fromAddr}>\nالتاريخ: ${full(m.sentAt)}\nالموضوع: ${m.subject}\nإلى: ${addressText(m.to)}\n\n${m.text}`,
   attachments:m.attachmentList.filter(a=>a.path).map(a=>({path:a.path,name:a.name,mime:a.mime,size:a.size}))});return}
  const to=m.folder==='sent'?addressText(m.to):(m.replyTo||m.fromAddr);
  const cc=mode==='all'?addressText([...m.to,...m.cc].filter(a=>a.address.toLowerCase()!==own&&a.address.toLowerCase()!==to.toLowerCase())):'';
  compose({accountId:from,to,cc,subject:'رد: '+re(),text:sign+quoteFor(m,full(m.sentAt)),replyToId:m.folder==='inbox'?m.id:'',inReplyTo:m.messageId,references:m.messageId});
 }
 // The whole screen, like «المساعد»: the list on the dark side, one message on a clean page.
 const frame=(inside:ReactNode)=>createPortal(<section className={'mailroom'+(shown?' reading':'')} dir="rtl" aria-label="صفحة البريد">{inside}</section>,document.body);
 const simple=(inside:ReactNode)=>frame(<><aside className="mailroom-side"><header><b>البريد</b><span/><button type="button" className="asst-icon" aria-label="إغلاق البريد" onClick={onClose}><X size={16}/></button></header></aside><main className="mailroom-canvas">{inside}</main></>);
 if(error&&!ctx)return simple(<p className="asst-note" role="alert">{error}</p>);
 if(!ctx)return simple(<p className="asst-note" role="status">جارٍ تحميل البريد…</p>);
 const chosen=account?byId.get(account):null;
 const broken=(chosen?[chosen]:own).filter(a=>a.lastError&&(ctx.admin||a.ownerId===ctx.me)),waiting=(rows||[]).filter(r=>!r.read&&r.folder==='inbox').length;
 const settingsName=ctx.admin?'إعدادات البريد':'بريدي';
 if(settings)return frame(<Suspense fallback={null}><MailSettings ctx={ctx} onBack={()=>setSettings(false)} onClose={onClose} onChanged={()=>{setV(x=>x+1);return loadCtx()}}/></Suspense>);
 return frame(<>
  <aside className="mailroom-side">
   <header><b>البريد</b><span/>
    <button type="button" className="asst-icon" aria-label="جلب البريد" title="جلب البريد" onClick={fetchNow} disabled={fetching||!accounts.length}><RefreshCw size={15} className={fetching?'spin':''}/></button>
    <button type="button" className="asst-icon" aria-label={settingsName} title={settingsName} onClick={()=>setSettings(true)}><Settings2 size={15}/></button>
    <button type="button" className="asst-icon" aria-label="إغلاق البريد" title="إغلاق البريد" onClick={onClose}><X size={16}/></button></header>
   {accounts.length>0&&<><button type="button" className="mailroom-new" disabled={!senders.length} title={senders.length?undefined:'لا يوجد بريد تملك صلاحية الإرسال منه'} onClick={()=>compose()}><PenLine size={15}/> رسالة جديدة</button>
   <div className="mailroom-folders" role="group" aria-label="المجلد">{([['inbox','الوارد'],['sent','الصادر'],['all','الكل']] as const).map(([k,l])=><button type="button" key={k} aria-pressed={folder===k} onClick={()=>setFolder(k)}>{l}</button>)}</div>
   <div className="mailroom-find"><label className="mailroom-search"><Search size={14} aria-hidden/><input value={q} onChange={e=>setQ(e.target.value)} aria-label="بحث في البريد" placeholder="المرسل أو العنوان أو النص"/></label>
    <OfficeSelect label="عرض" value={filter} onChange={setFilter} empty="كل الرسائل" options={[['unread','غير المقروءة'],['open','بانتظار المتابعة'],['mine','المسندة إليّ']]}/>
    {(accounts.length>1||!own.length)&&<FilterSelect label="البريد" value={account} onChange={setAccount} empty={own.length?own.length===accounts.length?'كل الصناديق':'كل صناديقي':'اختر بريداً'} options={accounts.map(a=>({value:a.id,label:a.label||a.address,hint:[a.via==='own'||!a.ownerId?'':a.ownerName,VIA_HINT[a.via]].filter(Boolean).join(' · ')}))}/>}</div>
   {broken.map(a=><p key={a.id} className="mailroom-error"><AlertTriangle size={14}/> {a.address}: {a.lastError}</p>)}
   <div className="mail-list" role="list" aria-label="الرسائل">{!own.length&&!account?<p className="mailroom-none"><b>لم يُربط بريدك بعد</b>اربطه من الإعدادات، أو اختر بريداً من القائمة أعلاه.</p>:!rows?<p className="mailroom-none" role="status">جارٍ التحميل…</p>:!rows.length?<p className="mailroom-none"><b>لا توجد رسائل</b>{filter||q?'غيّر التصفية أو البحث.':'تظهر هنا الرسائل بعد جلبها من الخادم.'}</p>:<>
    {rows.map(r=>{const acc=byId.get(r.accountId);return <button key={r.id} role="listitem" className={'mail-row'+(r.read?'':' unread')+(selected===r.id?' active':'')} onClick={()=>setSelected(r.id)}>
     <span className="mail-row-top"><b>{r.folder==='sent'?'إلى: '+(r.to.map(t=>t.name||t.address).join('، ')||'—'):personOf(r)}</b><time>{stamp(r.sentAt)}</time></span>
     <span className="mail-subject">{r.subject||'(بلا عنوان)'}</span><span className="mail-snippet">{r.snippet}</span>
     {labels[r.id]?.ask&&<span className="mail-ask">المطلوب: {labels[r.id].ask}</span>}
     <span className="mail-tags">{labels[r.id]?.case&&<i>قضية {labels[r.id].case!.code}</i>}{accounts.length>1&&acc&&<i>{acc.ownerId?acc.ownerName:acc.label||'مشترك'}</i>}{r.folder==='sent'&&<i>صادر{r.sentBy?' · '+r.sentBy:''}</i>}{r.attachments>0&&<Paperclip size={12} aria-label="مرفقات"/>}
      {r.repliedAt&&<i><CornerDownLeft size={11}/> رد {r.repliedBy}</i>}{r.assignedName&&<i>{r.assignedName}</i>}{r.folder==='inbox'&&r.state==='done'&&!r.repliedAt&&<i>تمت</i>}</span></button>})}
    {more&&<button type="button" className="mail-more" onClick={loadMore}>رسائل أقدم</button>}</>}</div></>}
  </aside>
  <main className="mailroom-canvas" ref={canvas}>{shown?<Reader key={shown.id} m={shown} label={labels[shown.id]} onCase={id=>{onClose();openWorkspace('legal');requestOpen({type:'case',id})}} account={byId.get(shown.accountId)} onClose={()=>setSelected('')} onReply={mode=>replyTo(shown,mode)} onChanged={changed}/>
   :!own.length&&!account?<div className="asst-empty"><p className="asst-eyebrow">البريد</p><h2>لم يُربط بريدك بعد</h2>
     <p className="asst-note">{ctx.admin?'اربط بريدك أو بريد أحد الموظفين أو بريداً مشتركاً. يكفي عنوان البريد وكلمة مروره، كما في صفحة Webmail.':'اربط بريدك بعنوانه وكلمة مروره، كما في صفحة Webmail. ويظهر هنا أيضاً بريد الزميل الذي يسلمك عمله أو يضيفك إلى بريده.'}</p>
     <button type="button" className="asst-open" onClick={()=>setSettings(true)}><Settings2 size={14}/> فتح {settingsName}</button></div>
   :<div className="asst-empty"><p className="asst-eyebrow">{!chosen||chosen.via==='own'?'بريدي':chosen.ownerId?'بريد '+chosen.ownerName:chosen.label||'بريد مشترك'}</p><h2>اختر رسالة لقراءتها، <em>أو اكتب رسالة جديدة.</em></h2>
     <p className="asst-note">{!rows?'جارٍ التحميل…':waiting?`${waiting===1?'رسالة واحدة غير مقروءة':waiting===2?'رسالتان غير مقروءتين':waiting<11?waiting+' رسائل غير مقروءة':waiting+' رسالة غير مقروءة'} في القائمة.`:'لا توجد رسائل غير مقروءة في القائمة.'}</p></div>}</main>
  {draft&&<Composer draft={draft} senders={senders} onClose={()=>setDraft(null)} onSent={()=>{setDraft(null);setFolder(f=>f);setV(x=>x+1);if(selected){const id=selected;setSelected('');setTimeout(()=>setSelected(id))}}}/>}
 </>);
}

function Reader({m,label,onCase,account,onClose,onReply,onChanged}:{m:MailMessage;label?:MailLabel;onCase:(id:string)=>void;account?:MailAccount;onClose:()=>void;onReply:(mode:'reply'|'all'|'forward')=>void;onChanged:(m:Partial<MailSummary>&{id:string})=>void}){
 const [images,setImages]=useState(false),[note,setNote]=useState(m.note),[busy,setBusy]=useState(false);
 const remote=/<img[^>]+src=["']?https?:/i.test(m.html);
 const set=(data:Record<string,unknown>,done:string)=>{setBusy(true);mailRequest<MailSummary&{note:string}>('set_state',{id:m.id,...data}).then(r=>{onChanged(r);if('note' in data)setNote(r.note);toast.success(done)},fail).finally(()=>setBusy(false))};
 const download=(i:number)=>{mailFunction<{url:string}>('attachment',{messageId:m.id,index:i}).then(r=>{const a=document.createElement('a');a.href=r.url;a.rel='noopener';a.click()},fail)};
 const inbox=m.folder==='inbox';
 return <article className="mail-message">
  <div className="mail-message-head"><p className="asst-eyebrow">{inbox?'الوارد':'الصادر'} · {account?account.ownerId?'بريد '+account.ownerName:account.label||'بريد مشترك':'البريد'}</p><button type="button" className="mail-close" aria-label="إغلاق الرسالة" title="إغلاق الرسالة" onClick={onClose}><X size={18}/></button></div>
  <h3 className="asst-title" dir="auto">{m.subject||'(بلا عنوان)'}</h3>
  <div className="mail-who"><span className="chat-avatar" aria-hidden>{(m.fromName||m.fromAddr).trim().slice(0,1).toUpperCase()}</span>
   <div><p>{m.fromName?<><b>{m.fromName}</b> <small dir="ltr">{m.fromAddr}</small></>:<b dir="ltr">{m.fromAddr}</b>}{m.sentBy&&<small> · أرسلها {m.sentBy}</small>}</p>
    <p><small>إلى <span dir="auto">{addressText(m.to)||'—'}</span>{m.cc.length>0&&<> · نسخة <span dir="auto">{addressText(m.cc)}</span></>}</small></p></div><time>{full(m.sentAt)}</time></div>
  {label&&(label.ask||label.case)&&<p className="mail-read">{label.ask&&<span>المطلوب: {label.ask}</span>}{label.case&&<button type="button" className="asst-open" onClick={()=>onCase(label.case!.id)}>قد تخص القضية {label.case.code}</button>}</p>}
  <div className="mail-actions">{m.canSend&&<><button type="button" className="asst-open solid" onClick={()=>onReply('reply')}><Reply size={14}/> رد</button><button type="button" className="asst-open" onClick={()=>onReply('all')}><ReplyAll size={14}/> رد على الكل</button><button type="button" className="asst-open" onClick={()=>onReply('forward')}><Forward size={14}/> إعادة توجيه</button></>}
   {inbox&&<button type="button" className="asst-open" onClick={()=>{mailRequest('mark',{ids:[m.id],read:false}).then(()=>{onChanged({id:m.id,read:false});mailChanged();onClose()},fail)}}><EyeOff size={14}/> غير مقروءة</button>}
   {inbox&&<button type="button" className="asst-open" disabled={busy} onClick={()=>set({state:m.state==='done'?'open':'done'},m.state==='done'?'أُعيد فتح الرسالة':'عُلّمت الرسالة منتهية')}>{m.state==='done'?<><RotateCcw size={14}/> إعادة فتح</>:<><Check size={14}/> تمت المتابعة</>}</button>}
   {m.html&&remote&&!images&&<button type="button" className="asst-open" onClick={()=>setImages(true)}><ImageIcon size={14}/> عرض الصور الخارجية</button>}</div>
  <div className="asst-answer mail-paper">{m.html?<iframe className="mail-frame" title="نص الرسالة" sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={framedHtml(m.html,images)}/>
   :<div className="mail-text" dir="auto">{m.text||'(رسالة بلا نص)'}</div>}</div>
  {m.attachmentList.length>0&&<ul className="mail-attachments">{m.attachmentList.map((a,i)=><li key={i}><button type="button" className="asst-open" disabled={!a.path} title={a.path?undefined:'المرفق أكبر من 15 ميجابايت؛ افتحه من بريدك مباشرة'} onClick={()=>download(i)}><Paperclip size={14}/> <span dir="auto">{a.name}</span> <small>{sizeText(a.size)}</small></button></li>)}</ul>}
  <div className="mail-follow">
   <OfficeSelect label="المتابِع" value={m.assignedTo} onChange={v=>set({assignedTo:v},v?'أُسندت الرسالة':'أُلغي الإسناد')} empty="بلا إسناد" options={m.people.map(p=>[p.id,p.name])}/>
   <label className="field mail-note"><span>ملاحظة داخلية</span><span className="mail-note-row"><input value={note} onChange={e=>setNote(e.target.value)} placeholder="لا تُرسل مع البريد"/>{note!==m.note&&<button type="button" className="btn" disabled={busy} onClick={()=>set({note},'حُفظت الملاحظة')}>حفظ</button>}</span></label>
   {(m.repliedAt||m.readBy.length>0)&&<small>{m.repliedAt&&<>رد عليها {m.repliedBy} · {full(m.repliedAt)}. </>}{m.readBy.length>0&&<>قرأها: {m.readBy.map(r=>`${r.name} (${stamp(r.at)})`).join('، ')}</>}</small>}</div>
 </article>;
}

function Composer({draft,senders,onClose,onSent}:{draft:Draft;senders:MailAccount[];onClose:()=>void;onSent:()=>void}){
 const [d,setD]=useState(draft),[busy,setBusy]=useState(false),[uploading,setUploading]=useState(0);
 const file=useRef<HTMLInputElement>(null);
 const to=parseAddresses(d.to),cc=parseAddresses(d.cc);
 const needs=[d.accountId?'':'اختر البريد الذي تُرسل منه',to.list.length?'':'اكتب عنوان المستلم',to.bad.length||cc.bad.length?'عناوين غير صحيحة: '+[...to.bad,...cc.bad].join('، '):'',d.subject.trim()||d.text.trim()?'':'اكتب الموضوع أو النص',uploading?'انتظر اكتمال رفع المرفقات':''];
 const attach=async(files:FileList)=>{for(const f of Array.from(files)){if(f.size>15*1024*1024){toast.error(`${f.name}: الحد 15 ميجابايت للملف.`);continue}
  setUploading(n=>n+1);try{const path=await uploadAttachment(d.accountId,f);setD(x=>({...x,attachments:[...x.attachments,{path,name:f.name,mime:f.type||'application/octet-stream',size:f.size}]}))}catch(e){fail(e)}finally{setUploading(n=>n-1)}}};
 const send=()=>{setBusy(true);mailFunction('send',{message:{accountId:d.accountId,to:to.list,cc:cc.list,subject:d.subject.trim(),text:d.text,replyToId:d.replyToId||'',inReplyTo:d.inReplyTo||'',references:d.references||'',attachments:d.attachments}})
  .then(()=>{toast.success('أُرسلت الرسالة');mailChanged();onSent()},fail).finally(()=>setBusy(false))};
 const from=senders.find(s=>s.id===d.accountId);
 return <EditorDialog title={d.replyToId||d.inReplyTo?'رد':'رسالة جديدة'} description={from?`تُرسل من ${from.displayName?from.displayName+' · ':''}${from.address}`:'اختر البريد الذي تُرسل منه.'} busy={busy} onClose={onClose}>
  <div className="form-grid mail-compose">
   <OfficeSelect label="من" value={d.accountId} onChange={v=>setD({...d,accountId:v,attachments:v===d.accountId?d.attachments:d.attachments.filter(a=>!a.path.startsWith('outgoing/'))})} options={senders.map(s=>[s.id,(s.label||s.address)+(s.ownerId?' · '+s.ownerName:'')])}/>
   <label className="field wide"><span>إلى</span><input dir="ltr" value={d.to} onChange={e=>setD({...d,to:e.target.value})} placeholder="name@example.com، عدة عناوين بفاصلة"/></label>
   <label className="field wide"><span>نسخة</span><input dir="ltr" value={d.cc} onChange={e=>setD({...d,cc:e.target.value})}/></label>
   <Field label="الموضوع" value={d.subject} onChange={v=>setD({...d,subject:v})} wide/>
   <label className="field wide"><span>النص</span><textarea className="mail-body" dir="auto" rows={12} value={d.text} onChange={e=>setD({...d,text:e.target.value})}/></label></div>
  <div className="mail-compose-files">{d.attachments.map((a,i)=><span key={a.path} className="tag"><Paperclip size={12}/> {a.name} <small>{sizeText(a.size)}</small><button className="icon-btn" aria-label={'إزالة '+a.name} onClick={()=>setD({...d,attachments:d.attachments.filter((_,k)=>k!==i)})}><X size={12}/></button></span>)}
   {uploading>0&&<span className="muted" role="status">جارٍ رفع {uploading}…</span>}
   <input ref={file} type="file" multiple hidden onChange={e=>{if(e.target.files)void attach(e.target.files);e.target.value=''}}/><button className="btn" disabled={!d.accountId} onClick={()=>file.current?.click()}><Paperclip size={15}/> إرفاق ملف</button></div>
  <Needs items={needs}/>
  <div className="actions"><button className="btn primary" disabled={busy||needs.some(Boolean)} onClick={send}><Send size={15}/> {busy?'جارٍ الإرسال…':'إرسال'}</button><button className="btn" disabled={busy} onClick={onClose}>إلغاء</button></div>
 </EditorDialog>;
}
