// Run with node tests/stage1.mjs --ai6 --only=s3 using an isolated S3 JAR.
import assert from 'node:assert/strict';

export async function verify({browser,ui,call,listing,tokens,publish}) {
  const errors=[], ran=[];
  const groups=process.env.S3_CASES?.split(',').filter(Boolean);
  const button=(p,name)=>p.getByRole('button',{name,exact:true});
  const link=(p,name)=>p.getByRole('link',{name,exact:true});
  const notes=p=>button(p,'View notes');
  const disabled=p=>p.route('**/api/v1/ai/capabilities',r=>r.fulfill({json:{speech:false,descriptions:false}}));
  const fits=async p=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const long='Sorted copper\n'+'A'.repeat(3980)+'\nFinal';
  assert.equal(long.length,4000);
  const stock={...listing('Copper'),description:long};
  const need={material:'Copper',quantity:'50',minimumQuality:'B',category:'METAL',unit:'KG',
    minPrice:'8',maxPrice:'20',location:'Pune',description:long};
  const supply=await publish('supplier','listings',stock);
  const empty=await publish('supplier','listings',{...listing('Zinc'),description:'   '});
  const request=await publish('buyer','requirements',need);
  await publish('buyer','requirements',{...need,material:'Zinc',description:null});
  const path='/requirements/'+request.id;
  async function open(actor,route,width,setup){
    const p=await browser.newPage({viewport:{width,height:810}});
    p.setDefaultTimeout(9500);
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(t=>localStorage.setItem('wastetrade_access_token',t),tokens[actor]);
    if(setup)await setup(p);
    await p.goto(ui+route);
    await p.locator('main').waitFor();
    return p;
  }
  async function check(name,run) {
    if(groups?.length && !groups.includes(name))return;
    ran.push(name);
    try {await run();console.log('PASS S3',name);}
    catch(e){console.error(name,e.stack);errors.push(name);}
    finally {for(const c of browser.contexts())await c.close();}
  }
  async function complete(p,text){
    await p.getByText(text,{exact:true}).first().waitFor();
    assert.ok(await p.locator('p').evaluateAll((els,value)=>els.some(el=>el.textContent===value),text));
  }
  await check('cards',async()=>{
    const {items}=await call('buyer','marketplace');
    assert.equal(items.find(x=>x.id===supply.id).hasNotes,true);
    assert.equal(items.find(x=>x.id===empty.id).hasNotes,false);
    assert.ok(items.every(x=>!('description' in x)));
    for(const [actor,url,width,company,detail] of [
      ['buyer','/marketplace?sort=oldest',390,'Fixture supplier','/listings/'+supply.id],
      ['member','/listings',1200,'Fixture supplier','/listings/'+supply.id],
      ['buyer','/requirements?view=active',390,'Fixture buyer',path]
    ]){
      let reads=0;
      const p=await open(actor,url,width,async p=>{
        await disabled(p);
        p.on('request',r=>{if(/\/api\/v1\/(listings|requirements)\/[a-f\d-]{36}$/.test(r.url()))reads++;});
      });
      await notes(p).first().waitFor();
      assert.equal(await notes(p).count(),1);
      assert.equal(await link(p,'View details').count(),2);
      await p.locator('main').getByText(company,{exact:true}).first().waitFor();
      assert.equal(reads,0);
      assert.ok(!(await p.locator('main').innerText()).includes(long));
      await notes(p).press('Enter');
      const box=p.getByRole('dialog',{name:'View Notes · Copper'});
      await complete(box,long);
      assert.equal(await button(box,'Listen').count(),0);
      assert.equal(reads,url.startsWith('/marketplace')?1:0);
      const body=box.getByRole('region',{name:'Saved notes'});
      assert.ok(await body.evaluate(el=>el.scrollHeight>el.clientHeight && el.scrollWidth<=el.clientWidth));
      for(const key of ['Tab','Tab','Tab','Tab','Shift+Tab','Shift+Tab']){
        await p.keyboard.press(key);
        assert.ok(await box.evaluate(d=>d.contains(document.activeElement)));
      }
      await fits(p);
      await p.keyboard.press('Escape');
      await box.waitFor({state:'hidden'});
      assert.ok(await notes(p).evaluate(el=>el===document.activeElement));
      assert.equal(p.url(),ui+url);
      await p.locator('a[href="'+detail+'"]').click();
      await complete(p,long);
      await fits(p);
      if(detail===path){
        await link(p,'Back to My Requirements').click();
        await p.waitForURL(ui+url);
      }
      await p.close();
    }
  });
  await check('matches',async()=>{
    const p=await open('buyer','/matches?requirementId='+request.id,390);
    await link(p,'Express interest').waitFor();
    await p.locator('main').getByText('Fixture supplier',{exact:true}).waitFor();
    await p.locator('main').getByText('Fixture buyer',{exact:true}).waitFor();
    assert.equal(await notes(p).count(),2);
    await notes(p).last().click();
    await complete(p.getByRole('dialog'),long);
    await button(p,'Close notes').click();
    await fits(p);
    assert.equal(await link(p,'View details').getAttribute('href'),'/listings/'+supply.id+'?requirementId='+request.id);
    await link(p,'Express interest').click();
    await p.locator('#offer-quantity').fill('4');
    await complete(p,long);
    assert.equal(await p.inputValue('#offer-quantity'),'4');
    const dash=await open('buyer','/dashboard?view=buyer',1200);
    await dash.locator('a[href="'+path+'"]').first().click();
    await complete(dash,long);
  });
  await check('privacy',async()=>{
    await call('other',path.slice(1),undefined,403);
    await call('other','ai/descriptions/translate',{kind:'REQUIREMENT',id:request.id,version:request.updatedAt,
      sourceLanguageCode:'en-IN',targetLanguageCode:'hi-IN'},403);
    const denied=await open('other',path,390);
    await denied.getByText(/unavailable to your business/).waitFor();
    assert.ok(!(await denied.locator('main').innerText()).includes(long));
    assert.equal(await button(denied,'Listen').count(),0);
    const retry=await open('buyer',path,1200,p=>p.route('**/api/v1'+path,r=>r.fulfill({status:503,json:{message:'Temporary problem'}}),{times:1}));
    await button(retry,'Retry').click();
    await complete(retry,long);
    await link(retry,'Find matches').waitFor();
    await call('buyer',path.slice(1)+'/close',{});
    await retry.getByText('CLOSED',{exact:true}).waitFor();
    await complete(retry,long);
    assert.equal(await link(retry,'Edit').count()+await link(retry,'Find matches').count(),0);
    const history=await open('buyer','/requirements?view=closed',390,disabled);
    await notes(history).click();
    await complete(history.getByRole('dialog'),long);
    await button(history,'Close notes').click();
    await link(history,'View details').click();
    await complete(history,long);
    assert.equal(await link(history,'Edit').count(),0);
  });
  await check('live',async()=>{
    const row=await publish('supplier','listings',{...listing('Tin'),description:'Old notes'});
    const route='listings/'+row.id;
    const p=await open('buyer','/marketplace?q=Tin',390,async p=>{
      await p.route('**/api/v1/'+route,r=>r.fulfill({status:503,json:{message:'Try later'}}),{times:1});
    });
    await notes(p).click();
    const box=p.getByRole('dialog',{name:'View Notes · Tin'});
    await button(box,'Retry').click();
    await complete(box,'Old notes');
    await button(box,'Listen').click();
    await button(box,'Pause audio').waitFor();
    await p.keyboard.press('Escape');
    await box.waitFor({state:'hidden'});
    await notes(p).click();
    await box.getByLabel('Translate to').selectOption('hi-IN');
    await button(box,'Translate').click();
    await button(box,'Show original').waitFor();
    await button(box,'Listen').click();
    await button(box,'Pause audio').waitFor();
    const next=await call('supplier',route,{...listing('Tin'),description:'Fresh notes',revision:row.revision},200,'PUT');
    await complete(box,'Fresh notes');
    assert.equal(await button(box,'Show original').count()+await button(box,'Pause audio').count(),0);
    const cleared=await call('supplier',route,{...listing('Tin'),description:'',revision:next.revision},200,'PUT');
    await box.waitFor({state:'hidden'});
    assert.equal(await notes(p).count(),0);
    const detail=await open('buyer','/'+route,1200);
    await detail.getByText('No notes provided.').waitFor();
    await detail.close();
    await p.bringToFront();
    await call('supplier',route,{...listing('Tin'),description:'Available again',revision:cleared.revision},200,'PUT');
    await notes(p).waitFor();
    assert.equal(await box.count(),0);
  });
  assert.equal(ran.length,groups?.length||4);
  assert.deepEqual(errors,[]);
}
