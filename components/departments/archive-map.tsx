import {useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {CalendarClock,ClipboardCheck,MapPin,Plus,Printer,ScanLine,Search,X,PackagePlus,Pencil,GripVertical,MoveRight,Trash2} from 'lucide-react';
import {toast} from 'sonner';
import {departmentRequest} from '@/lib/local-auth';
import {newDepartmentRecord,type CaseSummary,type DepartmentRecord} from '@/lib/departments';
import {CUSTODY_STATES,locationLabel,type ArchiveFile,type ArchiveLocation,type ArchiveMovement,type Custody,type LocationData,cabinetLabel} from '@/lib/archive';
import {normalizeSearch} from '@/lib/case-browse';
import {formatDate,todayISO} from '@/lib/domain';
import {listHtml,printHtml} from '@/lib/print';
import {Field,Empty} from '../shared';
import {OfficeSelect} from '../office-shared';
import {EditorDialog} from './shared';
import Needs from '../needs';
import RemoveCabinet from './archive-cabinet-remove';
import ShelfPeriod from './archive-shelf-dates';
import {covers,isSittingShelf,monthName,monthRange,shelfEnded,shelfPeriod,shiftMonth,type Sitting} from '@/lib/archive-shelves';
import {CompactDate} from '../date-picker';
import {enNumericCompare} from '@/lib/domain';

const save=<T,>(record:DepartmentRecord<T>)=>departmentRequest<DepartmentRecord<T>>('save_record',{workspace:'archive',record});
const byCode=(a:ArchiveLocation,b:ArchiveLocation)=>enNumericCompare(a.payload.code,b.payload.code);
const slotName=(l:ArchiveLocation)=>[l.payload.shelf&&(/^\d/.test(l.payload.shelf)?'رف '+l.payload.shelf:l.payload.shelf),l.payload.box&&'صندوق '+l.payload.box].filter(Boolean).join(' · ')||l.payload.code;
type Cabinet={name:string;slots:ArchiveLocation[]};
// A room's cabinets stand in columns; a column holds one cabinet or several stacked one under another.
type Room={name:string;cabinets:Cabinet[];columns:Cabinet[][]};

/**
 * «خريطة الحفظ»: the archive room as it stands. Each room shows its cabinets, each cabinet its drawers or shelves
 * with how full they are. Searching a file lights up the drawer it sits in; picking a drawer lists its files and lets
 * you place files there by scanning them, one after another.
 */
export default function ArchiveMap({sittings,locations,files,custody:stored,cases,canEdit,canPrint,caseRef,onEdit,onAdd,onStocktake,onChanged}:{/** Each file's sittings, soonest first. */sittings:Map<string,Sitting[]>;locations:ArchiveLocation[];files:ArchiveFile[];custody:Map<string,Custody>;cases:CaseSummary[];canEdit:boolean;canPrint:boolean;caseRef:(f:ArchiveFile)=>string;onEdit:(l:ArchiveLocation)=>void;onAdd?:()=>void;onStocktake:(l:ArchiveLocation)=>void;onChanged:()=>void}){
 const today=todayISO(),[day,setDay]=useState(''),[naming,setNaming]=useState<ArchiveLocation|null>(null);
 const [q,setQ]=useState(''),[found,setFound]=useState<ArchiveFile|null>(null),[picked,setPicked]=useState<string>(''),[cabinet,setCabinet]=useState(false);
 // A move shows at once: the file sits in its new drawer while the save goes out, and goes back if the save fails.
 // Each shown move lasts until fresh records for that file arrive.
 const [moved,setMoved]=useState<Map<string,{to:string;base:Custody|undefined}>>(()=>new Map());
 const custody=useMemo(()=>{const live=[...moved].filter(([id,m])=>stored.get(id)===m.base);if(!live.length)return stored;
  const map=new Map(stored);for(const [id,m] of live)map.set(id,{...m.base!,locationId:m.to});return map},[stored,moved]);
 const shift=(f:ArchiveFile,to:string|null)=>setMoved(prev=>{const next=new Map(prev);if(to===null)next.delete(f.id);else next.set(f.id,{to,base:stored.get(f.id)});return next});
 const cu=(f:ArchiveFile)=>custody.get(f.id)!;
 const [over,setOver]=useState<string>(''),[landed,setLanded]=useState<string>('');
 // Picking a file up: it leaves its row as a card that follows the pointer, and drops into the drawer under it.
 type Drag={f:ArchiveFile;w:number;dx:number;dy:number;x:number;y:number;phase:'drag'|'drop'|'back';tx:number;ty:number;to:string};
 const [drag,setDrag]=useState<Drag|null>(null),dragRef=useRef<Drag|null>(null);
 const [gone,setGone]=useState('');
 // The row leaves the list while its file is in the air, and comes back as the card flies home.
 const dragging=drag&&drag.phase!=='back'?drag.f.id:gone;
 const put=(d:Drag|null)=>{dragRef.current=d;setDrag(d)};
 function grab(f:ArchiveFile,e:React.PointerEvent<HTMLElement>){
  if(e.button!==0||(e.target as HTMLElement).closest('button,select,input,a'))return;
  const row=e.currentTarget,box=row.getBoundingClientRect(),sx=e.clientX,sy=e.clientY,origin={x:box.left,y:box.top};let started=false;
  const slotAt=(x:number,y:number)=>(document.elementFromPoint(x,y)?.closest('[data-slot]') as HTMLElement|null);
  const move=(ev:PointerEvent)=>{
   if(!started){if(Math.hypot(ev.clientX-sx,ev.clientY-sy)<5)return;started=true;row.setPointerCapture?.(ev.pointerId)}
   ev.preventDefault();const el=slotAt(ev.clientX,ev.clientY),id=el&&!el.classList.contains('closed')?el.dataset.slot||'':'';setOver(id);
   put({f,w:Math.min(box.width,260),dx:sx-box.left,dy:sy-box.top,x:ev.clientX,y:ev.clientY,phase:'drag',tx:0,ty:0,to:id})};
  const up=(ev:PointerEvent)=>{removeEventListener('pointermove',move);removeEventListener('pointerup',up);removeEventListener('pointercancel',up);
   if(!started)return;const d=dragRef.current;setOver('');if(!d)return;
   const el=slotAt(ev.clientX,ev.clientY),l=el?locations.find(x=>x.id===el.dataset.slot&&!x.archived):undefined;
   if(l&&l.id!==cu(f).locationId){const r=el!.getBoundingClientRect();put({...d,phase:'drop',tx:r.left+r.width/2,ty:r.top+r.height/2});setGone(f.id);setTimeout(()=>{put(null);void moveTo(f,l).finally(()=>setGone(''))},320)}
   else{put({...d,phase:'back',tx:origin.x+d.dx,ty:origin.y+d.dy});setTimeout(()=>put(null),340)}};
  addEventListener('pointermove',move,{passive:false});addEventListener('pointerup',up);addEventListener('pointercancel',up)}
 // Moving a file to a drawer, by drag and drop or from its row: a «نقل» movement in its history.
 async function moveTo(f:ArchiveFile,l:ArchiveLocation){const c=cu(f);
  if(c.locationId===l.id)return;
  if(c.state!=='in'){toast.error(`${f.payload.number} ليس في الأرشيف الآن (${CUSTODY_STATES[c.state]}${c.holder?': '+c.holder:''}).`);return}
  shift(f,l.id);setLanded(l.id);setTimeout(()=>setLanded(''),900);
  try{await save({...newDepartmentRecord('archive','movement',{type:'move',date:todayISO(),holder:'',holderId:'',purpose:'',dueDate:'',locationId:l.id,notes:'نُقل إلى '+l.payload.code}),caseId:f.caseId,subjectId:f.id} as unknown as DepartmentRecord<ArchiveMovement['payload']>);
   toast.success(`نُقل ${f.payload.number} إلى ${slotName(l)}`);onChanged()}catch(e){shift(f,null);toast.error((e as Error).message)}}
 async function unplace(f:ArchiveFile){shift(f,'');try{await departmentRequest('unplace_file',{workspace:'archive',fileId:f.id});toast.success(`رُفع ${f.payload.number} من مكانه`);onChanged()}catch(e){shift(f,null);toast.error((e as Error).message)}}
 // Arranging cabinets: a cabinet is picked up by its top and dropped above or under another cabinet, beside a column, or
 // into another room. Its drawers take the room's name, and each cabinet keeps its column and its place in it (column ×
 // 100 + row). It shows at once while it saves.
 const latest=useRef(new Map<string,ArchiveLocation>());
 // A shown change stays until the server holds it: while its save is pending (rev Infinity), then up to the revision
 // that save produced. A newer revision (someone else's change) wins.
 const [arranged,setArranged]=useState<Map<string,{patch:Partial<LocationData>;rev:number}>>(()=>new Map());
 const placed=useMemo(()=>locations.map(l=>{const o=arranged.get(l.id);return o&&l.revision<=o.rev?{...l,payload:{...l.payload,...o.patch}}:l}),[locations,arranged]);
 const [saving,setSaving]=useState(false);
 // Changes to many places at once (arranging, renaming): they show at once, save one by one, and go back if a save fails.
 async function patchPlaces(changes:{l:ArchiveLocation;patch:Partial<LocationData>}[],done:string){
  // Saves build on the latest saved copy of each place, so arranging again before the list reloads never sends an old revision.
  if(!changes.length)return;setSaving(true);const bases=new Map(locations.map(l=>{const f=latest.current.get(l.id);return [l.id,f&&f.revision>l.revision?f:l]}));
  setArranged(prev=>{const n=new Map(prev);for(const c of changes)n.set(c.l.id,{patch:{...prev.get(c.l.id)?.patch,...c.patch},rev:Infinity});return n});
  try{for(const c of changes){const l=bases.get(c.l.id)!;const r=await save({...l,payload:{...l.payload,...c.patch}} as unknown as DepartmentRecord<LocationData>);latest.current.set(r.id,r as unknown as ArchiveLocation);
    setArranged(prev=>{const n=new Map(prev),o=n.get(r.id);if(o)n.set(r.id,{...o,rev:r.revision});return n})}toast.success(done);onChanged()}
  catch(e){setArranged(prev=>{const n=new Map(prev);for(const c of changes)n.delete(c.l.id);return n});toast.error((e as Error).message);onChanged()}
  finally{setSaving(false)}}
 const [renaming,setRenaming]=useState<{room:string;cab:string;value:string}|null>(null);
 function rename(){const r=renaming;setRenaming(null);if(!r)return;const value=r.value.trim(),room=rooms.find(x=>x.name===r.room),c=room?.cabinets.find(x=>x.name===r.cab);
  if(!room||!c||value===c.name)return;if(room.cabinets.some(x=>x.name===value)){toast.error(`يوجد في ${r.room} خزانة باسم ${value||'«بلا خزانة»'}.`);return}
  if(value.length>40){toast.error('اسم الخزانة طويل جداً.');return}
  void patchPlaces(c.slots.map(l=>({l,patch:{cabinet:value}})),value?`سُمّيت الخزانة «${value}»`:'أصبحت أدراجها بلا خزانة')}
 type CabDrag={room:string;cab:string;label:string;w:number;dx:number;dy:number;x:number;y:number;phase:'drag'|'drop'|'back';tx:number;ty:number;into:string;col:number|null;at:string|null;side:'above'|'under'};
 const [cab,setCab]=useState<CabDrag|null>(null),cabRef=useRef<CabDrag|null>(null);
 const putCab=(d:CabDrag|null)=>{cabRef.current=d;setCab(d)};
 const [removing,setRemoving]=useState<{room:string;cabinet:Cabinet}|null>(null);
 const roomName=(label:string)=>label==='بلا غرفة'?'':label;
 async function arrange(fromRoom:string,cabName:string,to:{into:string;col:number|null;at:string|null;side:'above'|'under'}){
  const target=rooms.find(r=>r.name===to.into),moving=rooms.find(r=>r.name===fromRoom)?.cabinets.find(c=>c.name===cabName);if(!target||!moving)return;
  const cols=target.columns.map(col=>col.filter(c=>!(fromRoom===to.into&&c.name===cabName)));
  if(to.col===null||!cols[to.col])cols.push([moving]);
  else{const col=cols[to.col],i=to.at===null?-1:col.findIndex(c=>c.name===to.at);col.splice(i<0?col.length:i+(to.side==='under'?1:0),0,moving)}
  const changes:{l:ArchiveLocation;patch:Partial<LocationData>}[]=[];
  cols.filter(col=>col.length).forEach((col,ci)=>col.forEach((c,ri)=>{for(const l of c.slots){const name=roomName(to.into),position=String((ci+1)*100+ri);if(l.payload.name!==name||(l.payload.position||'')!==position)changes.push({l,patch:{name,position}})}}));
  void patchPlaces(changes,`${moving.name?cabinetLabel(moving.name):'الأدراج بلا خزانة'}: ${fromRoom===to.into?'رُتّبت':'نُقلت إلى '+to.into}`)}
 function grabCabinet(room:string,c:Cabinet,e:React.PointerEvent<HTMLElement>){
  if(!canEdit||e.button!==0||(e.target as HTMLElement).closest('button,input'))return;
  if(saving){toast.message('يُحفظ الترتيب السابق… لحظة ثم أعد المحاولة.');return}
  const box=(e.currentTarget.closest('.map-cabinet') as HTMLElement).getBoundingClientRect(),sx=e.clientX,sy=e.clientY;let started=false;
  const label=(c.name?cabinetLabel(c.name):'بلا خزانة')+` · ${c.slots.length} ${c.slots.length>2&&c.slots.length<11?'أدراج':'درج'}`;
  // Over a cabinet: above or under it by which half the pointer is on. Over a column's empty end: under its last cabinet.
  // Anywhere else in a room: a new column at the end.
  const aim=(x:number,y:number)=>{const el=document.elementFromPoint(x,y),cb=el?.closest('[data-cabinet]') as HTMLElement|null,cl=el?.closest('[data-col]') as HTMLElement|null,rm=el?.closest('[data-room]') as HTMLElement|null;
   const into=cb?.dataset.room||cl?.dataset.room||rm?.dataset.room||'',col=cl?Number(cl.dataset.col):null;
   if(cb&&!(cb.dataset.room===room&&cb.dataset.cabinet===c.name)){const r=cb.getBoundingClientRect();return {into,col,at:cb.dataset.cabinet??'',side:y<r.top+r.height/2?'above' as const:'under' as const}}
   return {into,col,at:null,side:'under' as const}};
  const move=(ev:PointerEvent)=>{
   if(!started){if(Math.hypot(ev.clientX-sx,ev.clientY-sy)<5)return;started=true}
   ev.preventDefault();const t=aim(ev.clientX,ev.clientY);
   putCab({room,cab:c.name,label,w:box.width,dx:sx-box.left,dy:sy-box.top,x:ev.clientX,y:ev.clientY,phase:'drag',tx:0,ty:0,...t})};
  const up=(ev:PointerEvent)=>{removeEventListener('pointermove',move);removeEventListener('pointerup',up);removeEventListener('pointercancel',up);
   if(!started)return;const d=cabRef.current;if(!d)return;const t=aim(ev.clientX,ev.clientY);
   if(t.into){putCab(null);void arrange(room,c.name,t)}
   else{putCab({...d,phase:'back',tx:box.left+d.dx,ty:box.top+d.dy});setTimeout(()=>putCab(null),340)}};
  addEventListener('pointermove',move,{passive:false});addEventListener('pointerup',up);addEventListener('pointercancel',up)}
 const rooms=useMemo<Room[]>(()=>{const m=new Map<string,Map<string,ArchiveLocation[]>>();
  for(const l of placed.filter(l=>!l.archived).sort(byCode)){const r=l.payload.name||'بلا غرفة',c=l.payload.cabinet||'';if(!m.has(r))m.set(r,new Map());const cm=m.get(r)!;if(!cm.has(c))cm.set(c,[]);cm.get(c)!.push(l)}
  // A cabinet never arranged stands in its own column, after the arranged ones, in code order.
  // A cabinet stands where most of its drawers say, so one left half-saved still shows in one place.
  const pos=(slots:ArchiveLocation[])=>{const n=new Map<number,number>();for(const l of slots){const p=Number(l.payload.position)||Infinity;n.set(p,(n.get(p)||0)+1)}return [...n].sort((a,b)=>b[1]-a[1]||a[0]-b[0])[0]?.[0]??Infinity};
  return [...m].map(([name,cm])=>{const cabs=[...cm].map(([c,slots],i)=>{const p=pos(slots);return {c:{name:c,slots},col:Number.isFinite(p)?Math.floor(p/100):1e6+i,row:Number.isFinite(p)?p%100:0}});
   const cols=new Map<number,typeof cabs>();for(const x of cabs){if(!cols.has(x.col))cols.set(x.col,[]);cols.get(x.col)!.push(x)}
   const columns=[...cols].sort((a,b)=>a[0]-b[0]).map(([,xs])=>xs.sort((a,b)=>a.row-b.row).map(x=>x.c));
   return {name,cabinets:columns.flat(),columns}})},[placed]);
 const inside=(l:ArchiveLocation)=>files.filter(f=>cu(f).locationId===l.id&&cu(f).state==='in');
 const unplaced=files.filter(f=>!cu(f).locationId);
 const term=normalizeSearch(q.trim()),caseCode=(id:string)=>cases.find(c=>c.id===id)?.code||'';
 // Best match first: the exact archive number («6» finds ARC-6) or case code, then numbers and codes that start with it,
 // then anything that contains it.
 const rank=(f:ArchiveFile)=>{const n=normalizeSearch(f.payload.number),bare=n.replace(/^arc-0*/,''),code=normalizeSearch(caseCode(f.caseId)),t=term.replace(/^arc-0*/,'');
  return n===term||bare===t||code===term?0:bare.startsWith(t)||code.startsWith(term)?1:2};
 const hits=term.length<1?[]:files.filter(f=>normalizeSearch([f.payload.number,f.payload.title,caseCode(f.caseId)].join(' ')).includes(term)).map(f=>({f,r:rank(f)})).sort((a,b)=>a.r-b.r).map(x=>x.f).slice(0,8);
 const lit=found&&cu(found).state==='in'?cu(found).locationId:'',awaits=found&&cu(found).state!=='in'?cu(found).locationId:'',slot=locations.find(l=>l.id===picked)||null;
 const show=(f:ArchiveFile)=>{setFound(f);setQ('');const id=cu(f).locationId;if(id){setPicked(id);requestAnimationFrame(()=>document.getElementById('slot-'+id)?.scrollIntoView({block:'center',behavior:'smooth'}))}};
 // Searching by a sitting's date: the shelves that hold that day, and every file with a sitting on it, wherever it is.
 const dayFiles=day?files.flatMap(f=>{const s=sittings.get(f.id)?.find(x=>x.date===day);return s?[{f,s}]:[]}):[],dayShelves=day?locations.filter(l=>!l.archived&&covers(l.payload,day)):[];
 const ended=locations.filter(l=>!l.archived&&shelfEnded(l.payload,today));
 const sheet=(l:ArchiveLocation)=>printHtml(listHtml('كشف جرد '+l.payload.code,locationLabel(l),['✓','رقم الأرشيف','الملف','القضية','النوع','الحالة'],files.filter(f=>cu(f).locationId===l.id).sort((a,b)=>enNumericCompare(a.payload.number,b.payload.number)).map(f=>{const c=cu(f);return ['☐',f.payload.number,f.payload.title,caseRef(f),f.payload.type,c.state==='in'?'في المكان':CUSTODY_STATES[c.state]+': '+c.holder]}),formatDate(todayISO()),''));
 return <section className="panel archive-map"><div className="panel-head"><div><h2 className="books-echo">خريطة الحفظ</h2><p className="panel-note">أين يُحفظ كل ملف: الغرفة ثم الخزانة ثم الدرج أو الرف. ابحث عن ملف ليضيء مكانه، أو اختر درجاً لترى ما فيه وتضع فيه الملفات. خريطة واحدة مشتركة: ما تغيّره هنا يظهر لكل من يعمل على الأرشيف.</p></div>
  <div className="actions archive-head-actions">
   {canEdit&&<button className="btn primary" onClick={()=>setCabinet(true)}><PackagePlus size={17}/> خزانة جديدة بأدراجها</button>}{onAdd&&<button className="btn" onClick={onAdd}><Plus size={17}/> مكان حفظ جديد</button>}</div></div>
  <div className="map-find"><div className="map-find-row"><label className="paper-search"><Search size={16} aria-hidden/><input aria-label="ابحث عن مكان ملف" value={q} onChange={e=>setQ(e.target.value)} placeholder="أين الملف؟ رقم الأرشيف أو كود القضية أو اسم الموكل"/></label>
    <span className="map-day"><small>أو بتاريخ الجلسة</small><CompactDate label="ابحث بتاريخ الجلسة" value={day} onChange={v=>{setDay(v);setQ('');setFound(null)}}/>{day&&<button type="button" className="icon-btn" aria-label="إلغاء البحث بالتاريخ" onClick={()=>setDay('')}><X size={14}/></button>}</span></div>
   {term&&<ul className="map-hits" role="listbox" aria-label="الملفات">{hits.length?hits.map(f=>{const c=cu(f),l=locations.find(x=>x.id===c.locationId);return <li key={f.id}><button type="button" onClick={()=>show(f)}><b dir="ltr">{f.payload.number}</b><span className="map-file-name">{f.payload.title}</span><small>{c.state!=='in'?CUSTODY_STATES[c.state]+(c.holder?': '+c.holder:''):l?locationLabel(l):'بلا مكان محدد'}</small></button></li>}):<li className="muted">لا يوجد ملف بهذا البحث</li>}</ul>}
   {found&&<p className={'map-found'+(cu(found).state!=='in'?' away':'')} role="status"><MapPin size={15} aria-hidden/> <b dir="ltr">{found.payload.number}</b> {(()=>{const c=cu(found),l=locations.find(x=>x.id===c.locationId);return c.state!=='in'?`ليس في ${l?slotName(l):'الأرشيف'} الآن · ${c.state==='staff'?'مع':c.state==='court'?'لدى':'سُلّم إلى'} ${c.holder||CUSTODY_STATES[c.state]}${c.since?' منذ '+formatDate(c.since):''}${l?' · يعود إلى '+[l.payload.name,l.payload.cabinet&&cabinetLabel(l.payload.cabinet),slotName(l)].filter(Boolean).join(' ← '):''}`:l?[l.payload.name,l.payload.cabinet&&cabinetLabel(l.payload.cabinet),slotName(l)].filter(Boolean).join(' ← '):'لم يُحدَّد مكانه بعد'})()}
    <button type="button" className="icon-btn" aria-label="إخفاء" onClick={()=>setFound(null)}><X size={14}/></button></p>}</div>
  {day&&<section className="map-dayfiles" aria-label="ملفات جلسات اليوم المختار"><p><CalendarClock size={15} aria-hidden/> <b>جلسات {formatDate(day)}</b> · {dayFiles.length} ملف · {dayShelves.length?dayShelves.map(l=><button key={l.id} type="button" className="text-link" onClick={()=>setPicked(l.id)}>{l.payload.code} · {shelfPeriod(l.payload)}</button>):'لا رف باسم هذا التاريخ'}</p>
   {dayFiles.length>0&&<ul>{dayFiles.map(({f,s})=>{const c=cu(f),l=locations.find(x=>x.id===c.locationId);return <li key={f.id}><button type="button" onClick={()=>{show(f)}}><b dir="ltr">{f.payload.number}</b><span className="map-file-name">{f.payload.title}<small>{[s.time,s.court].filter(Boolean).join(' · ')}</small></span><small>{c.state!=='in'?CUSTODY_STATES[c.state]+(c.holder?': '+c.holder:''):l?locationLabel(l):'بلا مكان محدد'}</small></button></li>})}</ul>}</section>}
  {canEdit&&ended.length>0&&<div className="notice map-ended" role="status"><span>{ended.length===1?'رف جلسات انتهت فترته':ended.length===2?'رفّا جلسات انتهت فترتهما':ended.length+' من رفوف الجلسات انتهت فترتها'}؛ أخرج ملفاتها وسمِّها للشهر الجديد:</span>{ended.slice(0,6).map(l=><button key={l.id} type="button" className="btn" onClick={()=>setNaming(l)}>{l.payload.code} · {shelfPeriod(l.payload)}</button>)}</div>}
  {unplaced.length>0&&<p className="notice">{unplaced.length} ملف بلا مكان حفظ. {locations.length?'اختر درجاً من الخريطة ثم امسح ملفاته واحداً بعد الآخر.':'أضف خزانة بأدراجها أولاً، ثم وزّع الملفات عليها.'}</p>}
  {!rooms.length?<Empty title="لا توجد أماكن حفظ" text="أضف خزانة بأدراجها؛ يظهر هنا رسم الغرفة وما في كل درج."/>
  :<div className="map-body"><div className="map-rooms">{rooms.map(r=><section key={r.name} className={'map-room'+(cab&&cab.into===r.name&&cab.col===null?' cab-into':'')} aria-label={r.name} data-room={r.name}><h3><MapPin size={15} aria-hidden/> {r.name}</h3><div className="map-cabinets">
    {r.columns.map((col,ci)=><div key={ci} className={'map-column'+(cab&&cab.into===r.name&&cab.col===ci&&cab.at===null?' cab-end':'')} data-room={r.name} data-col={ci}>{col.map(c=><div key={c.name} className={'map-cabinet'+(cab&&cab.phase!=='back'&&cab.room===r.name&&cab.cab===c.name?' lifted':'')+(cab&&cab.into===r.name&&cab.at!==null&&cab.at===c.name?' cab-'+cab.side:'')} data-room={r.name} data-cabinet={c.name}>
     <b className={'map-cabinet-name'+(canEdit?' grabbable':'')} onPointerDown={canEdit?e=>grabCabinet(r.name,c,e):undefined} title={canEdit?'اسحب الخزانة لترتيبها أو نقلها إلى غرفة أخرى':undefined}>{canEdit&&<GripVertical size={13} className="map-grip" aria-hidden/>}{renaming&&renaming.room===r.name&&renaming.cab===c.name?<input className="cabinet-rename" autoFocus aria-label="اسم الخزانة" value={renaming.value} onPointerDown={e=>e.stopPropagation()} onChange={e=>setRenaming({...renaming,value:e.target.value})} onBlur={rename} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();rename()}else if(e.key==='Escape'){e.stopPropagation();setRenaming(null)}}}/>:<span>{c.name?cabinetLabel(c.name):'بلا خزانة'}</span>}{canEdit&&!renaming&&!saving&&<button type="button" className="icon-btn cabinet-rename-btn" aria-label={'تسمية '+(c.name?cabinetLabel(c.name):'الأدراج بلا خزانة')} title="تغيير اسم الخزانة" onClick={()=>setRenaming({room:r.name,cab:c.name,value:c.name})}><Pencil size={12}/></button>}{canEdit&&!renaming&&c.slots.some(l=>!l.archived)&&<button type="button" className="icon-btn cabinet-remove" aria-label={'إزالة '+(c.name?cabinetLabel(c.name):'الأدراج بلا خزانة')} title="إزالة الخزانة (عند استبدالها)" onClick={()=>setRemoving({room:r.name,cabinet:c})}><Trash2 size={13}/></button>}</b><div className="map-slots">{c.slots.map(l=>{const n=inside(l).length,cap=Number(l.payload.capacity)||0,pct=cap?Math.min(100,Math.round(n/cap*100)):0;
     return <button type="button" key={l.id} id={'slot-'+l.id} className={'map-slot'+(picked===l.id?' on':'')+(lit===l.id?' lit':'')+(awaits===l.id?' awaits':'')+(over===l.id?' over':'')+(landed===l.id?' landed':'')+(cap&&n>=cap?' full':pct>=75?' busy':'')+(l.archived?' closed':'')+(isSittingShelf(l.payload)?' dated':'')+(day&&covers(l.payload,day)?' day':'')+(shelfEnded(l.payload,today)?' ended':'')} aria-pressed={picked===l.id} aria-label={`${l.payload.code} · ${slotName(l)}${isSittingShelf(l.payload)?' · '+shelfPeriod(l.payload):''}: ${n} ملف`} onClick={()=>setPicked(p=>p===l.id?'':l.id)}
      data-slot={l.id}>
      <span className="map-slot-name">{slotName(l)}</span><span className="map-slot-count">{n}{cap?<small>/{cap}</small>:null}</span>{cap>0&&<i style={{width:pct+'%'}} aria-hidden/>}{isSittingShelf(l.payload)&&<em className="map-slot-period">{shelfPeriod(l.payload)}</em>}<small className="map-slot-code" dir="ltr">{l.payload.code}</small></button>})}</div></div>)}</div>)}</div></section>)}</div>
   {slot&&<SlotPanel key={slot.id} sittings={sittings} onName={()=>setNaming(slot)} slot={slot} slots={locations.filter(l=>!l.archived)} onMove={moveTo} onUnplace={unplace} dragging={dragging} onGrab={grab} files={files} custody={custody} cases={cases} canEdit={canEdit} canPrint={canPrint} caseRef={caseRef} onClose={()=>setPicked('')} onEdit={()=>onEdit(slot)} onStocktake={()=>onStocktake(slot)} onPrint={()=>sheet(slot)} onChanged={onChanged}/>}</div>}
  {naming&&<ShelfPeriod key={naming.id} shelf={locations.find(l=>l.id===naming.id)||naming} shelves={locations} files={files} custody={custody} sittings={sittings} onClose={()=>setNaming(null)} onDone={()=>{setNaming(null);onChanged()}}/>}
  {removing&&<RemoveCabinet room={removing.room} cabinet={removing.cabinet} rooms={rooms} files={files} custody={custody} onClose={()=>setRemoving(null)} onDone={()=>{setRemoving(null);setPicked('');onChanged()}}/>}
  {cab&&createPortal(<div className={'drag-card cab-card '+cab.phase+(cab.into?' aimed':'')} aria-hidden style={{width:cab.w,transform:cab.phase==='back'?`translate(${cab.tx-cab.dx}px,${cab.ty-cab.dy}px)`:`translate(${cab.x-cab.dx}px,${cab.y-cab.dy}px) rotate(${cab.into?0:-3}deg) scale(1.03)`}}>
   <span className="drag-card-tab"/><b>{cab.label}</b><small>{cab.into?(cab.at!==null?`${cab.side==='under'?'تحت':'فوق'} ${cab.at?cabinetLabel(cab.at):'الأدراج بلا خزانة'} · ${cab.into}`:cab.col!==null?`أسفل العمود · ${cab.into}`:`عمود جديد في ${cab.into}`):'اسحبها إلى مكانها في الغرفة'}</small></div>,document.body)}
  {drag&&createPortal(<div className={'drag-card '+drag.phase+(drag.to?' aimed':'')} aria-hidden style={{width:drag.w,transform:drag.phase==='drag'?`translate(${drag.x-drag.dx}px,${drag.y-drag.dy}px) rotate(${drag.to?0:-4}deg) scale(1.04)`:drag.phase==='drop'?`translate(${drag.tx-drag.w/2}px,${drag.ty-22}px) rotate(0deg) scale(.25)`:`translate(${drag.tx-drag.dx}px,${drag.ty-drag.dy}px) rotate(0deg) scale(1)`}}>
   <span className="drag-card-tab"/><b dir="ltr">{drag.f.payload.number}</b><span>{drag.f.payload.title}</span>
   <small>{drag.to?(()=>{const l=locations.find(x=>x.id===drag.to);return l?'إلى '+[l.payload.cabinet&&cabinetLabel(l.payload.cabinet),slotName(l)].filter(Boolean).join(' · '):''})():'اسحبه إلى درج على الخريطة'}</small></div>,document.body)}
  {cabinet&&<CabinetMaker rooms={[...new Set(locations.map(l=>l.payload.name).filter(Boolean))]} taken={new Set(locations.map(l=>l.payload.code.toUpperCase()))} onClose={()=>setCabinet(false)} onDone={()=>{setCabinet(false);onChanged()}}/>}
 </section>;
}

