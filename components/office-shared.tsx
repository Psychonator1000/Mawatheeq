'use client';
import FilterSelect from './filter-select';
import {useMemo,useState} from 'react';
import {officeRequest} from '@/lib/local-auth';
import {changeRows} from '@/lib/change-log';
import {REVIEW_LABELS,type ReviewStatus,type Change} from '@/lib/office';
export function OfficeSelect({label,value,onChange,options,empty}:{label:string;value:string;onChange:(value:string)=>void;options:[string,string][];empty?:string}) {
 return <FilterSelect label={label} value={value} onChange={onChange} empty={empty} options={options.map(([v,t])=>({value:v,label:t}))}/>;
}
/** Compact review state for dense lists: a dot (or check when approved) with the full label for screen readers and on hover. */
export function ReviewDot({status}:{status:ReviewStatus}) {return <span className={'review-dot '+status} title={REVIEW_LABELS[status]} role="img" aria-label={REVIEW_LABELS[status]}/>}
export function ReviewBadge({status}:{status:ReviewStatus}) {return <span className={'tag '+(status==='verified'?'green':status==='unreviewed'?'':'amber')}>{REVIEW_LABELS[status]}</span>}
export function officeTime(value:string) {return new Date(value).toLocaleString('ar-KW',{timeZone:'Asia/Kuwait',dateStyle:'medium',timeStyle:'short'})}
export {fieldLabels} from '@/lib/change-log';
/** One save: what it changed is in its first line, and each change on a line of its own inside. */
function HistoryRow({row,people}:{row:Change;people?:Record<string,string>}) {
 const told=(v:string)=>people?.[v]||v;
 const rows=useMemo(()=>changeRows(row.before,row.after),[row]),head=<>نسخة {row.revision} · {row.actor||'تحديث بيانات'} · {officeTime(row.createdAt)}<small className="history-fields"> · {!row.before?'أنشأ القضية':rows.length?rows.slice(0,4).map(r=>r.label).join('، ')+(rows.length>4?` و${rows.length-4} غيرها`:''):'حفظ دون تغيير'}</small></>;
 if(!rows.length)return <p className="history-same">{head}</p>;
 return <details><summary>{head}</summary><div className="table-wrap"><table className="office-diff"><thead><tr><th>الحقل</th><th>قبل</th><th>بعد</th></tr></thead><tbody>{rows.map(r=><tr key={r.key}><th>{r.label}</th><td>{told(r.before)}</td><td>{told(r.after)}</td></tr>)}</tbody></table></div></details>;
}
export function RecordHistory({initial,action,data,people,request=officeRequest}:{/** Names by account id, for a change that keeps the id. */people?:Record<string,string>;initial:Change[];action:string;data:Record<string,unknown>;request?:typeof officeRequest}) {
 const [rows,setRows]=useState(initial),[more,setMore]=useState(initial.length===50),[busy,setBusy]=useState(false),[error,setError]=useState('');
 // One employee's changes only (owner, 7 December 2026: «filter per employee changelog»), among those loaded.
 const [who,setWho]=useState(''),actors=[...new Set(rows.map(r=>r.actor||'تحديث بيانات'))],shown=who?rows.filter(r=>(r.actor||'تحديث بيانات')===who):rows;
 return <section className="office-history"><h3>سجل التغييرات</h3><p className="subtitle">يسجل اسم المستخدم ووقت الحفظ والقيم قبل التعديل وبعده، منذ تفعيل هذه الميزة. الأوقات بتوقيت المكتب.</p>{actors.length>1&&<div className="history-who"><OfficeSelect label="الموظف" value={who} onChange={setWho} empty="كل الموظفين" options={actors.map(a=>[a,`${a} (${rows.filter(r=>(r.actor||'تحديث بيانات')===a).length})`])}/></div>}{!rows.length&&<p className="muted">لا توجد تغييرات مسجلة بعد تفعيل السجل.</p>}{shown.map(row=><HistoryRow key={row.id} row={row} people={people}/>)}{error&&<p role="alert" className="notice">{error}</p>}{more&&<button className="btn" disabled={busy} onClick={async()=>{setBusy(true);setError('');try{const next=await request<Change[]>(action,{...data,offset:rows.length});setRows([...rows,...next]);setMore(next.length===50)}catch(e){setError((e as Error).message)}finally{setBusy(false)}}}>عرض تغييرات أقدم</button>}</section>;
}
