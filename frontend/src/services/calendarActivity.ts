import { acceptClock, apiClient, combineCalendarReads, watchCalendar } from './api';
import { obsolete, readQueue } from './readQueue';
import type { UserResponse } from '../types/auth';
import type { Hint } from './live';

interface WindowState {
  id: string;
  demand: boolean;
  start: string | null;
  end: string | null;
  eligible: boolean;
  outOfStock: boolean;
}
interface Snapshot {day:string; warningThrough:string; owned: WindowState[]; matches:string[]}
interface Notice {key:string; text:string; href:string; ids:string[]}
const listeners = new Set<()=>void>();
let notices: Notice[] = [];
function publish(next:Notice[]) {
  if (JSON.stringify(notices) === JSON.stringify(next)) return;
  notices = next;
  listeners.forEach(fn=>fn());
}
export const activityStore = {
  subscribe(fn:()=>void) { listeners.add(fn); return ()=>{listeners.delete(fn);}; },
  get:()=>notices,
  dismiss:()=>publish([]),
};

export const calendarEnabled = import.meta.env.DEV && import.meta.env.VITE_CALENDAR_EVALUATION === 'true'
  && import.meta.env.VITE_LIVE_EVALUATION === 'true';

export function startCalendar(user:UserResponse, valid:()=>boolean, rollover:()=>void) {
  if (!calendarEnabled) return;
  let previous:Snapshot | undefined;
  let timer:number | undefined;
  let day = '';
  let stamp = -1;
  let lastActivity = -1;
  let polling = false;
  let paused = false;
  let hasDemand = false;
  let drift = Date.now()-performance.now();
  const owner = user.businessId+'/'+user.id;
  const storage = 'wt.calendar.seen';
  const seen = new Set<string>();
  try {
    const saved = JSON.parse(sessionStorage.getItem(storage) || 'null');
    if (saved?.owner === owner) for(const key of saved.keys) seen.add(key);
    else sessionStorage.removeItem(storage);
  } catch { /* Session memory still deduplicates when storage is disabled. */ }

  function reconcile(next:Snapshot, time:number) {
    if (!valid() || paused || time < lastActivity || !next.day || next.day < day) return;
    lastActivity = time;
    const old = new Map(previous?.owned.map(row=>[row.id,row]));
    const rows = new Map(next.owned.map(row=>[row.id,row]));
    const matches = new Set(next.matches);
    const groups = new Map<string,Notice>();
    function add(key:string,text:string,href:string,id:string) {
      const group = groups.get(key) || {key,text,href,ids:[]};
      if(!group.ids.includes(id)) group.ids.push(id);
      groups.set(key,group);
    }
    // Retain only notices still true in the latest authorized snapshot.
    for(const notice of notices) for(const id of notice.ids) {
      const row = rows.get(id);
      if (notice.key==='matches' ? matches.has(id) :
          notice.key==='restored' ? row?.eligible :
          row && notice.key.endsWith('/'+row.start+'/'+row.end) &&
          (notice.key.startsWith('expired') ? row.end && row.end<next.day :
           notice.key.startsWith('start') ? row.eligible && row.start===next.day :
           row.end && row.end>=next.day && !row.outOfStock))
        add(notice.key,notice.text,notice.href,id);
    }
    for (const row of next.owned) {
      const prior = old.get(row.id);
      const base = row.demand ? '/requirements' : '/listings';
      const label = row.demand ? 'Requirement' : 'Listing';
      const windowKey = base+'/'+row.start+'/'+row.end;
      const once = (kind:string, text:string, view:string) => {
        const key = kind+windowKey;
        if(seen.has(key+'/'+row.id)) return;
        seen.add(key+'/'+row.id);
        add(key,text,base+'?'+view,row.id);
      };
      if(row.end && row.end<next.day) {
        if (prior && previous && (previous.day<=row.end || !prior.end || prior.end>=previous.day))
          once('expired',label+' expired · '+row.end,row.demand?'view=expired':'view=history');
        continue;
      }
      if(row.outOfStock) continue;
      if(row.start && row.eligible && (row.start===next.day || (prior && previous && previous.day<row.start)))
        once('start',label+' started · '+row.start,'view=active');
      if(row.end) {
        if(row.end<=next.warningThrough)
          once('warning',label+' deadline · '+row.end,'view=all&status=ACTIVE&endsWithinDays=3');
      }
      if(!row.demand && row.eligible && prior?.outOfStock)
        add('restored','Stock available again','/listings?scope=available',row.id);
    }
    if(previous) {
      const before = new Set(previous.matches);
      for(const id of matches) if(!before.has(id)) add('matches','New eligible supply','/matches?scope=all',id);
    }
    previous = next;
    hasDemand = next.owned.some(row=>row.demand && row.eligible);
    try { sessionStorage.setItem(storage, JSON.stringify({owner,keys:[...seen]})); } catch { /* memory only */ }
    publish([...groups.values()]);
  }

  const queue = readQueue(async signal=>{
    try {
      const response = await apiClient.get<Snapshot>('/api/v1/live/calendar',{signal});
      if (!obsolete(signal)) reconcile(response.data,Number(response.headers['x-market-clock']?.split('|')[0]));
    } catch {
      if (!obsolete(signal) && valid() && !paused && !polling) {
        clearTimeout(timer);
        timer = window.setTimeout(()=>queue.invalidate(),4000);
      }
    }
  });

  function sync(clock:string, attached?:unknown, snapshot=false) {
    if (!valid() || paused || !clock) return;
    const [now,date,zone,boundary] = clock.split('|');
    const time=Number(now);
    if (zone!=='Asia/Kolkata' || !Number.isFinite(time) || !(Number(boundary)>time)) return;
    // A newer parallel read may advance the timer without carrying activity.
    // Order authorized snapshots independently, still rejecting prior business days.
    if(attached) reconcile(attached as Snapshot,time);
    if(!acceptClock(clock) || time<stamp) return;
    stamp=time;
    const changed=day && day!==date;
    day=date;
    clearTimeout(timer);
    drift=Date.now()-performance.now();
    timer=window.setTimeout(()=>queue.invalidate(), Number(boundary)-time+20);
    if(changed) {
      if (!attached && !snapshot && !polling) queue.invalidate();
      rollover();
    }
  }
  watchCalendar(sync);
  function refresh(h?:Hint,scheduled=false) {
    if (!valid() || paused) return;
    if (scheduled && ['/matches','/admin'].includes(location.pathname)) return;
    if (!h || h.type==='REQUIREMENT_CHANGED' ||
        (h.type==='LISTING_CHANGED' && (hasDemand || h.ids.businessId===user.businessId)))
      queue.invalidate();
  }
  return {
    sync, refresh,
    fallback(value:boolean) { polling=value; combineCalendarReads(value); },
    heartbeat() {
      if(Math.abs(Date.now()-performance.now()-drift)>1500) queue.invalidate();
    },
    visibility() {
      paused=document.hidden;
      if(paused) clearTimeout(timer);
    },
    stop() {
      clearTimeout(timer);
      queue.dispose();
      watchCalendar();
      publish([]);
    }
  };
}