/** One drawer: its files, and placing files in it by scanning or typing their number or case code. */
function SlotPanel({sittings,onName,slot,slots,onMove,onUnplace,dragging,onGrab,files,custody,cases,canEdit,canPrint,caseRef,onClose,onEdit,onStocktake,onPrint,onChanged}:{sittings:Map<string,Sitting[]>;onName:()=>void;slots:ArchiveLocation[];onMove:(f:ArchiveFile,l:ArchiveLocation)=>Promise<void>;onUnplace:(f:ArchiveFile)=>Promise<void>;dragging:string;onGrab:(f:ArchiveFile,e:React.PointerEvent<HTMLElement>)=>void;slot:ArchiveLocation;files:ArchiveFile[];custody:Map<string,Custody>;cases:CaseSummary[];canEdit:boolean;canPrint:boolean;caseRef:(f:ArchiveFile)=>string;onClose:()=>void;onEdit:()=>void;onStocktake:()=>void;onPrint:()=>void;onChanged:()=>void}){
 const [scan,setScan]=useState(''),[busy,setBusy]=useState(false),[placed,setPlaced]=useState<string[]>([]),[moving,setMoving]=useState('');
 const cu=(f:ArchiveFile)=>custody.get(f.id)!;
 const here=files.filter(f=>cu(f).locationId===slot.id||(placed.includes(f.id)&&!cu(f).locationId)).sort((a,b)=>enNumericCompare(a.payload.number,b.payload.number));
 // A sittings shelf: the files with a sitting in its days that are kept elsewhere, put here one by one or together.
 const p=slot.payload,due=isSittingShelf(p)?files.flatMap(f=>{const s=sittings.get(f.id)?.find(x=>x.date>=p.dateFrom!&&x.date<=p.dateTo!);return s&&cu(f).state==='in'&&cu(f).locationId!==slot.id&&!placed.includes(f.id)?[{f,s}]:[]}).sort((a,b)=>a.s.date.localeCompare(b.s.date)):[];
 async function bring(list:ArchiveFile[]){setBusy(true);let n=0;
  try{for(const f of list){await save<ArchiveMovement['payload']>({...newDepartmentRecord('archive','movement',{type:'move',date:todayISO(),holder:'',holderId:'',purpose:'',dueDate:'',locationId:slot.id,notes:'وُضع في '+slot.payload.code+' · '+shelfPeriod(p)}),caseId:f.caseId,subjectId:f.id} as unknown as DepartmentRecord<ArchiveMovement['payload']>);setPlaced(x=>[...x,f.id]);n++}}
  catch(e){toast.error((e as Error).message)}finally{setBusy(false);if(n){toast.success(`وُضع ${n===1?list[0].payload.number:n+' ملف'} في ${slot.payload.code}`);onChanged()}}}
 async function place(){const v=scan.trim().toUpperCase();if(!v)return;
  let list=files.filter(f=>f.payload.number.toUpperCase()===v||f.payload.number.toUpperCase()==='ARC-'+v);
  if(!list.length){const ids=new Set(cases.filter(c=>c.code&&c.code.toUpperCase()===v).map(c=>c.id));list=files.filter(f=>ids.has(f.caseId))}
  if(!list.length){toast.error('لا يوجد ملف بهذا الرقم أو الكود: '+scan.trim());return}
  setBusy(true);let n=0;
  for(const f of list){const c=cu(f);
   if(c.locationId===slot.id||placed.includes(f.id)){toast.message(f.payload.number+' في هذا المكان بالفعل');continue}
   if(c.state!=='in'){toast.error(`${f.payload.number} خارج الأرشيف الآن (${CUSTODY_STATES[c.state]}${c.holder?': '+c.holder:''})؛ يوضع في مكانه عند عودته.`);continue}
   try{await save<ArchiveMovement['payload']>({...newDepartmentRecord('archive','movement',{type:'move',date:todayISO(),holder:'',holderId:'',purpose:'',dueDate:'',locationId:slot.id,notes:'وُضع في '+slot.payload.code}),caseId:f.caseId,subjectId:f.id} as unknown as DepartmentRecord<ArchiveMovement['payload']>);setPlaced(p=>[...p,f.id]);n++}
   catch(e){toast.error(f.payload.number+': '+(e as Error).message)}}
  setBusy(false);if(n){toast.success(n===1?`وُضع ${list[0].payload.number} في ${slot.payload.code}`:`وُضع ${n} ملف في ${slot.payload.code}`);setScan('');onChanged()}}
 return <aside className="map-panel" aria-label={'محتوى '+slot.payload.code}><div className="map-panel-head"><div><b>{slotName(slot)}</b><small>{locationLabel(slot)}</small></div><button type="button" className="icon-btn" aria-label="إغلاق" onClick={onClose}><X size={16}/></button></div>
  {canEdit&&!slot.archived&&<div className="archive-scan compact"><ScanLine size={18} aria-hidden/><label className="field"><span>ضع ملفاً في هذا المكان</span><input dir="ltr" value={scan} disabled={busy} onChange={e=>setScan(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void place()}}} placeholder="ARC-00001"/></label><button type="button" className="btn" disabled={busy} onClick={()=>void place()}>وضع</button></div>}
  <div className="map-panel-actions">{canEdit&&!slot.archived&&<button type="button" className="btn" onClick={onStocktake}><ClipboardCheck size={15}/> جرد</button>}{canPrint&&<button type="button" className="btn" onClick={onPrint}><Printer size={15}/> كشف الجرد</button>}{canEdit&&<button type="button" className="btn" onClick={onEdit}><Pencil size={15}/> تعديل</button>}{canEdit&&!slot.archived&&<button type="button" className="btn" onClick={onName}><CalendarClock size={15}/> {isSittingShelf(p)?'تغيير الشهر':'تسمية بالتاريخ'}</button>}</div>
  <h4>{here.length} ملف</h4>
  {here.length?<ul className="map-files">{here.map(f=>{const c=cu(f),away=c.state!=='in';return <li key={f.id} className={(dragging===f.id?'dragging':'')+(away?' away':'')+(canEdit&&!away?' grabbable':'')}
    onPointerDown={canEdit&&!away?e=>onGrab(f,e):undefined}>
   {canEdit&&!away&&<GripVertical size={14} className="map-grip" aria-hidden/>}<b dir="ltr">{f.payload.number}</b><span className="map-file-name">{f.payload.title}<small>{caseRef(f)}</small>{away&&<small className="map-away">ليس في الدرج الآن · {c.state==='staff'?'مع':c.state==='court'?'لدى':'سُلّم إلى'} {c.holder||CUSTODY_STATES[c.state]}{c.since?' منذ '+formatDate(c.since):''}</small>}</span>
   {placed.includes(f.id)&&<span className="tag green">وُضع الآن</span>}
   {canEdit&&!away&&(moving===f.id?<span className="map-move"><select aria-label={'نقل '+f.payload.number+' إلى'} defaultValue="" onChange={e=>{const l=slots.find(x=>x.id===e.target.value);setMoving('');if(l)void onMove(f,l)}}><option value="" disabled>انقل إلى…</option>{slots.filter(l=>l.id!==slot.id).map(l=><option key={l.id} value={l.id}>{[l.payload.name,l.payload.cabinet&&cabinetLabel(l.payload.cabinet),slotName(l)].filter(Boolean).join(' · ')}</option>)}</select><button type="button" className="icon-btn" aria-label="إلغاء النقل" onClick={()=>setMoving('')}><X size={13}/></button></span>
    :<span className="map-row-actions"><button type="button" className="icon-btn" title="نقل إلى مكان آخر" aria-label={'نقل '+f.payload.number} onClick={()=>setMoving(f.id)}><MoveRight size={14}/></button><button type="button" className="icon-btn" title="إزالة من هذا الدرج" aria-label={'إزالة '+f.payload.number+' من الدرج'} onClick={()=>void onUnplace(f)}><Trash2 size={14}/></button></span>)}</li>})}</ul>
  :<p className="muted">لا توجد ملفات في هذا المكان بعد.</p>}
  {canEdit&&due.length>0&&<section className="map-due" aria-label="ملفات لها جلسة في هذه الفترة"><div><h4>{due.length} ملف جلسته في هذه الفترة وليس هنا</h4><button type="button" className="btn" disabled={busy} onClick={()=>void bring(due.map(x=>x.f))}>وضعها كلها</button></div>
   <ul className="map-files">{due.slice(0,100).map(({f,s})=><li key={f.id}><b dir="ltr">{f.payload.number}</b><span className="map-file-name">{f.payload.title}<small>جلسة {formatDate(s.date)}</small></span><button type="button" className="btn" disabled={busy} aria-label={'وضع '+f.payload.number+' هنا'} onClick={()=>void bring([f])}>وضع</button></li>)}</ul></section>}
 </aside>;
}

