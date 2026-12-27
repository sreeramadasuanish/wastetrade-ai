import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';

export async function verify({browser,ui,api,call,listing,tokens,sql,publish,inventory,offer,setTime}) {
  const errors=[];
  const modes=process.argv.includes('--push')?[false]:process.argv.includes('--poll')?[true]:[false,true];
  const ownedIds=[];
  for(const polling of modes){
    const month=polling?'05':'04', date='2028-'+month+'-';
    const move=(d,time='12:00:00')=>setTime(date+String(d).padStart(2,'0')+'T'+time+'Z');
    move(1);
    const name=polling?'Bronze':'Copper';
    const window={availableFrom:date+'02',availableUntil:date+'06'};
    const stock=await publish('supplier','listings',{...listing(name),...window});
    const req=await publish('buyer','requirements',{material:name,category:'METAL',quantity:'10',minimumQuality:'B',
      unit:'KG',minPrice:'1',maxPrice:'20',location:'Pune',requiredFrom:date+'02',requiredBy:date+'06'});
    const stable=await publish('supplier','listings',{...listing('Persistent '+month),availableFrom:date+'01'});
    const file=new FormData();
    file.append('file',new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64')],{type:'image/png'}),'sample.png');
    assert.equal((await fetch(api+'/api/v1/listings/'+stable.id+'/image',{method:'POST',body:file,headers:{Authorization:'Bearer '+tokens.supplier}})).status,200);
    const otherOffer=await offer('other',stable.id,100);
    const pages=[];
    const reads=new Map();
    const notices=p=>p.locator('aside[aria-label="Market updates"]');
    const visible=(loc,timeout=12000)=>loc.first().waitFor({timeout});
    const hidden=loc=>loc.first().waitFor({state:'hidden',timeout:11000});
    const title=(p,label)=>p.getByRole('heading',{name:label,exact:true});
    const btn=(p,label)=>p.getByRole('button',{name:label,exact:true});
    async function open(actor,path){
      const p=await browser.newPage({viewport:{width:1100,height:700}});
      p.setDefaultTimeout(18000);
      pages.push(p);
      const stats={docs:0,images:0,reads:0,events:[]};
      reads.set(p,stats);
      p.on('pageerror',e=>errors.push(e.message));
      p.on('request',r=>{
        if(r.resourceType()==='document')stats.docs++;
        if(r.url().endsWith('/image'))stats.images++;
        if(r.url().startsWith(api+'/api/v1/')&&!r.url().endsWith('/live')&&r.method()==='GET'){
          stats.reads++;
          stats.events.push(new URL(r.url()).pathname);
        }
      });
      await p.addInitScript(token=>{
        localStorage.setItem('wastetrade_access_token',token);
        window.notified=[];
        new MutationObserver(changes=>{
          for(const c of changes)for(const n of c.addedNodes)
            if(n.nodeType===1&&n.closest('aside[aria-label="Market updates"]')) window.notified.push(n.textContent);
        }).observe(document,{childList:true,subtree:true});
      },tokens[actor]);
      if(polling)await p.route('**/api/v1/live',r=>r.abort());
      await p.goto(ui+path);
      await p.locator('main').waitFor();
      return p;
    }
    const [market,owner,member,buyer,admin,editor,thread]=await Promise.all([
      open('other','/marketplace?q='+name),open('supplier','/dashboard?view=supplier'),
      open('member','/listings?view=active&sort=oldest'),open('buyer','/matches?scope=all'),
      open('admin','/admin'),open('supplier','/listings/'+stock.id+'/edit'),open('supplier','/offers/'+otherOffer.id)
    ]);
    await visible(title(market,'No matching listings found'));
    await visible(editor.getByText(/Saved status.*starts/));
    await visible(title(member,'Persistent '+month));
    await visible(title(buyer,'0 distinct eligible listings'));
    await editor.fill('#lst-description','unsaved draft');
    await editor.focus('#lst-description');
    const scroll=await editor.evaluate(()=>scrollY);
    await btn(thread,'Accept offer').click();
    await visible(btn(thread,'Accept & reserve'));
    const snapshot=()=>sql('select sum(revision),max(updated_at) from listings union all select count(*),max(updated_at) from requirements');
    const before=snapshot();
    const originalImages=reads.get(member).images;
    assert.ok(originalImages>=1);
    const focus=p=>p.evaluate(()=>window.dispatchEvent(new Event('focus')));
    let boundaryTime, atBoundary;
    async function cross(day){
      move(day,'18:29:57');
      await Promise.all(pages.map(focus));
      await wait(1750);
      atBoundary=pages.map(p=>reads.get(p).reads);
      boundaryTime=Date.now();
      move(day+1);
      if(polling && day===2) await focus(buyer);
      await wait(1250);
    }
    const activeCount=n=>visible(owner.getByText(new RegExp('^'+n+' active .*Includes fully reserved')));
    const initial=modes.indexOf(polling)+1;
    await activeCount(initial);
    await cross(1);
    await activeCount(initial+1);
    await Promise.all([visible(title(market,name)),visible(title(member,name)),visible(title(buyer,'1 distinct eligible listings')),
      visible(notices(owner).getByText(/Listing started/)),visible(notices(buyer).getByText(/New eligible supply/)),
      hidden(editor.getByText(/Saved status.*starts/))]);
    assert.equal(await editor.inputValue('#lst-description'),'unsaved draft');
    assert.ok(await editor.evaluate(()=>document.activeElement?.id==='lst-description'));
    const afterScroll=await editor.evaluate(()=>scrollY);
    assert.ok(Math.abs(afterScroll-scroll)<4, "scroll moved "+scroll+" to "+afterScroll);
    await visible(btn(thread,'Accept & reserve'));
    assert.equal(await notices(buyer).getByText(/Requirement deadline/).count(),0);
    console.log('PASS',polling?'poll':'SSE','automatic start, empty to populated, matches, notices, editor, scroll and dialog');
    let delayed=0;
    if(polling) await buyer.route('**/api/v1/requirements?**',async route=>{
      const response=await route.fetch();
      const headers=response.headers();
      const clock=headers['x-market-clock']?.split('|');
      if(clock?.[1]===date+'03' && route.request().url().includes('withCalendar=true')){
        // Simulate the attached read arriving behind a newer, parallel clock-only read.
        clock[0]=String(Number(clock[0])-1);
        headers['x-market-clock']=clock.join('|');
        await wait(250);
        delayed++;
      }
      await route.fulfill({response,headers});
    });
    console.log('Calendar start to visible checks ms, reads per mounted page',Date.now()-boundaryTime,pages.map((p,i)=>reads.get(p).reads-atBoundary[i]).join(','));
    if(process.argv.includes('--burst')){
      for(const p of pages)assert.equal(reads.get(p).docs,1);
      assert.deepEqual(errors,[]);
      await Promise.all(pages.map(p=>p.close()));
      continue;
    }
    await cross(2);
    await visible(notices(buyer).getByText(/Requirement deadline/));
    if(polling) {
      await buyer.unroute('**/api/v1/requirements?**');
      assert.ok(delayed>0);
    }
    await visible(notices(member).getByText(/Listing deadline/));
    await btn(member,'Dismiss').click();
    await focus(member);
    await wait(650);
    assert.equal(await notices(member).getByText(/Listing deadline/).count(),0);
    for(const p of [market,admin])assert.equal(await notices(p).locator('a').count(),0);
    for(const actor of ['admin','other']){
      const info=await call(actor,'live/calendar');
      assert.deepEqual(info.owned,[]);
      assert.deepEqual(info.matches,[]);
    }
    assert.equal(reads.get(member).images,originalImages);
    const buyerActivity=await call('buyer','live/calendar');
    assert.deepEqual(buyerActivity.matches,[stock.id]);
    ownedIds.push(req.id);
    assert.deepEqual(buyerActivity.owned.map(row=>row.id).sort(),[...ownedIds].sort());
    assert.equal(snapshot(),before);
    console.log('PASS three-day warning, deduplication, unchanged images and scope');
    await wait(650);
    const idle=pages.map(p=>reads.get(p).reads);
    const start=Date.now();
    await wait(polling?12000:1300);
    const counts=pages.map((p,i)=>reads.get(p).reads-idle[i]);
    const duration=Date.now()-start;
    console.log('Scheduled reads by view',counts.join(','),duration);
    assert.ok(counts.every(count=>polling ? count<=Math.ceil(duration/2000) : count===0));
    const pause=p=>p.evaluate(()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));});
    const wake=p=>p.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));});
    await pause(market);
    const stamp=reads.get(market).reads;
    move(6,'18:29:57');
    await Promise.all(pages.filter(p=>p!==market).map(focus));
    await wait(1700);
    move(7);
    await Promise.all([hidden(title(member,name)),visible(title(buyer,'0 distinct eligible listings')),
      visible(notices(owner).getByText(/Listing expired/)),visible(notices(buyer).getByText(/Requirement expired/)),
      visible(editor.getByText(/Saved status.*expired/))]);
    await activeCount(initial);
    assert.equal(reads.get(market).reads,stamp);
    const waking=Date.now();
    await wake(market);
    await visible(title(market,'No matching listings found'),5000);
    console.log('PASS expiry, hidden pause and recovery ms',Date.now()-waking);
    assert.equal(snapshot(),before);
    await visible(btn(thread,'Accept & reserve'));
    const confirm=code=>call('supplier','offers/'+otherOffer.id+'/accept',{reviewToken:otherOffer.reviewToken},code);
    sql("create function fail_e6() returns trigger language plpgsql as $$begin raise exception 'rollback'; end$$; create constraint trigger fail_e6 after insert on deals deferrable initially deferred for each row execute function fail_e6()");
    try{await confirm(500);}finally{sql('drop trigger fail_e6 on deals; drop function fail_e6()');}
    await inventory(stable.id,100,0);
    assert.equal(await notices(member).getByText(/Stock available again/).count(),0);
    const started=Date.now();
    const deal=await confirm(201);
    await visible(member.getByText('Fully reserved',{exact:true}));
    const elapsed=Date.now()-started;
    assert.ok(elapsed<(polling?10000:5000));
    const cancel=Date.now();
    await call('other','deals/'+deal.id+'/cancel',{});
    await visible(notices(member).getByText(/Stock available again/));
    const recovery=Date.now()-cancel;
    assert.ok(recovery<(polling?10000:5000));
    await inventory(stable.id,100,0);
    assert.equal(await notices(buyer).getByText(/Stock available again/).count(),0);
    assert.equal(await editor.inputValue('#lst-description'),'unsaved draft');
    assert.equal(reads.get(member).images,originalImages);
    assert.ok(member.url().includes('sort=oldest'));
    for(const p of pages)assert.equal(reads.get(p).docs,1);
    assert.deepEqual(errors,[]);
    console.log('PASS rollback, cross-user reserve/release ms',elapsed,recovery,'no reloads');
    await Promise.all(pages.splice(0).map(p=>p.close()));

    // Keep a valid, filtered second page mounted across a date-only change.
    const batch='Batch'+month;
    for(let i=0;i<14;i++) await publish('supplier','listings',{...listing(batch+' '+i),
      availableFrom:date+(i===13?'08':'07'),availableUntil:date+'09'});
    const second=await open('other','/marketplace?q='+batch+'&sort=oldest&page=1');
    await visible(second.getByText(/Showing 1 of 13 available listings/));
    const url=second.url();
    await cross(7);
    await visible(second.getByText(/Showing 2 of 14 available listings/));
    assert.equal(second.url(),url);
    assert.equal(reads.get(second).docs,1);
    assert.deepEqual(errors,[]);
    console.log('PASS page two, filter and sort preserved across start');
    await second.close();
  }
}
