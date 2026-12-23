import {useState} from 'react';
import {CalendarClock,ChevronLeft,ChevronRight} from 'lucide-react';
import {toast} from 'sonner';
import {departmentRequest} from '@/lib/local-auth';
import {newDepartmentRecord,type DepartmentRecord} from '@/lib/departments';
import {locationLabel,type ArchiveFile,type ArchiveLocation,type ArchiveMovement,type Custody,type LocationData} from '@/lib/archive';
import {isSittingShelf,monthName,monthRange,shelfPeriod,shiftMonth,wholeMonth,type Sitting} from '@/lib/archive-shelves';
import {formatDate,todayISO} from '@/lib/domain';
import {DateField} from '../shared';
import {OfficeSelect} from '../office-shared';
import {EditorDialog} from './shared';
import Needs from '../needs';

type Dates=Pick<LocationData,'shelfKind'|'dateFrom'|'dateTo'>;
export const shelfDatesReady=(v:Dates)=>v.shelfKind!=='sittings'||(!!v.dateFrom&&!!v.dateTo&&v.dateFrom<=v.dateTo);

/** An ordinary cases shelf, or one for the sittings of a month (stepped through) or of any days chosen. */
export function ShelfDates({value,onChange}:{value:Dates;onChange:(v:Dates)=>void}){
 const now=todayISO().slice(0,7),on=value.shelfKind==='sittings',month=on?wholeMonth(value.dateFrom||'',value.dateTo||''):'';
 const [custom,setCustom]=useState(on&&!month);
 const setMonth=(ym:string)=>{const [dateFrom,dateTo]=monthRange(ym);onChange({shelfKind:'sittings',dateFrom,dateTo})};
 return <div className="shelf-dates"><span className="work-chips" role="group" aria-label="نوع الرف">
   <button type="button" className={'work-chip'+(on?'':' on')} aria-pressed={!on} onClick={()=>onChange({shelfKind:'',dateFrom:'',dateTo:''})}>قضايا عادية</button>
   <button type="button" className={'work-chip'+(on?' on':'')} aria-pressed={on} onClick={()=>{if(!on){setCustom(false);setMonth(now)}}}>جلسات بتاريخها</button></span>
  {on&&<><span className="work-chips" role="group" aria-label="فترة الرف"><button type="button" className={'work-chip'+(custom?'':' on')} aria-pressed={!custom} onClick={()=>{setCustom(false);if(!month)setMonth((value.dateFrom||now).slice(0,7))}}>شهر كامل</button><button type="button" className={'work-chip'+(custom?' on':'')} aria-pressed={custom} onClick={()=>setCustom(true)}>أيام محددة</button></span>
   {!custom&&month?<span className="month-step"><button type="button" className="icon-btn" aria-label="الشهر السابق" onClick={()=>setMonth(shiftMonth(month,-1))}><ChevronRight size={16}/></button><b>{monthName(month)}</b><button type="button" className="icon-btn" aria-label="الشهر التالي" onClick={()=>setMonth(shiftMonth(month,1))}><ChevronLeft size={16}/></button></span>
    :<div className="form-grid"><DateField label="من جلسات يوم" value={value.dateFrom||''} onChange={v=>onChange({...value,dateFrom:v})}/><DateField label="إلى جلسات يوم" value={value.dateTo||''} onChange={v=>onChange({...value,dateTo:v})}/></div>}</>}
 </div>;
}

/**
 * Naming a shelf by its dates, and changing it when its month is over: the files whose sitting is not in the new
 * period leave it, to another shelf or to no place until they are put somewhere, and then the shelf takes its new dates.
 */
