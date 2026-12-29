// node tests/stage1.mjs --ai6 --only=s2 with an isolated packaged candidate
import assert from 'node:assert/strict';
import {pdf} from './ai3.mjs';

export async function verify({browser,ui,call,listing,tokens,publish,sql}) {
  const errors=[];
  const long='Copper wire '.repeat(333)+'test';
  assert.equal(long.length,4000);
  const button=(p,name)=>p.getByRole('button',{name,exact:true});
  async function open(actor,path,width=390,setup) {
    const p=await browser.newPage({viewport:{width,height:840}});
    p.setDefaultTimeout(10000);
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(t=>localStorage.setItem('wastetrade_access_token',t),tokens[actor]);
    if(setup)await setup(p);
    await p.goto(ui+path);
    await p.locator('main').waitFor();
    return p;
  }
  const fits=async p=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const groups=process.env.S2_CASES ? process.env.S2_CASES.split(',') : null;
  const executed=[];
  async function check(name,run){
    if(groups && !groups.includes(name))return;
    executed.push(name);
    try{await run();console.log('PASS S2',name);}
    catch(e){console.error(name,e.stack);errors.push(name);}
    finally{for(const c of browser.contexts())await c.close();}
  }
  await check('search',async()=>{
    const row=await publish('supplier','listings',{...listing('Copper wire'),description:'Coiled copper'});
    let calls=0;
    const p=await open('buyer','/marketplace?category=METAL&sort=oldest',390,p=>
      p.on('request',r=>{if(r.url().endsWith('/ai/marketplace/interpret'))calls++;}));
    const keyword=p.getByLabel('Search materials',{exact:true});
    await keyword.fill('Copper in Pune');await keyword.press('Enter');
    await p.getByText('No matching listings found').waitFor();
    await keyword.fill('Coiled');await keyword.press('Enter');
    await p.locator('a[href="/listings/'+row.id+'"]').first().waitFor();
    await button(p,'Search with AI').click();
    const prompt=p.getByLabel('Describe the material you need');
    await prompt.fill('Copper in Pune');
    await button(p,'Keyword search').click();
    assert.equal(await keyword.inputValue(),'Coiled');
    await button(p,'Search with AI').click();
    assert.equal(await prompt.inputValue(),'Copper in Pune');
    assert.equal(calls,0);
    await button(p,'Interpret search').click();
    await p.getByText('Keeping your existing filters').waitFor();
    assert.equal(new URL(p.url()).searchParams.get('q'),'Coiled');
    await fits(p);
    await button(p,'Edit filters').click();
    const city=p.locator('dialog [name=city]');
    assert.equal(await city.inputValue(),'Pune');
    await city.fill('Mumbai');
    await button(p,'Apply filters').click();
    await p.getByText('No matching listings found').waitFor();
    await button(p,'Interpret search').click();
    await button(p,'Apply suggested filters').click();
    await p.locator('a[href="/listings/'+row.id+'"]').first().waitFor();
    const params=new URL(p.url()).searchParams;
    for(const [k,v] of Object.entries({q:'Copper',city:'Pune',category:'METAL',sort:'oldest'}))assert.equal(params.get(k),v);
    assert.equal(calls,2);
    await p.route('**/api/v1/ai/marketplace/interpret',r=>r.fulfill({status:503,json:{message:'Unavailable'}}));
    await button(p,'Interpret search').click();
    await button(p,'Retry interpretation').waitFor();
    await button(p,'Keyword search').click();
    assert.equal(await keyword.inputValue(),'Copper');
    const off=await open('buyer','/marketplace',1200,p=>p.route('**/api/v1/ai/capabilities',
      r=>r.fulfill({json:{descriptions:false,speech:false}})));
    await off.getByText(/AI search is disabled/).waitFor();
    assert.equal(await button(off,'Search with AI').count(),0);
    assert.ok(await off.getByLabel('Search materials').isEnabled());
  });
  for(const [kind,actor,id] of [['listings','supplier','lst'],['requirements','buyer','req']]){
    const supply=id==='lst', empty=supply?'':null;
    const input=supply?listing('Copper'):{material:'Copper',quantity:'15',unit:'KG',category:'METAL',minimumQuality:'B',minPrice:'10',maxPrice:'20',location:'Pune'};
    const field=key=>'#'+id+'-'+key;
    await check(kind,async()=>{
      const omitted={...input};delete omitted.description;
      const draft=await call(actor,kind,omitted,201);
      assert.equal(draft.description,empty);
      const existing=await call(actor,kind,{...input,description:'Original business notes'},201);
      const read=()=>call(actor,kind+'/'+existing.id);
      const edit=await open(actor,'/'+kind+'/'+existing.id+'/edit',1200);
      const notes=edit.getByLabel('Notes (optional)',{exact:true});
      assert.equal(await notes.inputValue(),'Original business notes');
      await edit.fill(field('location'),'Mumbai');
      await button(edit,'Save changes').click();
      await edit.getByText(/^(Listing|Requirement) updated\.$/).waitFor();
      assert.equal((await read()).description,'Original business notes');
      for(const value of [long,'']){
        await notes.fill(value);
        await Promise.all([edit.waitForResponse(r=>r.request().method()==='PUT' && r.url().endsWith(existing.id)),button(edit,'Save changes').click()]);
        assert.equal((await read()).description,value||empty);
      }
      await call(actor,kind,{...input,description:long+'x'},400);
      const p=await open(actor,'/'+kind+'/new');
      const scratch=p.locator('textarea[id^="ai-notes-"]');
      const final=p.locator(field('description'));
      await scratch.fill('Copper in Pune');
      await button(p,'Generate draft').click();
      await button(p,'Apply suggestions').click();
      await p.waitForFunction(selector=>document.querySelector(selector)?.value==='Copper',field('material'));
      assert.equal(await final.inputValue(),'');
      assert.equal(await button(p,'Check consistency').count(),0);
      assert.equal(await p.getByText(/Material and category/).count(),0);
      assert.equal(await p.getByText(/Material and notes/).count(),0);
      await button(p,'Use text as notes').click();
      assert.equal(await final.inputValue(),'Copper in Pune');
      await final.fill('Manual notes');
      await button(p,'Use text as notes').click();
      await button(p,'Continue editing').click();
      assert.equal(await final.inputValue(),'Manual notes');
      await scratch.fill(long);
      assert.ok(await button(p,'Generate draft').isDisabled());
      await button(p,'Use text as notes').click();
      await button(p,'Replace notes').click();
      assert.equal(await final.inputValue(),long);
      await p.getByRole('button',{name:/Create with AI/}).click();
      await p.getByRole('button',{name:/Create with AI/}).click();
      assert.equal(await scratch.inputValue(),long);
      await fits(p);
      await scratch.fill('Copper for review');
      await p.route('**/api/v1/ai/draft',async route=>{
        const response=await route.fetch();
        const data=await response.json();
        await route.fulfill({response,json:{...data,description:'Suggested notes',suggestedFields:[...data.suggestedFields,'description']}});
      },{times:1});
      await button(p,'Generate draft').click();
      await button(p,'Apply suggestions').waitFor();
      assert.equal(await final.inputValue(),long);
      await button(p,'Apply suggestions').click();
      assert.equal(await final.inputValue(),'Suggested notes');
      await final.fill('');
      await p.fill(field('location'),'Pune');
      if(supply)await p.fill(field('price'),'12');
      else{await p.fill(field('min-price'),'10');await p.fill(field('max-price'),'20');}
      await button(p,'Save draft').click();
      await p.waitForURL('**/edit');
      const saved=await call(actor,kind+'/'+new URL(p.url()).pathname.split('/')[2]);
      assert.equal(saved.status,'DRAFT');
      assert.equal(saved.description,empty);
    });
    await check('pdf-'+kind,async()=>{
      const p=await open(actor,'/'+kind+'/new?document=1',supply?390:1100);
      const panel=p.getByRole('region',{name:'Document import'});
      await p.fill(field('material'),'Manual material');
      await panel.getByLabel('Material PDF').setInputFiles({name:'synthetic.pdf',mimeType:'application/pdf',buffer:pdf(['Copper','Second line'])});
      await button(panel,'Extract materials').click();
      await panel.getByLabel('Select row 1').check();
      await panel.getByLabel('Select row 2').check();
      assert.doesNotMatch(await panel.innerText(),/Missing description/);
      const rows=panel.locator('fieldset');
      await rows.first().locator('[name=description]').fill('');
      const second=rows.nth(1);
      const corrections={...input,description:long,[supply?'availableFrom':'requiredFrom']:'2025-01-01'};
      for(const [key,value] of Object.entries(corrections)){
        const el=second.locator('[name='+key+']');
        if(await el.evaluate(e=>e.tagName)==='SELECT')await el.selectOption(value);
        else await el.fill(value);
      }
      await button(p,'Import from PDF').click();
      assert.equal(await p.inputValue(field('material')),'Manual material');
      await button(p,'Import from PDF').click();
      assert.equal(await second.locator('[name=description]').inputValue(),long);
      await fits(p);
      const count=()=>sql('select count(*) from '+kind);
      const before=count();
      await button(p,'Review selected drafts (2)').click();
      assert.equal(count(),before);
      await button(p,'Confirm and save drafts').click();
      for(const [index,value] of [[1,empty],[2,long]]){
        const href=await panel.getByRole('link',{name:'Open saved draft '+index}).getAttribute('href');
        const row=await call(actor,kind+'/'+href.split('/')[2]);
        assert.equal(row.status,'DRAFT');
        assert.equal(row.description,value);
      }
      assert.equal(Number(count()),Number(before)+2);
    });
  }
  assert.equal(executed.length,groups?.length ?? 5);
  assert.deepEqual(errors,[]);
}
