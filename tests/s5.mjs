// Run with node tests/stage1.mjs --ai6 --only=s5. All accounts and providers are local fixtures.
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';

export async function verify({browser,ui,call,listing,tokens,publish,sql,password,inventory,offer,mode,setTime}) {
  const errors=[], selected=mode?.split(',').filter(Boolean);
  const button=(p,name)=>p.getByRole('button',{name,exact:true});
  const link=(p,name)=>p.getByRole('link',{name,exact:true});
  const dialog=(p,name)=>p.getByRole('dialog',{name,exact:true});
  const url=(p,path)=>p.locator('a[href="'+path+'"]').first();
  const group=async(name,run)=>{
    if (selected?.length && !selected.includes(name))return;
    try {await run();console.log('PASS S5',name);}
    catch(e) {
      console.error(name,e.stack);
      errors.push(name);
      for (const context of browser.contexts()) for (const p of context.pages()) {
        console.error(p.url(),(await p.locator('body').innerText().catch(()=>'' )).slice(0,620));
      }
    } finally {for(const c of browser.contexts())await c.close();}
  };
  async function open(actor,path,width=1280,height=760,poll=false) {
    const p=await browser.newPage({viewport:{width,height}});
    p.setDefaultTimeout(10500);
    p.on('pageerror',err=>errors.push(err.message));
    p.calls=[];
    p.on('request',r=>p.calls.push(new URL(r.url()).pathname));
    if(poll)await p.route('**/api/v1/live',r=>r.abort());
    if(actor)await p.addInitScript(t=>localStorage.setItem('wastetrade_access_token',t),tokens[actor]);
    await p.goto(ui+path);
    return p;
  }
  async function fit(p) {
    const overflow=await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('main,dialog[open]')]
      .filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>[el.tagName,el.scrollWidth,el.clientWidth]));
    assert.deepEqual(overflow,[]);
    assert.equal(await p.locator('a button,button a,button button').count(),0);
  }
  async function keys(p,box){
    await box.waitFor();
    for(const key of ['Shift+Tab','Tab','Tab','Tab','Tab','Tab']){
      await p.keyboard.press(key);
      assert.ok(await box.evaluate(el=>el.contains(document.activeElement)),key+' left dialog');
    }
    await p.keyboard.press('Escape');
    await box.waitFor({state:'hidden'});
  }
  assert.equal(sql("select count(*) from flyway_schema_history where success and version='5'"),'1');
  for (const name of ['mixed','off','client']) {
    if (mode!==name) continue;
    await group(name,async()=>{
      const row=await publish('supplier','listings',listing('Manual copper'));
      const p=await open('buyer','/marketplace?q=Manual&windowFrom=2028-02-01&sort=deadline',390);
      await p.getByText(/Calendar filters are unavailable/).waitFor();
      await button(p,'View notes').click();
      const box=dialog(p,'View Notes · Manual copper');
      await box.getByText('Stage one fixture',{exact:true}).waitFor();
      if(name==='off'){
        assert.equal(await button(box,'Translate').count()+await button(box,'Listen').count(),0);
        assert.equal(await button(p,'Search with AI').count(),0);
        assert.equal(await button(p,'AI Assistant').count(),1);
        assert.equal(await button(p,'Start session').count(),0);
      }
      await p.keyboard.press('Escape');
      await button(p,'Filters').click();
      assert.equal(await p.locator('[name="windowFrom"],[name="endsWithinDays"],option[value="deadline"]').count(),0);
      await p.keyboard.press('Escape');
      await url(p,'/listings/'+row.id).click();
      await p.waitForURL('**/listings/'+row.id);
      assert.ok(!p.calls.includes('/api/v1/live/calendar'));
      assert.equal(p.calls.includes('/api/v1/live'),name==='mixed');
      if(name==='off'){
        await p.goto(ui+'/requirements/new');
        for(const [key,value] of Object.entries({material:'Manual need',qty:'6','min-price':'5','max-price':'12',location:'Pune'}))
          await p.fill('#req-'+key,value);
        await button(p,'Save draft').click();
        await p.waitForURL('**/edit');
        assert.equal(sql("select count(*) from requirements where material='Manual need' and status='DRAFT'"),'1');
        assert.deepEqual(p.calls.filter(x=>x.startsWith('/api/v1/ai/')&&!x.endsWith('capabilities')),[]);
      }
      if(name==='mixed'){
        await p.goto(ui+'/profile?diagnostics');
        await p.getByText(/Live updates enabled · Date rules off/).waitFor();
        await p.waitForURL('**/login*',{timeout:26000});
        assert.equal(await p.evaluate(()=>localStorage.getItem('wastetrade_access_token')),null);
      }
    });
    assert.deepEqual(errors,[]);
    return;
  }
  setTime('2028-02-28T10:00:00Z');
  await group('boundary',async()=>{
    setTime('2028-02-28T18:29:59.999Z');
    const p=await open('buyer','/marketplace');
    await p.locator('main').waitFor();
    await p.waitForTimeout(1200);
    assert.equal(p.calls.filter(x=>x==='/api/v1/live/calendar').length,1);
    setTime('2028-02-28T10:00:00Z');
  });
  await group('access',async()=>{
    const p=await open(null,'/login',768,640);
    await p.fill('#login-email','supplier@example.org');
    await p.fill('#login-password',password);
    await button(p,'Sign in').click();
    await p.locator('main').waitFor();
    const menu=button(p,'Open navigation menu');
    await menu.click();
    const drawer=dialog(p,'Navigation menu');
    await keys(p,drawer);
    assert.ok(await menu.evaluate(e=>e===document.activeElement));
    await menu.click();
    await link(drawer,'Profile').click();
    await p.waitForURL('**/profile');
    await p.getByLabel('Interface language').waitFor();
    assert.equal(await p.getByText('Local update settings').count(),0);
    await p.goto(ui+'/profile?diagnostics');
    await p.getByText(/Live updates enabled · Date rules enforced · Calendar filters enabled/).waitFor();
    assert.ok(p.calls.includes('/api/v1/live'));
    await fit(p);
    await p.setViewportSize({width:1280,height:620});
    await link(p,'Dashboard').click();
    await p.getByRole('tab',{name:'Supplier view'}).press('ArrowRight');
    await p.waitForURL('**/dashboard?view=buyer');
    await link(p,'Create requirement').first().click();
    await p.fill('#req-material','Protected input');
    await link(p,'Back to requirements').click();
    await keys(p,dialog(p,'Leave with unsaved changes?'));
    assert.equal(await p.inputValue('#req-material'),'Protected input');
    await link(p,'Back to requirements').click();
    await button(p,'Discard & leave').click();
    await button(p,'Upcoming').click();
    await button(p,'Filters').click();
    await p.locator('dialog [name=windowFrom]').fill('2028-02-28');
    await button(p,'Apply filters').click();
    await p.waitForURL(u=>u.searchParams.get('view')==='upcoming'&&u.searchParams.has('windowFrom'));
    await fit(p);
    assert.ok(!p.calls.includes('/api/v1/live/calendar'));
  });

  await group('session',async()=>{
    const member=await call('member','users/me');
    for(const polling of [false,true]){
      const p=await open(polling?'supplier':'member','/requirements/new',1280,760,polling);
      await p.fill('#req-material','Keep my edit');
      const name=polling?'Supplier refreshed via polling':'Supplier refreshed via stream';
      await call('supplier','businesses/'+member.businessId,{name,address:'1 Test Road',city:'Mumbai',state:'MH',postalCode:'400001'},200,'PUT');
      await p.locator('header a[href="/profile"]').getByText(name,{exact:true}).waitFor();
      assert.equal(await p.inputValue('#req-material'),'Keep my edit');
      assert.equal(p.calls.includes('/api/v1/live/calendar'),false);
      assert.equal(await p.evaluate(()=>performance.getEntriesByType('navigation').length),1);
      await link(p,'Back to requirements').click();
      await button(p,'Discard & leave').click();
      await p.waitForURL('**/requirements');
      await p.close();
    }
  });
  for(const polling of [false,true])await group(polling?'poll':'sse',async()=>{
    const name=polling?'Tin wire':'Copper wire';
    const stock=await publish('supplier','listings',{...listing(name),description:'Initial notes'});
    const path='listings/'+stock.id;
    const route='/marketplace?q='+encodeURIComponent(name)+'&category=METAL&sort=oldest';
    const buyer=await open('buyer',route,polling?768:390,610,polling);
    const editor=await open('member','/'+path+'/edit',1150,630,polling);
    await editor.fill('#lst-description','Local unsaved notes');
    await editor.locator('#lst-description').focus();
    await editor.getByText('Private recovery copy saved for 24 hours.').waitFor();
    await editor.evaluate(()=>window.scrollTo(0,220));
    const scroll=await editor.evaluate(()=>scrollY);
    assert.ok(scroll>0);
    const search=buyer.getByRole('searchbox',{name:'Search materials'});
    await search.fill('Next unsent keyword');
    await button(buyer,'View notes').click();
    const box=dialog(buyer,'View Notes · '+name);
    await box.getByText('Initial notes',{exact:true}).waitFor();
    if (!polling) {
      await box.getByLabel('Translate to').selectOption('hi-IN');
      await button(box,'Translate').click();
      await button(box,'Show original').waitFor();
      await box.evaluate(el=>document.body.style.zoom='200%');
      await fit(buyer);
      const tree=await box.ariaSnapshot();
      assert.match(tree,/dialog "View Notes · Copper wire"/);
      assert.match(tree,/region "Saved notes"/);
      assert.match(tree,/button "Show original"/);
      assert.ok(await box.getByRole('status').getByText('Translation ready').count() || (await box.getByRole('status').textContent()).includes('Translation ready'));
      assert.ok(await box.locator('button:visible,select:visible').evaluateAll(els=>els.every(el=>el.getBoundingClientRect().height>=44)));
      const contrast=await box.evaluate(el=>{
        const luminance=selector=>{
          const sample=document.createElement('div');
          sample.className=selector;
          el.append(sample);
          const color=getComputedStyle(sample).color;
          sample.remove();
          const values=color.match(/[0-9]+/g).map(n=>Number(n)/255).map(c=>c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4);
          return 1.05/(0.05+values[0]*0.2126+values[1]*0.7152+values[2]*0.0722);
        };
        return ['text-secondary','text-ink','text-forest'].map(luminance);
      });
      assert.ok(contrast.every(r=>r>=4.5),String(contrast));
      await box.evaluate(el=>document.body.style.zoom='');
    }
    const before=buyer.url();
    await buyer.evaluate(()=>{window.keptDialog=document.querySelector('dialog[open]');});
    const marker=buyer.calls.length;
    const fresh=await call('supplier',path,{...listing(name,'87'),description:'Updated by supplier',revision:stock.revision},200,'PUT');
    await box.getByText('Updated by supplier',{exact:true}).waitFor();
    await editor.locator('#listing-conflict').waitFor();
    assert.ok(await box.evaluate(el=>el===window.keptDialog));
    assert.equal(await button(box,'Show original').count(),0);
    assert.equal(await search.inputValue(),'Next unsent keyword');
    assert.equal(buyer.url(),before);
    assert.equal(await editor.inputValue('#lst-description'),'Local unsaved notes');
    assert.equal(await editor.evaluate(()=>document.activeElement.id),'lst-description');
    assert.ok(Math.abs(await editor.evaluate(()=>scrollY)-scroll)<4,'editor scroll moved');
    assert.ok(await editor.evaluate(()=>performance.getEntriesByType('navigation').length===1));
    assert.ok(buyer.calls.slice(marker).includes('/api/v1/marketplace'));
    if(!polling)assert.equal(buyer.calls.slice(marker).filter(x=>x==='/api/v1/marketplace').length,1);
    assert.equal((await call('member','editor-recovery/listing/'+stock.id)).copy.stale,true);
    await inventory(stock.id,87,0);
    await keys(buyer,box);
    await fit(buyer);
    await call('buyer',path,{...listing(name),revision:fresh.revision},403,'PUT');
    await call('buyer','editor-recovery/listing/'+stock.id,undefined,403);
    await call('supplier',path+'/pause',{});
    await buyer.getByText('No matching listings found').waitFor();
    assert.equal(await search.inputValue(),'Next unsent keyword');
    assert.equal(buyer.url(),before);
    if (polling)assert.ok(buyer.calls.filter(x=>x==='/api/v1/live').length>1);
  });

  await group('trade',async()=>{
    const item=await publish('other','listings',listing('Brass cable'));
    const owner=await open('other','/dashboard?view=supplier',1280);
    const inbox='/offers?view=active&direction=received&role=supplier';
    const kg='/listings?scope=available&unit=KG';
    await url(owner,kg).getByText('100 KG',{exact:true}).waitFor();
    const incoming=await offer('buyer',item.id,30);
    const pending="select count(*) from offers where listing_id='"+item.id+"' and status='PENDING'";
    const count=Number(sql(pending));
    assert.equal(count,1);
    await url(owner,inbox).getByText(String(count),{exact:true}).waitFor();
    const dash=async()=>(await call('other','dashboard')).supplier;
    const list=async()=>await call('other','offers?direction=received&role=supplier&actionable=true');
    assert.equal((await dash()).receivedPendingOffers,count);
    assert.equal((await list()).totalElements,count);
    await call('supplier','offers/'+incoming.id,undefined,403);
    await url(owner,inbox).click();
    await link(owner,'Respond').click();
    await owner.waitForURL('**/offers/'+incoming.id);
    const accept=button(owner,'Accept offer');
    await accept.click();
    const modal=dialog(owner,'Accept offer and create deal');
    await keys(owner,modal);
    assert.ok(await accept.evaluate(e=>e===document.activeElement));
    assert.equal(sql(pending),'1');
    await accept.click();
    await button(modal,'Accept & reserve').press('Enter');
    await owner.waitForURL(/\/deals\/[a-f0-9-]+$/);
    const id=new URL(owner.url()).pathname.split('/').at(-1);
    assert.equal(sql("select status from deals where offer_id='"+incoming.id+"' and id='"+id+"'"),'CONFIRMED');
    assert.equal(sql(pending),'0');
    assert.equal((await list()).totalElements,0);
    await inventory(item.id,100,30,'other');
    const actual=await dash();
    assert.deepEqual([actual.receivedPendingOffers,actual.confirmedDeals,+actual.availableQuantityByUnit[0].availableQuantity],[0,1,70]);
    await link(owner,'Dashboard').click();
    await url(owner,kg).getByText('70 KG',{exact:true}).waitFor();
    await url(owner,'/deals?status=CONFIRMED&role=supplier').click();
    await link(owner,'View deal').click();
    await owner.waitForURL('**/deals/'+id);
    await link(owner,'Back to Deals').click();
    await owner.waitForURL('**/deals?status=CONFIRMED&role=supplier');
    await call('buyer','deals/'+id+'/cancel',{});
    await link(owner,'View deal').waitFor({state:'hidden'});
    await inventory(item.id,100,0,'other');
    assert.equal((await dash()).cancelledDeals,1);
    await fit(owner);
  });
  await group('paging',async()=>{
    let last;
    for(let i=1;i<=13;i++)last=await publish('supplier','listings',listing('Bale '+i));
    const p=await open('buyer','/marketplace?q=Bale&sort=oldest',768,510);
    await button(p,'Next').click();
    await p.waitForURL(u=>u.searchParams.get('page')==='1');
    await p.getByText('Bale 13',{exact:true}).waitFor();
    await button(p,'Filters').click();
    const filters=dialog(p,'Filters');
    await filters.locator('[name=city]').fill('Unapplied town');
    const before=p.url();
    await call('supplier','listings/'+last.id,{...listing('Bale 13','73'),revision:last.revision},200,'PUT');
    await p.getByText('73 KG available').waitFor();
    assert.equal(await filters.locator('[name=city]').inputValue(),'Unapplied town');
    assert.equal(p.url(),before);
    await keys(p,filters);
    const admin=await open('admin','/admin',1280,540);
    await admin.getByRole('tab',{name:/users/i}).press('ArrowRight');
    // Earlier admin scenarios may already have removed a different listing.
    const removed=()=>sql("select id from listings where status='REMOVED' order by id");
    const beforeCancel=removed();
    const remove=button(admin,'Remove').first();
    await remove.click();
    await keys(admin,dialog(admin,'Remove listing from discovery'));
    assert.ok(await remove.evaluate(el=>el===document.activeElement));
    assert.equal(removed(),beforeCancel);
    await p.goto(ui+'/offers');
    await p.getByRole('tab',{name:'All',exact:true}).press('End');
    await p.waitForURL(u=>u.searchParams.get('direction')==='sent');
  });
  await group('calendar',async()=>{
    const material='Recycled '+'Z'.repeat(82);
    const item=await publish('supplier','listings',{...listing(material),availableFrom:'2028-02-29',availableUntil:'2028-02-29'});
    const market=await open('buyer','/marketplace?q=Recycled',360,540);
    const p=await open('supplier','/requirements/new',820,620);
    await p.fill('#ai-notes-REQUIREMENT','Keep these private notes');
    await p.fill('#req-material','Unsaved material');
    await p.getByText('Private recovery copy saved for 24 hours.').waitFor();
    await market.getByText('No matching listings found').waitFor();
    const change=async day=>{
      setTime(day+'T10:00:00Z');
      await Promise.all([market,p].map(page=>page.evaluate(()=>window.dispatchEvent(new Event('focus')))));
    };
    setTime('2028-02-28T18:29:57Z');
    const sync=market.waitForResponse(r=>r.headers()['x-market-clock']?.split('|')[1]==='2028-02-28');
    await market.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await sync;
    const probe=market.waitForResponse(r=>r.url().endsWith('/live/calendar?clockOnly=true')&&r.request().method()==='GET');
    setTime('2028-02-29T10:00:00Z');
    assert.equal((await probe).status(),204);
    assert.equal(await market.locator('aside[aria-label="Market updates"]').count(),0);
    await url(market,'/listings/'+item.id).waitFor();
    await fit(market);
    await button(market,'View notes').click();
    await market.getByText('Stage one fixture',{exact:true}).waitFor();
    await fit(market);
    await market.keyboard.press('Escape');
    await change('2028-03-01');
    await market.getByText('No matching listings found').waitFor();
    assert.equal(await p.inputValue('#ai-notes-REQUIREMENT'),'Keep these private notes');
    assert.equal(await p.inputValue('#req-material'),'Unsaved material');
    assert.equal(sql("select status from listings where id='"+item.id+"'"),'ACTIVE');
    assert.equal((await call('buyer','marketplace?q=Recycled')).totalElements,0);
    await fit(p);
  });
  assert.deepEqual(errors,[]);
}
