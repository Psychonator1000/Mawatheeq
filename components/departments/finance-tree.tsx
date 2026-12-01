import {useState} from 'react';
import {ChevronDown,ChevronLeft,Plus,Pencil,Trash2,MoveRight} from 'lucide-react';
import {toast} from 'sonner';
import {financeRequest} from '@/lib/local-auth';
import {ACCOUNT_TYPES,type BooksSetup} from '@/lib/books';
import {levels,matchesAll,type CostCentre,type FinanceData,type TreeGroup} from '@/lib/finance';
import {Field} from '../shared';
import {OfficeSelect} from '../office-shared';

const LEVEL_NAMES=['','المستوى الأول','المستوى الثاني','المستوى الثالث','المستوى الرابع','المستوى الخامس'];
const fail=(e:unknown)=>toast.error((e as Error).message);

/**
 * «شجرة الحسابات»: five levels, as the accountant described them (الأصول › الأصول المتداولة › النقدية › البنوك › each
 * bank). The levels are headings; the accounts the books post to sit at the end of their branch.
 */
export function AccountTree({data,setup,reload}:{data:FinanceData;setup:BooksSetup;reload:()=>void}){
 const [closed,setClosed]=useState<Set<string>>(new Set()),[q,setQ]=useState(''),[adding,setAdding]=useState<{parentId:string;name:string}|null>(null),[editing,setEditing]=useState<TreeGroup|null>(null),[name,setName]=useState(''),[moving,setMoving]=useState('');
 const depth=levels(data.groups),kids=(id:string)=>data.groups.filter(g=>g.parentId===id).sort((a,b)=>a.code.localeCompare(b.code));
 const accountsOf=(id:string)=>setup.accounts.filter(a=>data.links[a.id]===id).sort((a,b)=>a.code.localeCompare(b.code));
 const loose=setup.accounts.filter(a=>!data.links[a.id]||!data.groups.some(g=>g.id===data.links[a.id]));
 const leafGroups=data.groups.filter(g=>!data.groups.some(x=>x.parentId===g.id));
 const shows=(g:TreeGroup):boolean=>!q||matchesAll(q,g.code,g.name)||kids(g.id).some(shows)||accountsOf(g.id).some(a=>matchesAll(q,a.code,a.name));
 const toggle=(id:string)=>setClosed(c=>{const n=new Set(c);if(n.has(id))n.delete(id);else n.add(id);return n});
 const save=async(group:Partial<TreeGroup>)=>{try{await financeRequest('save_group',{group});toast.success('حُفظ المستوى');setAdding(null);setEditing(null);reload()}catch(e){fail(e)}};
 const remove=async(g:TreeGroup)=>{if(!confirm('حذف «'+g.name+'»؟'))return;try{await financeRequest('delete_group',{id:g.id});toast.success('حُذف');reload()}catch(e){fail(e)}};
 const move=async(accountId:string,groupId:string)=>{try{await financeRequest('link_account',{accountId,groupId});toast.success('نُقل الحساب');setMoving('');reload()}catch(e){fail(e)}};
 const mover=(id:string,current:string)=>moving===id?<span className="fin-node-do fin-move"><OfficeSelect label="نقل إلى" value={current} onChange={v=>{if(v&&v!==current)void move(id,v)}} options={leafGroups.map(x=>[x.id,x.code+' · '+x.name])}/><button type="button" className="btn" onClick={()=>setMoving('')}>إلغاء</button></span>
  :<span className="fin-node-do"><button type="button" className="icon-btn" aria-label="نقل الحساب إلى مستوى آخر" title="نقل إلى مستوى آخر" onClick={()=>setMoving(id)}><MoveRight size={13}/></button></span>;
 const node=(g:TreeGroup):React.ReactNode=>{if(!shows(g))return null;const open=!!q||!closed.has(g.id),lv=depth.get(g.id)||1,sub=kids(g.id),acc=accountsOf(g.id);
  return <li key={g.id} className={'fin-node lv'+lv}><div className="fin-node-head">
   <button type="button" className="fin-twist" aria-expanded={open} aria-label={(open?'طي ':'فتح ')+g.name} onClick={()=>toggle(g.id)} disabled={!sub.length&&!acc.length}>{sub.length||acc.length?open?<ChevronDown size={14}/>:<ChevronLeft size={14}/>:<span className="fin-dot"/>}</button>
   <b className="mono">{g.code}</b>{editing?.id===g.id?<><input aria-label="اسم المستوى" value={name} onChange={e=>setName(e.target.value)}/><button className="btn" onClick={()=>void save({...g,name})}>حفظ</button><button className="btn" onClick={()=>setEditing(null)}>إلغاء</button></>:<span>{g.name}</span>}
   <small className="muted">{LEVEL_NAMES[lv]} · {sub.length?sub.length+' فرع':acc.length+' حساب'}</small>
   {data.canEdit&&editing?.id!==g.id&&<span className="fin-node-do">{lv<4&&<button type="button" className="icon-btn" aria-label={'إضافة مستوى تحت '+g.name} title="إضافة مستوى تحته" onClick={()=>setAdding({parentId:g.id,name:''})}><Plus size={13}/></button>}
    <button type="button" className="icon-btn" aria-label={'تعديل '+g.name} onClick={()=>{setEditing(g);setName(g.name)}}><Pencil size={13}/></button>{!sub.length&&!acc.length&&<button type="button" className="icon-btn" aria-label={'حذف '+g.name} onClick={()=>void remove(g)}><Trash2 size={13}/></button>}</span>}</div>
   {adding?.parentId===g.id&&<div className="fin-add"><input aria-label="اسم المستوى الجديد" placeholder={'اسم '+LEVEL_NAMES[lv+1]} value={adding.name} onChange={e=>setAdding({...adding,name:e.target.value})}/><button className="btn primary" disabled={!adding.name.trim()} onClick={()=>void save({parentId:g.id,name:adding.name})}>إضافة</button><button className="btn" onClick={()=>setAdding(null)}>إلغاء</button></div>}
   {open&&(sub.length>0||acc.length>0)&&<ul>{sub.map(node)}{acc.filter(a=>!q||matchesAll(q,a.code,a.name)||matchesAll(q,g.name)).map(a=><li key={a.id} className={'fin-node fin-account lv'+(lv+1)}><div className="fin-node-head"><span className="fin-dot"/><b className="mono">{a.code}</b><span>{a.name}</span>
    <small className="muted">{LEVEL_NAMES[Math.min(5,lv+1)]} · حساب · {ACCOUNT_TYPES[a.type].label}{a.deprecated?' · موقوف':''}</small>
    {data.canEdit&&mover(a.id,g.id)}</div></li>)}</ul>}
  </li>};
 return <section className="panel fin-block fin-tree">
  <div className="department-filters fin-filters"><Field label="بحث في الشجرة" value={q} onChange={setQ}/>{data.canEdit&&<button type="button" className="btn" onClick={()=>setAdding({parentId:'',name:''})}><Plus size={15}/> مستوى أول</button>}
   <button type="button" className="btn" onClick={()=>setClosed(new Set(data.groups.filter(g=>(depth.get(g.id)||1)>=2).map(g=>g.id)))}>طي الفروع</button><button type="button" className="btn" onClick={()=>setClosed(new Set())}>فتح الكل</button></div>
  {adding?.parentId===''&&<div className="fin-add"><input aria-label="اسم المستوى الأول" placeholder="مثل: الأصول" value={adding.name} onChange={e=>setAdding({...adding,name:e.target.value})}/><button className="btn primary" disabled={!adding.name.trim()} onClick={()=>void save({parentId:'',name:adding.name})}>إضافة</button><button className="btn" onClick={()=>setAdding(null)}>إلغاء</button></div>}
  <ul className="fin-nodes">{kids('').map(node)}</ul>
  {loose.length>0&&<><h3>حسابات خارج الشجرة</h3><ul className="fin-nodes">{loose.map(a=><li key={a.id} className="fin-node fin-account"><div className="fin-node-head"><span className="fin-dot"/><b className="mono">{a.code}</b><span>{a.name}</span>
   {data.canEdit&&mover(a.id,'')}</div></li>)}</ul></>}
  <p className="muted">الحسابات الجديدة تُضاف من «دليل الحسابات» ثم توضع في مكانها هنا. البنوك (مثل الوطني وبوبيان) تحت 1111 البنوك.</p>
 </section>;
}

