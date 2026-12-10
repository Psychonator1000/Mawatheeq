import {useEffect,useState} from 'react';
import {MonitorSmartphone} from 'lucide-react';
import {toast} from 'sonner';
import {deviceEvent,deviceStatus,isSwitchedSession,requestMainDevice,type DeviceStatus} from '@/lib/local-auth';

/**
 * Said once the limit is on and this session is limited (owner, 10 December 2026): away from the office, or on a device
 * that is not the employee's main one. A device that is not his main one may be asked for; only an admin approves it.
 */
export default function DeviceBanner(){
 const [s,setS]=useState<DeviceStatus|null>(deviceStatus),[busy,setBusy]=useState(false),[hidden,setHidden]=useState(false);
 useEffect(()=>{const on=()=>setS(deviceStatus());addEventListener(deviceEvent,on);return()=>removeEventListener(deviceEvent,on)},[]);
 if(!s||!s.enforced||!s.away||s.full||hidden||isSwitchedSession())return null;
 const other=s.status!=='main';
 async function ask(){setBusy(true);try{await requestMainDevice();toast.success('أُرسل الطلب للمسؤول. تكتمل صلاحياتك هنا حين يعتمده.')}catch(e){toast.error((e as Error).message)}finally{setBusy(false)}}
 return <div className="device-banner" role="status"><MonitorSmartphone size={16} aria-hidden/>
  <span>{other?'هذا الجهاز ليس جهازك الرئيسي في المكتب':'أنت خارج المكتب'}: تظهر لك صلاحيات العمل خارج المكتب فقط.</span>
  {other&&!s.mobile&&(s.requested?<small>طُلب اعتماده جهازك الرئيسي؛ بانتظار المسؤول.</small>:<button className="btn" disabled={busy} onClick={()=>void ask()}>اعتماده جهازي الرئيسي</button>)}
  <button className="btn ghost" onClick={()=>setHidden(true)}>إخفاء</button></div>;
}
