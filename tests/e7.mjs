import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';

export async function verify({browser,ui,call,listing,tokens,password,sql,publish,inventory,offer,supply,setTime,compete,provider,restart}){
  const day=n=>'2028-06-0'+n;
  const move=(n,time='10:00:00')=>setTime(day(n)+'T'+time+'Z');
  const need={material:'Copper',category:'METAL',quantity:'100',minimumQuality:'B',unit:'KG',minPrice:'1',maxPrice:'20',location:'Pune'};
  const accept=(o,actor='supplier')=>({actor,path:'offers/'+o.id+'/accept',body:{reviewToken:o.reviewToken}});
  const linked=(l,r,q)=>call('buyer','offers',{listingId:l.id,requirementId:r.id,quantity:String(q),pricePerUnit:'12'},201);
  const errors=[];
  async function open(actor,path,width,intercept){
    const p=await browser.newPage({viewport:{width,height:820}});
    p.setDefaultTimeout(18000);
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(t=>localStorage.setItem('wastetrade_access_token',t),tokens[actor]);
    if(intercept)await intercept(p);
    await p.goto(ui+path);
    await p.locator('main').waitFor();
    return p;
  }
  const button=(p,name)=>p.getByRole('button',{name,exact:true});
  const notice=(p,text)=>p.locator('aside[aria-label="Market updates"]').getByText(text).first().waitFor();
  const fits=async p=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow '+p.url());
  move(1);
  if(process.argv.includes('--races')){
    const stock=await supply('Copper');
    const bids=await Promise.all(['buyer','other'].map(actor=>offer(actor,stock.id,70)));
    assert.deepEqual((await compete(stock.id,bids.map(o=>accept(o)))).sort(),[201,409]);
    await inventory(stock.id,100,70);
    const deal=sql("select id from deals where status='CONFIRMED'");
    const result=await compete(stock.id,['complete','cancel'].map(action=>'deals/'+deal+'/'+action));
    assert.deepEqual([...result].sort(),[200,409]);
    await inventory(stock.id,result[0]===200?30:100,0);
    const first=await supply('Copper'), second=await publish('other','listings',listing('Copper'));
    const req=await publish('buyer','requirements',need);
    const approvals=[accept(await linked(first,req,70)),accept(await linked(second,req,70),'other')];
    const coverage=await compete(req.id,approvals,'requirements');
    assert.deepEqual([...coverage].sort(),[201,409]);
    assert.equal(+(await call('buyer','requirements/'+req.id)).outstandingQuantity,30);
    const third=await supply('Copper');
    const request=await publish('buyer','requirements',need);
    const pending=await linked(third,request,25);
    assert.deepEqual(await compete(request.id,[accept(pending),accept(pending)],'requirements',
      input=>input.write("update requirements set status='CLOSED' where id='"+request.id+"';\n")),[409,409]);
    await inventory(third.id,100,0);
    // Representative SQL plans for the calendar, availability and coverage predicates.
    sql("insert into listings(id,business_id,created_by,category,material,unit,remaining_quantity,price_per_unit,quality,description,location,status,available_from) select gen_random_uuid(),business_id,id,'METAL','Brass','KG',100,12,'A','Plan','Pune','ACTIVE','2028-06-01' from users cross join generate_series(1,105) where name='supplier'");
    sql('analyze listings; analyze requirements; analyze offers; analyze deals');
    for (const [name,query] of Object.entries({
      available:"select id from listings l where status='ACTIVE' and (available_from is null or available_from<='2028-06-01') and (available_until is null or available_until>='2028-06-01') and remaining_quantity>coalesce((select sum(quantity) from offers o join deals d on d.offer_id=o.id where o.listing_id=l.id and d.status='CONFIRMED'),0) order by created_at desc,id limit 12",
      demand:"select r.id,r.quantity-coalesce(sum(o.quantity) filter(where d.status in ('CONFIRMED','COMPLETED')),0) from requirements r left join offers o on o.requirement_id=r.id left join deals d on d.offer_id=o.id where r.status='ACTIVE' and (r.required_by is null or r.required_by>='2028-06-01') group by r.id",
      history:"select o.id from offers o where not exists(select 1 from offers n where n.previous_offer_id=o.id) order by created_at desc,id limit 12"
    })){
      const plan=JSON.parse(sql('explain(analyze,buffers,format json) '+query))[0];
      assert.ok(plan.Plan['Actual Rows']>0);
      console.log(name,plan.Plan['Node Type'],plan['Execution Time'],'ms',plan.Plan['Shared Hit Blocks'],'shared hits');
    }
    console.log('PASS competing buyers and suppliers, terminal race and closure while blocked');
    return;
  }

  if(process.argv.includes('--recovery')){
    const p=await open('supplier','/listings/new',390);
    await p.fill('#lst-description','Keep manual input');
    await p.getByPlaceholder(/Type or record material/).fill('Copper in Pune');
    provider.fail=true;
    const failure=p.waitForResponse(r=>r.url().endsWith('/ai/draft'));
    await button(p,'Fill draft fields').click();
    assert.ok((await failure).status()>=500);
    await p.getByRole('alert').first().waitFor();
    assert.equal(await p.inputValue('#lst-description'),'Keep manual input');
    await p.fill('#lst-description','Manual correction');
    await fits(p);
    await p.close();
    const item=await supply('Copper');
    let release;
    const held=new Promise(resolve=>release=resolve);
    const m=await open('buyer','/marketplace',768,async page=>{
      await page.route('**/api/v1/marketplace?**',async r=>{
        await held;
        await r.fulfill({status:503,contentType:'application/json',body:'{"message":"Unavailable"}'});
      },{times:1});
    });
    await m.getByText(/Loading marketplace/).waitFor();
    release();
    await button(m,'Retry').press('Enter');
    const card=m.getByRole('heading',{name:'Copper'});
    await card.waitFor();
    await fits(m);
    await call('admin','admin/listings/'+item.id+'/remove',{reason:'Local review'});
    await m.getByText('No matching listings found').waitFor();
    await call('buyer','listings/'+item.id,undefined,403);
    await m.close();
    console.log('PASS provider failure, manual edit, loading, error, keyboard retry and live admin removal');
    await restart(12000);
    tokens.buyer=(await call('buyer','auth/login',{email:'buyer@example.org',password})).accessToken;
    const short=await open('buyer','/dashboard',1024);
    await short.waitForURL('**/login*',{timeout:24000});
    assert.deepEqual(errors,[]);
    console.log('PASS real short JWT expiry');
    return;
  }

  const body={...listing('Copper'),availableFrom:day(2),availableUntil:day(4)};
  const a=await publish('supplier','listings',body);
  const b=await publish('other','listings',{...body,quantity:'60'});
  const req=await publish('buyer','requirements',{...need,requiredFrom:day(2),requiredBy:day(4)});
  const rp='requirements/'+req.id;
  const lp='listings/'+a.id;
  const edit={...listing('Copper'),description:'Legacy edit',revision:a.revision};
  const updated=await call('supplier',lp,edit,200,'PUT');
  assert.ok(updated.revision>a.revision);
  assert.deepEqual([updated.availableFrom,updated.availableUntil],[day(2),day(4)]);
  await call('supplier',lp,{...edit,description:'Stale'},409,'PUT');
  const revised=await call('buyer',rp,{...need,description:'Legacy edit'},200,'PUT');
  assert.deepEqual([revised.requiredFrom,revised.requiredBy],[day(2),day(4)]);
  await call('buyer',rp,{...need,expectedUpdatedAt:req.updatedAt},409,'PUT');
  assert.equal((await call('buyer',rp)).description,'Legacy edit');
  console.log('PASS omitted dates retained and stale forms rejected');
  const [page,dash,seller]=await Promise.all([open('buyer','/requirements?view=all',390),open('buyer','/dashboard?view=buyer',768),open('member','/dashboard?view=supplier',1280)]);
  const pages=[page,dash,seller];
  const check=async (confirmed,completed,eligible,firstReserved,secondReserved,confirmedDeals,completedDeals,cancelled)=>{
    const outstanding=100-confirmed-completed;
    const [r,d,alerts]=await Promise.all([call('buyer',rp),call('buyer','dashboard'),call('buyer','live/calendar')]);
    assert.deepEqual([+r.outstandingQuantity,+r.confirmedQuantity,+r.completedQuantity],[outstanding,confirmed,completed]);
    assert.deepEqual([d.buyer.distinctEligibleMatches,alerts.matches.length,d.buyer.confirmedDeals,d.buyer.completedDeals,d.buyer.cancelledDeals],
      [eligible,eligible,confirmedDeals,completedDeals,cancelled]);
    assert.equal((await call('buyer','matches/eligible')).totalElements,eligible);
    assert.equal((await call('buyer','deals?role=buyer')).totalElements,confirmedDeals+completedDeals+cancelled);
    assert.equal(sql("select coalesce(sum(o.quantity) filter(where d.status='CONFIRMED'),0)::int,coalesce(sum(o.quantity) filter(where d.status='COMPLETED'),0)::int from offers o join deals d on d.offer_id=o.id where requirement_id='"+req.id+"'"),confirmed+'|'+completed);
    await inventory(a.id,100-completed,firstReserved);
    await inventory(b.id,60,secondReserved,'other');
    await page.getByText('Confirmed: '+confirmed+' KG · Completed: '+completed+' KG',{exact:true}).waitFor();
    const card=dash.locator('main a[href="/matches?scope=all"]').first();
    await card.getByText(String(eligible),{exact:true}).waitFor();
    await dash.locator('a[href="/deals?status=CONFIRMED&role=buyer"]').first().getByText(String(confirmedDeals),{exact:true}).waitFor();
    await Promise.all(pages.map(fits));
    console.log('PASS confirmed,completed,eligible,history',confirmed,completed,eligible,confirmedDeals,completedDeals,cancelled);
  };
  async function cross(n){
    move(n,'18:29:57');
    await Promise.all(pages.map(p=>p.evaluate(()=>window.dispatchEvent(new Event('focus')))));
    await wait(1850);
    move(n+1);
  }
  await check(0,0,0,0,0,0,0,0);
  await cross(1);
  await Promise.all([notice(dash,/New eligible supply/),notice(seller,/Listing started/)]);
  await check(0,0,1,0,0,0,0,0);
  const pair={listingId:a.id,requirementId:req.id};
  const answer=await call('buyer','ai/explain',pair);
  assert.ok(answer.explanation.includes('/100') && !answer.explanation.includes('Fixture explanation'));
  await call('other','ai/explain',pair,403);
  const bid=await linked(a,req,50);
  await check(0,0,0,0,0,0,0,0);
  const counter=await call('supplier','offers/'+bid.id+'/counter',{quantity:'40',pricePerUnit:'11',reviewToken:bid.reviewToken},201);
  const trade=await open('buyer','/offers/'+counter.id,390);
  await button(trade,'Accept offer').click();
  await button(trade,'Accept & reserve').click();
  await trade.waitForURL('**/deals/*');
  const id=trade.url().split('/').at(-1);
  await trade.close();
  await check(40,0,1,40,0,1,0,0);
  const balance=accept(await linked(b,req,60),'other');
  const deal=await call(balance.actor,balance.path,balance.body,201);
  await check(100,0,0,40,60,2,0,0);
  await call('other','deals/'+deal.id+'/cancel',{});
  await check(40,0,1,40,0,1,0,1);
  await call('supplier','deals/'+id+'/complete',{});
  await check(0,40,1,0,0,0,1,1);
  await cross(4);
  await Promise.all([notice(page,/Requirement expired/),notice(seller,/Listing expired/)]);
  await check(0,40,0,0,0,0,1,1);
  await page.getByText('Unmet at present: 60 KG').waitFor();
  assert.deepEqual((await call('buyer','offers/'+bid.id)).revisions.map(o=>o.status),['SUPERSEDED','ACCEPTED']);
  await call('other','deals/'+id,undefined,403);
  assert.deepEqual(errors,[]);
  console.log('PASS linked clock, explanation, mobile counter acceptance, balance, cancellation, completion, expiry, history, privacy, browser/API/SQL agreement');
}