/** «تسلسل مراكز التكلفة»: cost centres as a tree, each numbered after its parent (1 › 101 › 10101). */
export function CostCentreTree({data,reload}:{data:FinanceData;reload:()=>void}){
 const [q,setQ]=useState(''),[draft,setDraft]=useState<Partial<CostCentre>|null>(null);
 const depth=levels(data.costCentres),kids=(id:string)=>data.costCentres.filter(c=>(c.parentId||'')===id).sort((a,b)=>a.code.localeCompare(b.code,undefined,{numeric:true}));
 const used=(id:string)=>data.contracts.filter(c=>c.costCentreId===id).length;
 const shows=(c:CostCentre):boolean=>!q||matchesAll(q,c.code,c.name)||kids(c.id).some(shows);
 const save=async()=>{if(!draft?.name?.trim())return;try{await financeRequest('save_cost_centre',{centre:draft});toast.success('حُفظ مركز التكلفة');setDraft(null);reload()}catch(e){fail(e)}};
 const node=(c:CostCentre):React.ReactNode=>shows(c)?<li key={c.id} className={'fin-node lv'+(depth.get(c.id)||1)}><div className="fin-node-head"><span className="fin-dot"/><b className="mono">{c.code||'—'}</b><span>{c.name}</span>
   <small className="muted">{kids(c.id).length?kids(c.id).length+' فرع · ':''}{used(c.id)} عقد{c.active?'':' · موقوف'}</small>
   {data.canEdit&&<span className="fin-node-do"><button type="button" className="icon-btn" aria-label={'فرع تحت '+c.name} onClick={()=>setDraft({parentId:c.id,name:'',active:true})}><Plus size={13}/></button><button type="button" className="icon-btn" aria-label={'تعديل '+c.name} onClick={()=>setDraft(c)}><Pencil size={13}/></button></span>}</div>
  {kids(c.id).length>0&&<ul>{kids(c.id).map(node)}</ul>}</li>:null;
 return <section className="panel fin-block fin-tree">
  <div className="department-filters fin-filters"><Field label="بحث" value={q} onChange={setQ}/>{data.canEdit&&<button type="button" className="btn primary" onClick={()=>setDraft({parentId:'',name:'',active:true})}><Plus size={15}/> مركز رئيسي</button>}</div>
  {draft&&<div className="fin-add form-grid"><Field label="اسم مركز التكلفة" value={draft.name||''} onChange={v=>setDraft({...draft,name:v})}/>
   <OfficeSelect label="تحت" value={draft.parentId||''} onChange={v=>setDraft({...draft,parentId:v})} empty="مركز رئيسي" options={data.costCentres.filter(c=>c.id!==draft.id).map(c=>[c.id,(c.code?c.code+' · ':'')+c.name])}/>
   {draft.id&&<OfficeSelect label="الحالة" value={draft.active===false?'0':'1'} onChange={v=>setDraft({...draft,active:v!=='0'})} options={[['1','مستخدم'],['0','موقوف']]}/>}
   <div className="actions"><button className="btn primary" disabled={!draft.name?.trim()} onClick={()=>void save()}>حفظ</button><button className="btn" onClick={()=>setDraft(null)}>إلغاء</button></div>
   <p className="muted wide">يُعطى الرقم تلقائياً بعد رقم المركز الأعلى؛ ونقل المركز تحت مركز آخر يعطيه رقماً جديداً.</p></div>}
  {data.costCentres.length?<ul className="fin-nodes">{kids('').map(node)}</ul>:<p className="muted">لا مراكز تكلفة بعد. مثال: 1 القضايا › 101 قضايا الشركات › 10101 شركة معينة.</p>}
 </section>;
}