export default function ShelfPeriod({shelf,shelves,files,custody,sittings,onClose,onDone}:{shelf:ArchiveLocation;shelves:ArchiveLocation[];files:ArchiveFile[];custody:Map<string,Custody>;sittings:Map<string,Sitting[]>;onClose:()=>void;onDone:()=>void}){
 const p=shelf.payload,today=todayISO();
 // A shelf whose month is over opens on the month after the last one any shelf holds.
 const [draft,setDraft]=useState<Dates>(()=>{if(!isSittingShelf(p)||p.dateTo!>=today)return isSittingShelf(p)?{shelfKind:p.shelfKind,dateFrom:p.dateFrom,dateTo:p.dateTo}:{shelfKind:'',dateFrom:'',dateTo:''};
  const last=shelves.filter(l=>isSittingShelf(l.payload)).map(l=>l.payload.dateTo!.slice(0,7)).sort().at(-1)!,next=shiftMonth(last,1),[dateFrom,dateTo]=monthRange(next<today.slice(0,7)?today.slice(0,7):next);return {shelfKind:'sittings',dateFrom,dateTo}});
 const [to,setTo]=useState('lift'),[busy,setBusy]=useState(false),[done,setDone]=useState(0),[error,setError]=useState('');
 const changed=(draft.shelfKind||'')!==(p.shelfKind||'')||(draft.dateFrom||'')!==(p.dateFrom||'')||(draft.dateTo||'')!==(p.dateTo||''),ready=shelfDatesReady(draft);
 const here=files.filter(f=>custody.get(f.id)?.locationId===shelf.id),stays=(f:ArchiveFile)=>draft.shelfKind==='sittings'&&!!sittings.get(f.id)?.some(s=>s.date>=draft.dateFrom!&&s.date<=draft.dateTo!);
 const leaving=changed&&ready?here.filter(f=>!stays(f)):[],movable=leaving.filter(f=>custody.get(f.id)?.state==='in'),away=leaving.length-movable.length;
 const name=ready?shelfPeriod(draft)||'رف قضايا عادية':'';
 async function run(){setBusy(true);setError('');
  try{if(to!=='stay')for(const f of movable){
    if(to==='lift')await departmentRequest('unplace_file',{workspace:'archive',fileId:f.id,note:`أُخرج من ${shelfPeriod(p)||p.code} عند تغيير الرف إلى ${name}`});
    else await departmentRequest('save_record',{workspace:'archive',record:{...newDepartmentRecord('archive','movement',{type:'move',date:today,holder:'',holderId:'',purpose:'',dueDate:'',locationId:to,notes:`نُقل من ${shelfPeriod(p)||p.code} عند تغيير الرف إلى ${name}`}),caseId:f.caseId,subjectId:f.id} as unknown as DepartmentRecord<ArchiveMovement['payload']>});
    setDone(n=>n+1)}
   await departmentRequest('save_record',{workspace:'archive',record:{...shelf,payload:{...p,...draft}}});
   toast.success(`${p.code}: ${name}${movable.length&&to!=='stay'?` · خرج منه ${movable.length} ملف`:''}`);onDone()}
  catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 return <EditorDialog title={'تسمية الرف بالتاريخ · '+p.code} description={locationLabel(shelf)} busy={busy} onClose={onClose}>
  <fieldset disabled={busy}><ShelfDates value={draft} onChange={setDraft}/></fieldset>
  {name&&<p className="shelf-name"><CalendarClock size={15} aria-hidden/> اسم الرف: <b>{name}</b></p>}
  {movable.length>0&&<><OfficeSelect label={`ماذا يحدث لـ ${movable.length} ملف ليست له جلسة في هذه الفترة؟`} value={to} onChange={setTo} options={[['lift','تخرج من الرف، وأضعها في مكانها لاحقاً'],['stay','تبقى فيه'],...shelves.filter(l=>l.id!==shelf.id&&!l.archived).map(l=>['' + l.id,'تُنقل إلى '+locationLabel(l)] as [string,string])]}/>
   <ul className="shelf-leaving">{movable.slice(0,60).map(f=>{const s=sittings.get(f.id)?.find(x=>x.date>=today);return <li key={f.id}><b dir="ltr">{f.payload.number}</b><span>{f.payload.title}</span><small>{s?'جلسته القادمة '+formatDate(s.date):'لا جلسة قادمة مسجلة'}</small></li>})}{movable.length>60&&<li><small>و{movable.length-60} ملف آخر</small></li>}</ul></>}
  {away>0&&<p className="subtitle">{away} من ملفاته خارج الأرشيف الآن؛ يبقى مكانها هذا الرف حتى تعود فتنقلها.</p>}
  {busy&&movable.length>0&&<p className="subtitle">{done} من {movable.length}…</p>}
  {error&&<p className="notice" role="alert">{error}</p>}
  <Needs items={[!ready&&(draft.dateFrom&&draft.dateTo?'نهاية الفترة تسبق بدايتها':'اختر بداية الفترة ونهايتها')]}/>
  <div className="actions"><button type="button" className="btn primary" disabled={busy||!changed||!ready} onClick={()=>void run()}>حفظ اسم الرف</button><button type="button" className="btn" disabled={busy} onClick={onClose}>إلغاء</button></div>
 </EditorDialog>;
}