/** A whole cabinet in one step: its room, its name and how many drawers or shelves, each becoming a place with its own code. */
function CabinetMaker({rooms,taken,onClose,onDone}:{rooms:string[];taken:Set<string>;onClose:()=>void;onDone:()=>void}){
 const [room,setRoom]=useState(rooms[0]||'غرفة الأرشيف'),[name,setName]=useState(''),[prefix,setPrefix]=useState(''),[count,setCount]=useState('4'),[kind,setKind]=useState('درج'),[capacity,setCapacity]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [months,setMonths]=useState(false),[first,setFirst]=useState(todayISO().slice(0,7));
 const n=Math.min(40,Math.max(0,Number(count)||0)),code=(prefix||name).trim().toUpperCase().replace(/\s+/g,'-');
 const codes=Array.from({length:n},(_,i)=>`${code}-${i+1}`),clash=codes.filter(c=>taken.has(c));
 async function make(){setBusy(true);setError('');let made=0;
  try{for(let i=0;i<n;i++){const payload:LocationData={code:codes[i],name:room.trim(),cabinet:name.trim(),shelf:`${kind} ${i+1}`,box:'',capacity,notes:'',...(months?(([dateFrom,dateTo])=>({shelfKind:'sittings' as const,dateFrom,dateTo}))(monthRange(shiftMonth(first,i))):{})};
    await save(newDepartmentRecord('archive','location',payload));made++}
   toast.success(`أُضيفت الخزانة ${name} بـ ${n} ${kind==='درج'?'أدراج':'رفوف'}`);onDone()}
  catch(e){setError(`أُضيف ${made} ثم توقف: ${(e as Error).message}`)}finally{setBusy(false)}}
 const ready=!!room.trim()&&!!name.trim()&&!!code&&n>0&&!clash.length&&/^[A-Za-z0-9.\-]+$/.test(code);
 return <EditorDialog title="خزانة جديدة بأدراجها" description="كل درج أو رف يصبح مكان حفظ برمز يُكتب عليه ويظهر على ملصقات ملفاته." busy={busy} onClose={onClose}>
  <fieldset disabled={busy}><div className="form-grid"><Field label="الغرفة" value={room} onChange={setRoom} suggestions={[...new Set([...rooms,'غرفة الأرشيف','المخزن','مكتب المحامي','الخزنة'])]}/><Field label="اسم الخزانة أو رقمها" value={name} onChange={setName} placeholder="مثل: 1 أو A"/>
   <Field label="بادئة الرموز" value={prefix} onChange={v=>setPrefix(v.toUpperCase())} placeholder={code||'A'}/><Field label="عدد الأدراج أو الرفوف" value={count} onChange={v=>setCount(v.replace(/\D/g,''))}/>
   <OfficeSelect label="النوع" value={kind} onChange={setKind} options={[['درج','أدراج'],['رف','رفوف'],['صندوق','صناديق']]}/><Field label="سعة كل واحد (عدد الملفات)" value={capacity} onChange={v=>setCapacity(v.replace(/\D/g,''))}/></div></fieldset>
  <div className="shelf-dates"><label className="checkbox-line"><input type="checkbox" checked={months} onChange={e=>setMonths(e.target.checked)}/> رفوف جلسات: شهر لكل واحد</label>
   {months&&<OfficeSelect label="أول شهر" value={first} onChange={setFirst} options={Array.from({length:15},(_,i)=>shiftMonth(todayISO().slice(0,7),i-2)).map(m=>[m,monthName(m)])}/>}{months&&n>0&&<small className="muted">من {monthName(first)} إلى {monthName(shiftMonth(first,n-1))}</small>}</div>
  {n>0&&code&&<p className="subtitle">ستُضاف الرموز: <span dir="ltr">{codes.slice(0,6).join('، ')}{n>6?'…':''}</span></p>}
  {error&&<p className="notice" role="alert">{error}</p>}
  <Needs items={[!room.trim()&&'أدخل «الغرفة»',!name.trim()&&'أدخل «اسم الخزانة أو رقمها»',n<1&&'أدخل «عدد الأدراج أو الرفوف»',!!code&&!/^[A-Za-z0-9.\-]+$/.test(code)&&'«بادئة الرموز» أحرف لاتينية وأرقام فقط',clash.length>0&&`الرمز ${clash[0]} مستخدم؛ غيّر «بادئة الرموز»`]}/>
  <div className="actions"><button className="btn primary" disabled={busy||!ready} onClick={()=>void make()}>إضافة الخزانة ({n})</button><button className="btn" disabled={busy} onClick={onClose}>إلغاء</button></div>
 </EditorDialog>;
}
