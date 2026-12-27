import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';

export async function matrix({browser,ui,api,tokens,password,call,listing,supply,publish,offer,accept,inventory,restart}){
  const only=process.argv.find(x=>x.startsWith('--case='))?.slice(7);
  const run=name=>!only||only.split(',').includes(name);
  const open=async(actor,path)=>{
    const context=await browser.newContext();
    await context.addInitScript(token=>{
      if(!sessionStorage.getItem('seed')){
        localStorage.setItem('wastetrade_access_token',token);
        sessionStorage.setItem('seed','1');
      }
    },tokens[actor]);
    const p=await context.newPage();
    p.setDefaultTimeout(12000);
    p.reads=[];
    p.on('request',r=>{if(r.url().startsWith(api+'/api/v1/')&&r.method()==='GET') p.reads.push(r.url().slice(api.length+8));});
    p.on('pageerror',e=>console.error(e.message));
    const stream=p.waitForResponse(r=>r.url()===api+'/api/v1/live' && r.ok());
    await p.goto(ui+path);
    await stream;
    return p;
  };
  const close=async(...pages)=>Promise.all(pages.map(p=>p.context().close()));
  const text=(p,value)=>p.getByText(value,{exact:true}).first();
  const visible=(p,v)=>text(p,v).waitFor();
  const hidden=(p,v)=>text(p,v).waitFor({state:'hidden'});
  const req={...listing('Brass'),minimumQuality:'B',minPrice:'1',maxPrice:'20'};
  delete req.pricePerUnit;
  delete req.quality;
  if(run('stock')){
    const owner=await open('member','/listings');
    const observer=await open('other','/marketplace');
    await wait(500);
    const initial=observer.reads.length;
    const draft=await call('supplier','listings',listing('Bronze'),201);
    await visible(owner,'Bronze');
    await wait(200);
    assert.equal(observer.reads.length,initial);
    const base=api+'/api/v1/listings/'+draft.id;
    const headers={Authorization:'Bearer '+tokens.supplier};
    assert.ok((await fetch(base,{headers,method:'DELETE'})).ok);
    await hidden(owner,'Bronze');
    const unpublished=await call('supplier','listings',listing('Tin'),201);
    await visible(owner,'Tin');
    await call('supplier','listings/'+unpublished.id+'/close',{});
    await call('admin','admin/listings/'+unpublished.id+'/remove',{reason:'Unpublished fixture'});
    await wait(350);
    assert.equal(observer.reads.length,initial);
    const stock=await supply('Steel');
    await visible(observer,'Steel');
    await visible(owner,'Steel');
    await close(owner);
    const editor=await open('member','/listings/'+stock.id+'/edit');
    await editor.fill('#lst-qty','49');
    await call('supplier','listings/'+stock.id,{...listing('Rolled Steel'),revision:stock.revision},200,'PUT');
    await visible(observer,'Rolled Steel');
    await editor.locator('#listing-conflict').waitFor();
    assert.equal(await editor.inputValue('#lst-qty'),'49');
    await close(editor);
    const image=async()=>{
      const data=new FormData();
      const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
      data.append('file',new Blob([png],{type:'image/png'}),'fixture.png');
      const r=await fetch(api+'/api/v1/listings/'+stock.id+'/image',{method:'POST',headers,body:data});
      assert.equal(r.status,200);
    };
    await image();
    const img=observer.locator('img[alt="Rolled Steel"]');
    await img.waitFor();
    const old=await img.getAttribute('src');
    await image();
    await observer.waitForFunction(src=>{const el=document.querySelector('img[alt="Rolled Steel"]');return el&&el.src!==src;},old);
    await observer.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await wait(600);
    assert.equal(observer.reads.filter(x=>x.endsWith('/image')).length,2);
    await call('admin','admin/listings/'+stock.id+'/remove',{reason:'Local matrix'});
    await hidden(observer,'Rolled Steel');
    await close(observer);
    console.log('PASS scoped draft creation/deletion, publish, edit conflict, image replacement, unchanged image, removal');
  }
  if(run('demand')){
    const mine=await open('buyer','/requirements');
    const item=await supply('Brass');
    const r=await publish('buyer','requirements',req);
    await visible(mine,'Brass');
    const editor=await open('buyer','/requirements/'+r.id+'/edit');
    await editor.fill('#req-qty','47');
    await call('buyer','requirements/'+r.id,{...req,quantity:'90'},200,'PUT');
    await visible(mine,'Outstanding: 90 KG');
    await visible(editor,'Requirement changed');
    assert.equal(await editor.inputValue('#req-qty'),'47');
    await close(editor);
    const matches=await open('buyer','/matches?requirementId='+r.id);
    await visible(matches,'Outstanding: 90 KG');
    const make=()=>call('buyer','offers',{listingId:item.id,requirementId:r.id,quantity:'30',pricePerUnit:'12'},201);
    const o=await make();
    await visible(matches,'View pending negotiation 1');
    const deal=await accept(o.id);
    await visible(mine,'Outstanding: 60 KG');
    await hidden(matches,'View pending negotiation 1');
    await call('supplier','deals/'+deal.id+'/complete',{});
    await mine.getByText(/Completed: 30 KG/).first().waitFor();
    await inventory(item.id,70,0);
    await close(matches);
    const other=await supply('Brass');
    const next=await call('buyer','offers',{listingId:other.id,requirementId:r.id,quantity:'20',pricePerUnit:'12'},201);
    const seller=await open('member','/offers/'+next.id);
    await seller.getByRole('button',{name:'Accept offer',exact:true}).click();
    await seller.getByRole('dialog').waitFor();
    await call('buyer','requirements/'+r.id+'/close',{});
    await seller.getByRole('dialog').waitFor({state:'hidden'});
    await hidden(seller,'Accept offer');
    await close(mine,seller);
    console.log('PASS demand editor, selector, coverage, completion and supplier confirmation invalidated on closure');
  }
  if(run('trade')){
    const item=await supply('Nickel');
    const seller=await open('member','/offers');
    const buyer=await open('buyer','/offers');
    const o=await offer('buyer',item.id,10);
    await visible(seller,'Nickel');
    const next=await call('supplier','offers/'+o.id+'/counter',{quantity:'9',pricePerUnit:'13'},201);
    await visible(buyer,'Nickel');
    await call('buyer','offers/'+next.id+'/reject',{});
    await hidden(buyer,'Nickel');
    const last=await offer('buyer',item.id,10);
    await visible(seller,'Nickel');
    await call('buyer','offers/'+last.id+'/withdraw',{});
    await hidden(seller,'Nickel');
    await close(seller,buyer);
    const deals=await open('buyer','/deals');
    await wait(350);
    const deal=await accept((await offer('buyer',item.id,10)).id);
    await visible(deals,'Nickel');
    await call('supplier','deals/'+deal.id+'/complete',{});
    await deals.getByText(/Completed/i).first().waitFor();
    await close(deals);
    console.log('PASS offer inbox, counter, reject, withdraw and deals list');
  }
  if(run('profile')){
    const user=await call('member','users/me');
    const profile=await open('member','/profile');
    const detail=await open('buyer','/businesses/'+user.businessId);
    await profile.fill('#biz-name','Draft name');
    await call('supplier','businesses/'+user.businessId,{name:'New supplier',address:'1 Test Road',city:'Mumbai',state:'MH',postalCode:'400001'},200,'PUT');
    await visible(detail,'New supplier');
    await profile.getByText(/Business details changed/).waitFor();
    assert.equal(await profile.inputValue('#biz-name'),'Draft name');
    await call('member','users/me',{name:'Updated Member'},200,'PUT');
    await profile.waitForFunction(()=>document.querySelector('#profile-name')?.value==='Updated Member');
    await profile.fill('#profile-name','Working name');
    await call('member','users/me',{name:'Another change'},200,'PUT');
    await visible(profile,'Review my name');
    assert.equal(await profile.inputValue('#profile-name'),'Working name');
    await close(detail);
    await call('admin','admin/users/'+user.id,{status:'DISABLED'},200,'PATCH');
    await profile.waitForURL('**/login*');
    assert.equal(await profile.evaluate(()=>localStorage.getItem('wastetrade_access_token')),null);
    await close(profile);
    await call('admin','admin/users/'+user.id,{status:'ACTIVE'},200,'PATCH');
    console.log('PASS business, profile draft, header and session revocation');
  }
  if(run('routes')){
    const listing=await supply('Cobalt');
    const page=await open('other','/marketplace');
    await visible(page,'Cobalt');
    for(let i=0;i<10;i++){
      await page.locator('a[href="/listings/'+listing.id+'"]').first().click();
      await visible(page,'Express interest');
      await page.goBack();
      await visible(page,'Cobalt');
    }
    assert.equal(page.reads.filter(x=>x==='live').length,1);
    const reads=page.reads.filter(x=>x.startsWith('marketplace')).length;
    await call('supplier','listings/'+listing.id+'/pause',{});
    await hidden(page,'Cobalt');
    await wait(250);
    assert.equal(page.reads.filter(x=>x.startsWith('marketplace')).length,reads+1);
    assert.equal(await page.evaluate(()=>performance.getEntriesByType('navigation').length),1);
    await close(page);
    console.log('PASS 20 SPA route changes, single subscription and one follow-up read');
  }
  if(run('eligibility')){
    const item=await supply('Palladium');
    const selected=await offer('buyer',item.id,20);
    const offers=await open('supplier','/offers');
    await visible(offers,'Palladium');
    const unrelated=await open('other','/offers');
    await wait(450);
    const initial=unrelated.reads.length;
    await call('supplier','listings/'+item.id+'/pause',{});
    await hidden(offers,'Palladium');
    await call('supplier','listings/'+item.id+'/resume',{});
    await visible(offers,'Palladium');
    await call('buyer','offers/'+selected.id+'/withdraw',{});
    await hidden(offers,'Palladium');
    await wait(300);
    assert.equal(unrelated.reads.length,initial);
    await close(offers,unrelated);
    console.log('PASS pending eligibility recovery and unrelated offer observer silence');
  }
  if(run('admin')){
    const admin=await open('admin','/admin');
    await admin.getByRole('tab',{name:/listings/i}).click();
    const stock=await supply('Titanium');
    await admin.getByRole('cell',{name:/Titanium/}).first().waitFor();
    const observer=await open('buyer','/listings/'+stock.id+'?offer=1');
    await observer.fill('#offer-quantity','44');
    await call('admin','admin/listings/'+stock.id+'/remove',{reason:'Stale view'});
    await visible(admin,'REMOVED');
    await visible(observer,'Listing unavailable');
    assert.ok(await observer.getByRole('button',{name:'Send offer'}).isDisabled());
    assert.equal(await observer.inputValue('#offer-quantity'),'44');
    await close(observer,admin);
    console.log('PASS live admin list and removed detail action lock');
  }
  if(run('races')){
    const item=await supply('Iridium');
    const inventoryPage=await open('supplier','/listings');
    await visible(inventoryPage,'Iridium');
    let held, release;
    const delayed=new Promise(resolve=>held=resolve);
    const gate=new Promise(resolve=>release=resolve);
    await inventoryPage.route('**/listings/mine?*',async route=>{
      const response=await route.fetch();
      held();
      await gate;
      await route.fulfill({response});
    },{times:1});
    const initial=inventoryPage.reads.length;
    await inventoryPage.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await delayed;
    const paused=inventoryPage.waitForResponse(r=>r.url().endsWith('/pause'));
    await inventoryPage.getByRole('button',{name:'Pause',exact:true}).first().click();
    await paused;
    release();
    await inventoryPage.getByRole('button',{name:'Resume',exact:true}).first().waitFor();
    await wait(250);
    const relevant=inventoryPage.reads.slice(initial).filter(x=>x.startsWith('listings/mine'));
    assert.equal(relevant.length,2);
    await close(inventoryPage);
    await call('supplier','listings/'+item.id+'/resume',{});
    const buyer=await open('buyer','/listings/'+item.id+'?offer=1');
    await buyer.fill('#offer-quantity','38');
    await buyer.route('**/listings/'+item.id,route=>route.fulfill({status:403,json:{message:'Unavailable'}}),{times:1});
    await buyer.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await visible(buyer,'Listing unavailable');
    assert.ok(await buyer.getByRole('button',{name:'Send offer'}).isDisabled());
    await buyer.getByRole('button',{name:'Retry'}).click();
    await visible(buyer,'Iridium');
    assert.equal(await buyer.inputValue('#offer-quantity'),'38');
    await close(buyer);
    console.log('PASS local mutation during older read, single trailing read, stale 403 and retry');
  }
  if(run('closed')){
    const item=await supply('Titanium');
    const deal=await accept((await offer('buyer',item.id,20)).id);
    await call('supplier','listings/'+item.id+'/close',{});
    const page=await open('buyer','/deals/'+deal.id);
    await visible(page,'CLOSED');
    await call('admin','admin/listings/'+item.id+'/remove',{reason:'Closed history'});
    await visible(page,'REMOVED');
    await close(page);
    console.log('PASS removal of previously traded closed supply updates buyer history');
  }
  if(run('confirmation')){
    const item=await supply('Silver');
    const pending=await offer('buyer',item.id,10);
    const page=await open('member','/offers/'+pending.id);
    const acceptButton=page.getByRole('button',{name:'Accept offer',exact:true});
    await acceptButton.click();
    await page.getByRole('dialog').waitFor();
    await accept((await offer('other',item.id,20)).id);
    await page.getByRole('dialog').waitFor({state:'hidden'});
    await acceptButton.waitFor();
    await inventory(item.id,100,20);
    await close(page);
    console.log('PASS changed available stock invalidates confirmation even with sufficient stock');
  }
  if(run('session')){
    const page=await open('admin','/admin');
    const user=await call('admin','users/me');
    await page.route('**/api/v1/live',route=>route.abort());
    await page.evaluate(()=>window.dispatchEvent(new Event('online')));
    await page.getByText(/Reconnecting/).waitFor();
    await wait(500);
    const before=page.reads.filter(x=>x==='users/me').length;
    await call('admin','users/me',{name:'Admin Update'},200,'PUT');
    await page.waitForFunction(n=>document.body.innerText.includes(n),'Admin Update',{timeout:9000});
    await wait(550);
    assert.equal(page.reads.filter(x=>x==='users/me').length,before+1);
    await page.unroute('**/api/v1/live');
    await page.evaluate(()=>window.dispatchEvent(new Event('online')));
    await page.getByText(/Reconnecting/).waitFor({state:'hidden'});
    await wait(600);
    const count=page.reads.length;
    await wait(5100);
    assert.equal(page.reads.length,count);
    assert.equal(user.role,'ADMIN');
    await close(page);
    console.log('PASS multi-query fallback header revision and no polling after reconnect');
  }
  if(run('disconnect')){
    const item=await supply('Aluminium');
    const pages=await Promise.all(['buyer','other','supplier'].map(a=>open(a,'/marketplace')));
    await close(...pages);
    await call('supplier','listings/'+item.id+'/pause',{});
    await wait(11500);
    await call('supplier','listings/'+item.id+'/resume',{});
    console.log('PASS disconnected writers, heartbeat and subsequent API read/write');
  }
  if(run('recovery')){
    const page=await open('other','/marketplace');
    await wait(500);
    const visibility=hidden=>page.evaluate(value=>{
      Object.defineProperty(document,'hidden',{configurable:true,value});
      document.dispatchEvent(new Event('visibilitychange'));
    },hidden);
    await visibility(true);
    const before=page.reads.length, t=Date.now();
    const item=await supply('Magnesium');
    await wait(4800);
    assert.equal(page.reads.length,before);
    const resume=Date.now();
    await visibility(false);
    await visible(page,'Magnesium');
    assert.ok(Date.now()-resume<5000);
    console.log('PASS hidden duration and resume ms',resume-t,Date.now()-resume);
    const get=()=>page.reads.filter(x=>x.startsWith('marketplace')).length;
    const previous=get();
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await page.waitForResponse(r=>r.url().includes('/api/v1/marketplace'));
    assert.equal(get(),previous+1);
    await restart(15000);
    const start=Date.now();
    await call('supplier','listings/'+item.id+'/close',{});
    await hidden(page,'Magnesium');
    console.log('restart reconciliation ms',Date.now()-start);
    assert.ok(Date.now()-start<=5000);
    await close(page);
    tokens.buyer=(await call('buyer','auth/login',{email:'buyer@example.org',password})).accessToken;
    const short=await open('buyer','/marketplace');
    await short.waitForURL('**/login*',{timeout:24000});
    await close(short);
    console.log('PASS focus, restart and real JWT expiry');
  }
}
