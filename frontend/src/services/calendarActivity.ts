import { acceptClock, apiClient, businessDay, watchCalendar } from './api';
import { obsolete, readQueue } from './readQueue';

// Use ordinary authorized responses and the stream clock. Only probe at a boundary or after clock drift.
export function startCalendar(valid:()=>boolean, rollover:()=>void) {
  let day=businessDay;
  let timer:number|undefined;
  let probedBoundary:string|undefined;
  let paused=document.hidden;
  let drift=Date.now()-performance.now();
  const queue=readQueue(async signal=>{
    if(paused || !valid())return;
    try {
      await apiClient.get('/api/v1/live/calendar',{params:{clockOnly:true},signal});
    } catch {
      if (!obsolete(signal) && valid() && !paused) {
        clearTimeout(timer);
        timer=window.setTimeout(()=>queue.invalidate(),4000);
      }
    }
  });

  function sync(clock:string) {
    if (!valid() || paused || !clock || !acceptClock(clock))return;
    const [now,date,,boundary]=clock.split('|');
    const changed=day && day!==date;
    day=date;
    clearTimeout(timer);
    drift=Date.now()-performance.now();
    // A skewed or frozen server clock can still report yesterday after our midnight probe.
    // Keep the first probe punctual and space out retries until the server advances.
    const delay=Number(boundary)-Number(now)+20;
    timer=window.setTimeout(()=>{
      probedBoundary=boundary;
      queue.invalidate();
    },probedBoundary===boundary?Math.max(4000,delay):delay);
    if(changed)rollover();
  }
  watchCalendar(sync);
  return {
    sync,
    heartbeat() {
      if(!paused && Math.abs(Date.now()-performance.now()-drift)>1500)queue.invalidate();
    },
    visibility() {
      paused=document.hidden;
      if(paused)clearTimeout(timer);
    },
    stop() {
      clearTimeout(timer);
      queue.dispose();
      watchCalendar();
    }
  };
}
