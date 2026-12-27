import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {writeFileSync} from 'node:fs';
function summary(samples){
  const a=[...samples].sort((x,y)=>x-y);
  return {n:a.length,p50:a[Math.ceil(a.length*.5)-1],p95:a[Math.ceil(a.length*.95)-1],max:a.at(-1)};
}
export async function measureLoad(ctx){
  const {sql,supply,publish,call,loadMode,dir}=ctx;
  sql("insert into listings(id,business_id,created_by,category,material,unit,remaining_quantity,price_per_unit,quality,description,location,status) select gen_random_uuid(),business_id,id,'METAL','Brass','KG',100,12,'A','Baseline','Pune','ACTIVE' from users cross join generate_series(1,101) where name='supplier'");
  const target=await supply('Copper');
  await publish('buyer','requirements',{material:'Brass',unit:'KG',quantity:'10',category:'METAL',minimumQuality:'B',minPrice:'1',maxPrice:'20',location:'Pune'});
  if(ctx.browser) return journey(ctx,target);
  const times={dashboard:[],marketplace:[]};
  // Identical synchronized 20-reader rounds against the archived baseline and candidate.
  for(let round=-8;round<40;round++){
    await Promise.all(Array.from({length:20},async(_,i)=>{
      const kind=i<4?'dashboard':'marketplace';
      const t=performance.now();
      await call('buyer',kind==='dashboard'?kind:kind+'?page=0&size=12&sort=newest');
      if(round>=0) times[kind].push(Math.round(performance.now()-t));
    }));
    await wait(300);
  }
  writeFileSync(dir+'/latency.json',JSON.stringify(times));
  console.log(loadMode,summary(times.dashboard),summary(times.marketplace),summary(Object.values(times).flat()));
}

