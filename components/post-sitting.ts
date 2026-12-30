import {EXPERTS,hearingCourt,hearingVenue,lastSitting,sittingBefore,sittingVenue} from '@/lib/case-desk';
import {type ClientEntity,enrichCase} from '@/lib/clients';
import type {CaseRecord} from '@/lib/domain';
import type {WorkItem} from '@/lib/office';
import type {HeldSitting} from '@/lib/report-waiting';
import {sessionProcedure,type Venue} from '@/lib/sessions';
import {api} from './shared';

/** Where a sitting of the day's list is held; `booked`: it stands in the office calendar alone, and its place comes from there. */
export const venueOfSitting=(c:CaseRecord,booked?:WorkItem)=>(booked?hearingVenue(booked):sittingVenue(lastSitting(c))) as Venue;

/**
 * What was decided at a sitting, written into its case: from «ترحيل» on the day's list and from the phone's page
 * (components/court-day.tsx). `held`: it waits for whoever confirms this person's reports, and is in no case yet.
 */
export async function postSitting(s:{c:CaseRecord;date:string;booked?:WorkItem;decision:string;details:string;next:string;time:string;by:string},clients:ClientEntity[]):Promise<{saved:CaseRecord;held?:HeldSitting}>{
 const {c,booked}=s,venue=venueOfSitting(c,booked),last=booked?sittingBefore(c,s.date):lastSitting(c);
 // The same expert goes on with the case: the name, the floor and the office stay with it.
 const expert=venue===EXPERTS&&last?.kind==='جلسة خبراء'?{expert:last.expert,expertFloor:last.expertFloor,expertOffice:last.expertOffice,committee:!!last.committee,expert2:last.expert2,expert3:last.expert3}:{};
 const proc=sessionProcedure({date:s.date,venue,court:booked&&hearingCourt(booked)||String(last?.court||c.court||''),decision:s.decision,details:s.details,nextDate:s.next,nextTime:s.next?s.time:'',recordedBy:s.by,...expert});
 const d=await api('/api/cases',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({case:{...c,procedures:[...(c.procedures||[]),proc]}})});
 return {saved:enrichCase(d.case,clients),held:d.held?.[0]};
}
