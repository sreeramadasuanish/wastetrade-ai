// node tests/stage1.mjs --ai6 --only=s6. Synthetic accounts on a new loopback cluster only.
import assert from 'node:assert/strict';
import {verify as usability} from './s5.mjs';
import {verify as modules} from './pres6.mjs';

export async function verify(fixture){
  const {browser,ui,tokens,call,listing,inventory,publish,offer,password,sql,setTime}=fixture;
  const selected=(process.env.PRE_CASES||'account,sync,publication,access,paging,forms,drafting,fallback,market,modules,trade,live').split(',');
  const errors=[];
  const btn=(p,name)=>p.getByRole('button',{name,exact:true});
  const page=async(actor,path,width=1280)=>{
    const p=await browser.newPage({viewport:{width,height:780}});
    p.setDefaultTimeout(13000);
    p.on('pageerror',e=>errors.push(e.message));
    if(actor)await p.addInitScript(t=>localStorage.setItem('wastetrade_access_token',t),tokens[actor]);
    await p.goto(ui+path);
    return p;
  };
  async function check(name,run){
    if(!selected.includes(name))return;
    try{await run();console.log('PASS S6',name);}
    catch(e){
      errors.push(name);console.error(e.stack);
      for(const c of browser.contexts())for(const p of c.pages())console.error(p.url(),(await p.locator('main').innerText({timeout:600}).catch(()=>'' )).slice(-470));
    }finally{for(const c of browser.contexts())await c.close();}
  }
  setTime('2028-02-28T10:00:00Z');
  assert.equal(sql("select count(*) from flyway_schema_history where success and version in ('1','2','3','4','5')"),'5');
  await check('account',async()=>{
    const p=await page(null,'/register',390);
    const email='staff@example.org';
    for(const [key,value] of Object.entries({name:'Staff',email,password,'business-name':'Workshop',address:'21 Road',city:'Pune',state:'MH',postal:'411001'}))
      await p.fill('#reg-'+key,value);
    await btn(p,'Create account').click();await p.waitForURL('**/login*');
    const notices=p.getByRole('region',{name:'Notifications'});
    await notices.getByText('Account created. Sign in to continue.').waitFor();
    await p.fill('#login-email',email);await p.fill('#login-password',password);
    await btn(p,'Sign in').click();await p.waitForURL(ui+'/');
    await p.setViewportSize({width:1280,height:720});
    await p.locator('a[href="/profile"]').first().click();
    await p.fill('#profile-name','Updated Staff');
    await btn(p,'Sign out').first().click();
    await p.getByRole('dialog').waitFor();await p.keyboard.press('Escape');
    assert.equal(await p.inputValue('#profile-name'),'Updated Staff');
    await p.route('**/api/v1/users/me',r=>r.request().method()==='PUT'
      ?r.fulfill({status:503,json:{message:'Temporary save failure'}}):r.continue());
    await btn(p,'Save account').click();
    await p.locator('main [role=alert]').first().waitFor();
    assert.equal(await notices.locator('button').count(),0);
    assert.equal(await p.inputValue('#profile-name'),'Updated Staff');
    await p.unroute('**/api/v1/users/me');
    await btn(p,'Save account').click();await notices.getByText('Your profile has been updated.').waitFor();
    await p.fill('#biz-name','Updated Workshop');await btn(p,'Save business').click();
    await notices.getByText('Business details have been updated.').waitFor();
    assert.equal(await notices.locator('button').count(),2);
    assert.equal(sql("select u.name,b.name from users u join businesses b on b.id=u.business_id where email='staff@example.org'"),'Updated Staff|Updated Workshop');
    await btn(p,'Sign out').first().click();await p.waitForURL('**/login*');
    assert.equal(await p.evaluate(()=>localStorage.getItem('wastetrade_access_token')),null);
    await p.goto(ui+'/offers');await p.waitForURL('**/login*');
  });
  await check('adminFeedback',async()=>{
    const item=await publish('supplier','listings',listing('Admin sample'));
    const p=await page('admin','/admin');
    const notices=p.getByRole('region',{name:'Notifications'});
    const row=p.locator('tr').filter({hasText:'member@example.org'});
    for(const [action,message] of [['Disable','Account disabled.'],['Activate','Account activated.']]){
      await btn(row,action).click();
      await btn(p.getByRole('dialog'),action+' account').click();
      await notices.getByText(message,{exact:true}).waitFor();
    }
    await p.getByRole('tab',{name:/listings/i}).click();
    await btn(p.locator('tr').filter({hasText:'Admin sample'}),'Remove').click();
    await p.fill('#removal-reason','Synthetic review fixture');
    await btn(p,'Remove listing').click();
    await notices.getByText('Listing removed from marketplace discovery.').waitFor();
    assert.equal(sql("select status from listings where id='"+item.id+"'"),'REMOVED');
  });
  await check('sync',async()=>{
    const stock=await publish('supplier','listings',listing('Nickel'));
    const demand=await publish('buyer','requirements',{material:'Nickel',quantity:'50',minimumQuality:'B',category:'METAL',unit:'KG',minPrice:'9',maxPrice:'13',location:'Pune'});
    const mine=await page('member','/listings?q=Nickel');
    const needs=await page('buyer','/requirements?view=active&q=Nickel',768);
    const matches=await page('buyer','/matches?requirementId='+demand.id,390);
    const exact=(p,name)=>p.getByText(name,{exact:true}).first().waitFor();
    const reserved=n=>mine.getByText(new RegExp('Reserved '+n+' KG')).first().waitFor();
    await reserved(0);await exact(needs,'Outstanding: 50 KG');
    await btn(matches,'Explain match').waitFor();
    const path='offers/';
    for(const action of ['reject','withdraw']){
      const bid=await offer('buyer',stock.id,5);
      const sender=await page('buyer','/offers/'+bid.id);
      const receiver=await page('supplier','/offers/'+bid.id);
      await btn(sender,'Withdraw offer').waitFor();await btn(receiver,'Reject').waitFor();
      const active=action==='reject'?receiver:sender;
      await btn(active,action==='reject'?'Reject':'Withdraw offer').click();
      await btn(active.getByRole('dialog'),action==='reject'?'Reject offer':'Withdraw').click();
      await btn(action==='reject'?sender:receiver,action==='reject'?'Withdraw offer':'Reject').waitFor({state:'hidden'});
      assert.equal(sql("select status from offers where id='"+bid.id+"'"),action==='reject'?'REJECTED':'WITHDRAWN');
      await sender.close();await receiver.close();
    }
    assert.equal(sql('select count(*) from deals'),'0');
    const linked=await call('buyer','offers',{listingId:stock.id,requirementId:demand.id,quantity:'30',pricePerUnit:'12'},201);
    await btn(matches,'Explain match').waitFor({state:'hidden'});
    const deal=await call('supplier',path+linked.id+'/accept',{reviewToken:linked.reviewToken},201);
    await reserved(30);await exact(needs,'Outstanding: 20 KG');
    await inventory(stock.id,100,30);
    await call('buyer','deals/'+deal.id+'/cancel',{});
    await reserved(0);await exact(needs,'Outstanding: 50 KG');await btn(matches,'Explain match').waitFor();
    const stream='**/api/v1/live';
    await mine.route(stream,r=>r.abort());
    const failed=mine.waitForEvent('requestfailed',{predicate:r=>r.url().endsWith('/api/v1/live')});
    await mine.evaluate(()=>window.dispatchEvent(new Event('online')));await failed;
    await mine.unroute(stream);
    const ready=mine.waitForResponse(r=>r.url().endsWith('/api/v1/live')&&r.status()===200);
    await mine.evaluate(()=>window.dispatchEvent(new Event('online')));await ready;
    await call('supplier','listings/'+stock.id+'/pause',{});
    await mine.getByText(/paused/i).first().waitFor();await btn(matches,'Explain match').waitFor({state:'hidden'});
    for(const p of [mine,needs,matches])assert.equal(await p.evaluate(()=>performance.getEntriesByType('navigation').length),1);
    await call('buyer','requirements/'+demand.id+'/close',{});
    await needs.getByText('Nickel',{exact:true}).first().waitFor({state:'hidden'});
  });
  await check('publication',async()=>{
    const stock={...listing('Carton'),category:'PAPER'};
    const request={material:'Carton',category:'PAPER',quantity:'25',minimumQuality:'B',unit:'KG',minPrice:'9',maxPrice:'13',location:'Pune'};
    const market=await page('buyer','/marketplace?q=Carton',768);
    await market.getByText('No matching listings found').waitFor();
    const ids=[];
    for(const [actor,kind,fields,prefix] of [['supplier','listing',stock,'lst'],['buyer','requirement',request,'req']]){
      const draft=await call(actor,kind+'s',fields,201);
      const url=kind+'s/'+draft.id;
      const p=await page(actor,'/'+url+'/edit');
      await p.fill('#'+prefix+'-description','Reviewed '+kind);
      await btn(p,'Save changes').click();await p.getByText(/^(Listing|Requirement) updated\.$/).waitFor();
      await btn(p,'Publish '+kind).click();await btn(p,'Publish').click();
      await p.getByRole('region',{name:'Notifications'}).getByText(/^(Listing|Requirement) published\.$/).waitFor();
      const saved=await call(actor,url);
      assert.equal(saved.status,'ACTIVE');assert.equal(saved.description,'Reviewed '+kind);
      ids.push(draft.id);await p.close();
    }
    await market.locator('a[href="/listings/'+ids[0]+'"]').first().waitFor();
    assert.equal(await market.evaluate(()=>performance.getEntriesByType('navigation').length),1);
    const matches=await call('buyer','matches?requirementId='+ids[1]);
    assert.ok(matches.items.some(m=>m.listing.id===ids[0]));
    const dashboard=await page('supplier','/dashboard?view=supplier');
    const inbox=dashboard.locator('a[href="/offers?view=active&direction=received&role=supplier"]').first();
    await inbox.getByText('0',{exact:true}).waitFor();
    const bid=await call('buyer','offers',{listingId:ids[0],requirementId:ids[1],quantity:'25',pricePerUnit:'12'},201);
    await inbox.getByText('1',{exact:true}).waitFor();
    const deal=await call('supplier','offers/'+bid.id+'/accept',{reviewToken:bid.reviewToken},201);
    await inbox.getByText('0',{exact:true}).waitFor();
    await inventory(ids[0],100,25);
    await call('buyer','deals/'+deal.id+'/complete',{});
    await inventory(ids[0],75,0);
    for(const actor of ['buyer','supplier']){
      const summary=(await call(actor,'dashboard'))[actor];
      const stats=sql("select count(*) filter (where status='CONFIRMED'),count(*) filter (where status='COMPLETED') from deals");
      assert.equal(summary.confirmedDeals+'|'+summary.completedDeals,stats);
    }
    assert.equal(+(await call('buyer','requirements/'+ids[1])).outstandingQuantity,0);
  });
  const reuse=selected.filter(k=>['access','paging'].includes(k));
  if(reuse.length)try{await usability({...fixture,mode:reuse.join(',')});}catch(e){errors.push(e.message);}
  if(selected.some(k=>!['account','adminFeedback','sync','publication','access','paging'].includes(k)))await modules(fixture);
  assert.deepEqual(errors,[]);
}