import {execFileSync} from 'node:child_process';
async function journey({browser,ui,tokens,loadMode,sql,dir,pid,call},target){
  const fallback=loadMode==='fallback';
  const sample=()=>JSON.parse(execFileSync('powershell.exe',['-NoProfile','-Command',
    'Get-Process -Id '+pid+' | Select-Object CPU,WorkingSet64 | ConvertTo-Json -Compress'],{encoding:'utf8',windowsHide:true}));
  const clients=[];
  let measuring=false;
  let overlaps=0,documents=0,requests=0,images=0,retries=0;
  const latencies=[];
  for(let i=0;i<20;i++){
    const actor=i===0?'supplier':i<4?'member':'buyer';
    const page=await browser.newPage();
    const route=i===0?'listings?view=all&q=Copper':i<4?'dashboard':'marketplace';
    const c={page,route,reads:0,sessionReads:0,viewReads:0};
    clients.push(c);
    page.setDefaultTimeout(20000);
    await page.addInitScript(({token,i})=>{
      localStorage.setItem('wastetrade_access_token',token);
      window.commits=0;
      window.__REACT_DEVTOOLS_GLOBAL_HOOK__={supportsFiber:true,inject:()=>1,onCommitFiberRoot:()=>window.commits++,onCommitFiberUnmount(){}};
      window.observed=[];
      // Count overlap at the XHR boundary too. DevTools may report requestfinished after the next send.
      const open=XMLHttpRequest.prototype.open,send=XMLHttpRequest.prototype.send;
      const active=new Set();
      window.overlapCount=0;
      XMLHttpRequest.prototype.open=function(method,url,...args){
        this.readKey=method==='GET'?url:null;
        return open.call(this,method,url,...args);
      };
      XMLHttpRequest.prototype.send=function(...args){
        const key=this.readKey;
        if(key){
          if(active.has(key))window.overlapCount++;
          active.add(key);
          this.addEventListener('loadend',()=>active.delete(key),{once:true});
        }
        return send.apply(this,args);
      };
      new MutationObserver(()=>{
        const text=document.body?.innerText || '';
        const visible=i===0?text.includes('Resume'):i<4?text.includes('PAUSED'):!text.includes('Copper');
        if(window.observed.at(-1)?.visible!==visible)window.observed.push({visible,time:Date.now()});
      }).observe(document,{subtree:true,childList:true,characterData:true});
    },{token:tokens[actor],i});
    if(fallback)await page.route('**/api/v1/live',r=>r.abort());
    const running=new Map();
    function finish(r){
      const start=running.get(r);
      if(start!==undefined) latencies.push(Date.now()-start);
      running.delete(r);
    }
    page.on('requestfinished',finish);
    page.on('requestfailed',finish);
    page.on('request',r=>{
      if(r.resourceType()==='document') {
        documents++;
        if(measuring) console.log('Unexpected document request',i,Date.now(),r.url());
      }
      if(!r.url().includes('/api/v1/')) return;
      requests++;
      if(r.url().endsWith('/live')) {retries++;return;}
      if(r.url().endsWith('/image'))images++;
      if(r.method()!=='GET') return;
      if(measuring){
        if(r.url().endsWith('/users/me') || r.url().endsWith('/live/calendar'))c.sessionReads++;
        else c.viewReads++;
      }
      if(r.url().endsWith('/users/me'))return;
      if([...running.keys()].some(other=>other.url()===r.url())){
        if(overlaps<3)console.log('Overlap',i,r.url(),Date.now());
        overlaps++;
      }
      running.set(r,Date.now());
      c.reads++;
    });
    await page.goto(ui+'/'+route);
    await page.getByText('Copper',{exact:true}).first().waitFor();
    assert.equal(await page.evaluate(()=>document.hidden),false);
    if(i%5===4) console.log('Visible profiles',i+1);
  }
  assert.ok(retries>=20,'All visible profiles must attempt live synchronization');
  const cpu=sample();
  sql('select pg_stat_statements_reset()');
  const button=txt=>clients[0].page.getByRole('button',{name:txt,exact:true}).first();
  measuring=true;
  const start=Date.now(), remote=[],local=[],observations=[];
  let losses=0,connections=0;
  for(let step=0;step<100;step++){
    await wait(Math.max(0,start+step*9000-Date.now()));
    const pause=step%2===0;
    if(step%20===5){
      // Two additional committed transitions in the burst. Measure the final visible state.
      for(const action of (pause?['pause','resume']:['resume','pause']))
        await call('supplier','listings/'+target.id+'/'+action,{});
    }
    const actor=clients[0].page;
    const mutation=actor.waitForResponse(r=>r.url().endsWith('/'+target.id+'/'+(pause?'pause':'resume')) && r.status()===200);
    await button(pause?'Pause':'Resume').click();
    await mutation;
    const t=Number(sql("select (extract(epoch from pg_xact_commit_timestamp(xmin))*1000)::bigint from listings where id='"+target.id+"'"));
    assert.ok(t>start-1000);
    const row=await Promise.all(clients.map(async({page},i)=>{
      try{
        await page.waitForFunction(({pause,t})=>{
          const last=window.observed.at(-1);
          return last?.visible===pause && last.time>=t-2 && !document.hidden;
        },{pause,t},{timeout:10500,polling:100});
        const ms=await page.evaluate(()=>window.observed.at(-1).time)-t;
        (i===0?local:remote).push(ms);
        return ms;
      }catch{losses++;return null;}
    }));
    observations.push({t,row});
    if(step%10===0){
      if(overlaps>0){
        const xhr=await Promise.all(clients.map(c=>c.page.evaluate(()=>window.overlapCount)));
        console.log('Protocol overlaps vs browser XHR',overlaps,xhr);
        if(xhr.some(n=>n>0))throw Error('Overlapping reads detected');
      }
      connections=Math.max(connections,Number(sql("select count(*) from pg_stat_activity where datname=current_database() and pid<>pg_backend_pid()")));
      console.log(loadMode,step,summary(remote),{losses,overlaps,documents,requests,connections});
      writeFileSync(dir+'/observations.json',JSON.stringify(observations));
      if(losses>10) throw Error('Excessive missing observations; inspect timing and DOM');
    }
  }
  await wait(Math.max(0,start+900000-Date.now()));
  measuring=false;
  const seconds=(Date.now()-start)/1000;
  const renders=await Promise.all(clients.map(c=>c.page.evaluate(()=>window.commits)));
  const reads=clients.map(c=>c.reads);
  const sessionReads=clients.map(c=>c.sessionReads);
  const viewReads=clients.map(c=>c.viewReads);
  // Every scheduled fallback tick here reads the session or its calendar snapshot and at most one mounted view.
  // Local POST responses trigger extra unscheduled inventory reads, which are reported separately.
  const scheduled=clients.map(c=>c.sessionReads + Math.min(c.viewReads,c.sessionReads+1));
  const selects=sql("select sum(calls) from pg_stat_statements where dbid=(select oid from pg_database where datname=current_database()) and query ilike 'select%' and query not ilike '%pg_stat_statements%'");
  const end=sample();
  const result={loadMode,seconds,local:summary(local),remote:summary(remote),read:summary(latencies),losses,reads,
    sessionReads,viewReads,scheduled,maxRps:Math.max(...scheduled)/seconds,requests,images,retries,documents,overlaps,connections,selects,renders,
    javaCpuSeconds:end.CPU-cpu.CPU,workingSet:[cpu.WorkingSet64,end.WorkingSet64]};
  writeFileSync(dir+'/observations.json',JSON.stringify({result,observations}));
  console.log(JSON.stringify(result));
  assert.equal(losses,0);
  for(const c of clients)assert.equal(await c.page.evaluate(()=>window.overlapCount),0);
  assert.equal(documents,20);
  for(const values of [result.local,result.remote])assert.ok(values.p95<=(fallback?6000:2000)&&values.max<=(fallback?10000:5000));
  if(fallback)assert.ok(result.maxRps<=.5);
}
