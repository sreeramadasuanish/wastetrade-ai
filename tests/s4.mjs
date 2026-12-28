// node tests/stage1.mjs --ai6 --only=s4. Local accounts and loopback services only.
import assert from 'node:assert/strict';

export async function verify(fixture) {
  const {browser,ui,call,tokens,publish,listing,sql,inventory}=fixture;
  const failures=[];
  const button=(p,name)=>p.getByRole('button',{name,exact:true});
  const dashboard=p=>p.locator('a[href="/dashboard"]').first().evaluate(e=>e.click());
  const leave=async(p,save=true)=>{
    await dashboard(p);
    await button(p,save?'Save draft & leave':'Discard & leave').click();
    await p.waitForURL('**/dashboard');
  };
  const synced=p=>p.getByText('Private recovery copy saved for 24 hours.').waitFor();
  const resume=async p=>{
    await button(p,'Resume draft').click();
    await button(p,'Resume draft').waitFor({state:'hidden'});
  };
  const path='editor-recovery/listing/new';
  const get=async(actor='supplier',key=path)=>(await call(actor,key)).copy;
  async function page(actor,route,width=1180) {
    const p=await browser.newPage({viewport:{width,height:720}});
    p.setDefaultTimeout(7000);
    p.on('pageerror',e=>failures.push(e.message));
    p.on('response',r=>{if(r.status()>=500)console.log('HTTP',r.status(),r.url())});
    await p.addInitScript(t=>{if(!localStorage.getItem('wastetrade_access_token'))localStorage.setItem('wastetrade_access_token',t);},tokens[actor]);
    await p.goto(ui+route);
    await p.locator('main').waitFor();
    return p;
  }
  async function check(name,run){
    if(process.env.S4_CASES && !process.env.S4_CASES.split(',').includes(name))return;
    try {await run();console.log('PASS S4',name);}
    catch(e){
      failures.push(name);
      console.error(name,e.stack);
      for(const c of browser.contexts())for(const p of c.pages())
        console.error(p.url(),(await p.locator('body').innerText().catch(()=>'' )).slice(0,850));
    }finally{for(const c of browser.contexts())await c.close();}
  }
  await check('interruption',async()=>{
    const p=await page('supplier','/listings/new',375);
    await p.fill('#lst-material','Unfinished');
    await p.fill('#ai-notes-LISTING','Private input');
    await synced(p);
    assert.equal(await get('member'),null);
    assert.equal(await get('buyer'),null);
    assert.equal((await get()).content.notes,'Private input');
    await p.reload();
    await resume(p);
    assert.equal(await p.inputValue('#lst-material'),'Unfinished');
    assert.equal(await p.inputValue('#ai-notes-LISTING'),'Private input');
    await dashboard(p);
    const prompt=p.getByRole('dialog',{name:/unsaved/});
    await prompt.waitFor();
    await p.keyboard.press('Shift+Tab');
    assert.equal(await p.evaluate(()=>document.activeElement.textContent),'Discard & leave');
    await p.keyboard.press('Escape');
    await prompt.waitFor({state:'hidden'});
    assert.equal(await p.inputValue('#lst-material'),'Unfinished');
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await leave(p);
    assert.equal(sql("select count(*) from listings where material='Unfinished'"),'0');
    await p.goto(ui+'/listings/new');
    await button(p,'Start fresh').click();
    await p.fill('#lst-material','Discard this');
    await leave(p,false);
    assert.equal(await get(),null);
  });
  await check('retry',async()=>{
    const p=await page('buyer','/requirements/new');
    for(const [key,value] of Object.entries({material:'Recovered wire',qty:'11','min-price':'4','max-price':'7',location:'Pune'}))
      await p.fill('#req-'+key,value);
    await p.fill('#ai-notes-REQUIREMENT','Private buyer notes');
    const requests=[];
    await p.route('**/api/v1/requirements?*',async r=>{
      if(r.request().method()!=='POST')return r.continue();
      requests.push(r.request().url());
      if(requests.length===1)return r.fulfill({status:409,json:{message:'Simulated save failure'}});
      if(requests.length===2){const response=await r.fetch();assert.equal(response.status(),201);return r.abort();}
      return r.continue();
    });
    await dashboard(p);
    await button(p,'Save draft & leave').click();
    await p.getByText('Simulated save failure',{exact:true}).first().waitFor();
    assert.ok(p.url().endsWith('/requirements/new'));
    assert.equal(await p.inputValue('#req-material'),'Recovered wire');
    await button(p,'Save draft & leave').click();
    await p.waitForURL('**/dashboard');
    assert.equal(requests.length,3);
    assert.equal(new Set(requests).size,1);
    assert.equal(sql("select count(*) from requirements where material='Recovered wire' and status='DRAFT'"),'1');
    const id=sql("select id from requirements where material='Recovered wire'");
    assert.equal(await get('buyer','editor-recovery/requirement/new'),null);
    await p.goto(ui+'/requirements/'+id+'/edit');
    await resume(p);
    assert.equal(await p.inputValue('#ai-notes-REQUIREMENT'),'Private buyer notes');
    await p.fill('#ai-notes-REQUIREMENT','');
    await p.fill('#req-qty','13');
    await leave(p);
    const updated=await call('buyer','requirements/'+id);
    assert.equal(+updated.quantity,13);
    assert.equal(updated.description,null);
    assert.equal(await get('buyer','editor-recovery/requirement/'+id),null);
  });
  await check('tabs',async()=>{
    const stock=await publish('supplier','listings',listing('Live copper'));
    const route='/listings/'+stock.id+'/edit',key='editor-recovery/listing/'+stock.id;
    const p=await page('supplier',route);
    await p.fill('#lst-qty','900');
    await leave(p);
    await inventory(stock.id,100,0);
    await call('other',key,undefined,403);
    assert.equal(await get('member',key),null);
    const a=await page('supplier',route),b=await page('supplier',route);
    for(const t of [a,b])await resume(t);
    await a.fill('#lst-qty','450');
    await synced(a);
    await b.fill('#lst-qty','300');
    await b.getByText(/working copy changed or expired/).first().waitFor();
    assert.equal((await get('supplier',key)).content.fields.quantity,'450');
    await leave(b,false);
    assert.equal((await get('supplier',key)).content.fields.quantity,'450');
    await call('member','listings/'+stock.id,{...listing('Live copper','89'),revision:stock.revision},200,'PUT');
    await p.goto(ui+route);
    await button(p,'Resume draft').waitFor();
    assert.ok(await button(p,'Resume draft').isDisabled());
    await button(p,'Start fresh').click();
    await p.waitForFunction(()=>!document.querySelector('#lst-qty').matches(':disabled'));
    assert.equal(+await p.inputValue('#lst-qty'),89);
    await inventory(stock.id,89,0);
  });
  await check('sessions',async()=>{
    const p=await page('other','/listings/new');
    await p.fill('#lst-material','Private work');
    await synced(p);
    await p.evaluate(token=>{
      localStorage.setItem('wastetrade_access_token',token);
      window.dispatchEvent(new StorageEvent('storage',{key:'wastetrade_access_token',newValue:token}));
    },tokens.member);
    await p.waitForFunction(()=>!document.querySelector('#lst-material')?.value);
    await p.goto(ui+'/listings/new');
    await p.fill('#lst-material','Member work');
    await synced(p);
    assert.equal((await get('other')).content.fields.material,'Private work');
    assert.equal((await get('member')).content.fields.material,'Member work');
    await p.route('**/api/v1/editor-recovery/**',r=>r.fulfill({status:401,json:{message:'Expired'}}));
    await p.fill('#lst-material','Expired session');
    await p.waitForURL('**/login*');
    assert.equal(await p.locator('#lst-material').count(),0);
    const copy=await get('member');
    sql("update editor_recovery set expires_at=now()-interval '1 second' where version='"+copy.version+"'");
    assert.equal(await get('member'),null);
    const q=await page('other','/listings/new');
    await resume(q);
    await button(q,'Sign out').first().click();
    await button(q,'Discard & leave').click();
    await q.waitForURL('**/login*');
    assert.equal(sql("select count(*) from offers"),'0');
  });
  await check('guards',async()=>{
    process.env.S1_CASES='listings,requirements,offers,availability';
    await (await import('./s1.mjs')).verify(fixture);
  });
  await check('document',async()=>{
    const {pdf}=await import('./ai3.mjs');
    const p=await page('supplier','/listings/new?document=1');
    const panel=p.getByRole('region',{name:'Document import'});
    await panel.getByLabel('Material PDF').setInputFiles({
      name:'private-original.pdf',mimeType:'application/pdf',buffer:pdf(['Copper 12 KG Pune','Second line'])});
    await button(panel,'Extract materials').click();
    await panel.getByLabel('Select row 1').check({timeout:18000});
    const field=panel.locator('input[name=material]').first();
    await field.fill('Document-only correction',{timeout:18000});
    await panel.getByLabel('Select row 1').uncheck();
    await dashboard(p);
    await button(p,'Continue editing').waitFor();
    assert.equal(await button(p,'Save draft & leave').count(),0);
    await button(p,'Continue editing').click();
    await panel.getByLabel('Select row 1').check();
    assert.equal(await field.inputValue(),'Document-only correction');
    await leave(p,false);
    assert.equal(await get(),null);
    assert.equal(sql('select count(*) from ai_document_receipts'),'0');
  });
  assert.deepEqual(failures,[]);
}
