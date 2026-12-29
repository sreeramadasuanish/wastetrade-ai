// node tests/stage1.mjs --ai6 --only=s1 (isolated PostgreSQL and loopback AI)
import assert from 'node:assert/strict';

export async function verify({browser,ui,call,tokens,publish,listing,inventory}) {
  const errors=[];
  const button=(p,name)=>p.getByRole('button',{name,exact:true});
  async function open(actor,path,setup) {
    const p=await browser.newPage({viewport:{width:1152,height:800}});
    p.setDefaultTimeout(8500);
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(t=>localStorage.setItem('wastetrade_access_token',t),tokens[actor]);
    if(setup)await setup(p);
    await p.goto(ui+path);
    await p.locator('main').waitFor();
    return p;
  }
  const dashboard=p=>p.locator('a[href="/dashboard"]').first().evaluate(a=>a.click());
  async function stay(p,selector,action=dashboard) {
    const url=p.url(), before=await p.inputValue(selector);
    await action(p);
    const prompt=p.getByRole('dialog',{name:/unsaved/i});
    await prompt.waitFor();
    assert.match(await prompt.innerText(),/discard/i,selector+' should warn');
    await button(prompt,'Continue editing').click();
    await prompt.waitFor({state:'hidden'});
    assert.equal(p.url(),url);
    assert.equal(await p.inputValue(selector),before);
  }
  async function check(name,run) {
    if(process.env.S1_CASES && !process.env.S1_CASES.split(',').includes(name))return;
    try {await run();console.log('PASS S1',name);}
    catch(e){console.error(name,e.stack);errors.push(name);}
    finally {for(const c of browser.contexts())await c.close();}
  }
  await check('availability',async()=>{
    let calls=0;
    const live=new Map();
    const p=await open('buyer','/profile?diagnostics',p=>{
      p.on('response',r=>{
        const path=new URL(r.url()).pathname;
        if(path.startsWith('/api/v1/live'))live.set(path,r);
      });
      return p.route('**/api/v1/ai/capabilities',r=>{
      calls++;
      if(calls===1)return r.fulfill({status:503,json:{}});
      if(calls===2)return r.fulfill({json:{descriptions:false,speech:false,search:'true'}});
      return r.continue();
      });
    });
    const retry=button(p,'Retry AI availability');
    await retry.waitFor();
    assert.equal(await retry.count(),1);
    await p.fill('#profile-name','My changed name');
    await Promise.all([p.waitForResponse(r=>r.url().endsWith('/ai/capabilities') && calls===2),retry.press('Enter')]);
    await retry.waitFor();
    await retry.click();
    await p.locator('dd').getByText('Enabled',{exact:true}).first().waitFor();
    assert.equal(await p.locator('dd').getByText('Enabled',{exact:true}).count(),9);
    assert.equal(calls,3);
    const stream=live.get('/api/v1/live');
    assert.equal(stream?.status(),200);
    assert.match(stream.headers()['content-type'],/text\/event-stream/);
    assert.ok(stream.headers()['x-market-clock']);
    assert.equal(live.has('/api/v1/live/calendar'),false);
    assert.equal(await p.inputValue('#profile-name'),'My changed name');
    await stay(p,'#profile-name');
    await stay(p,'#profile-name',p=>button(p,'Sign out').first().click());
    await button(p,'Save account').click();
    await p.getByText('Your profile has been updated.').waitFor();
    await p.fill('#biz-name','Other business name');
    await stay(p,'#biz-name');
    await button(p,'Save business').click();
    await p.getByText('Business details have been updated.').waitFor();
    await dashboard(p);
    await p.waitForURL('**/dashboard');
    const off=await open('buyer','/profile?diagnostics',p=>p.route('**/api/v1/ai/capabilities',
      r=>r.fulfill({json:{descriptions:false,speech:false}})));
    await off.locator('dd').getByText('Disabled',{exact:true}).first().waitFor();
    assert.equal(await off.locator('dd').getByText('Disabled',{exact:true}).count(),9);
    assert.equal(await button(off,'Retry AI availability').count(),0);
  });
  for(const [kind,actor,id] of [['listings','supplier','lst'],['requirements','buyer','req']]) {
    await check(kind,async()=>{
      const p=await open(actor,'/'+kind+'/new');
      const notes='textarea[id^="ai-notes-"]', field=k=>'#'+id+'-'+k;
      await p.fill(notes,'Private copper draft');
      await stay(p,notes);
      const ai=p.getByRole('group',{name:'Create with AI'});
      await ai.getByLabel('Translate to').selectOption('hi-IN');
      await button(ai,'Translate').click();
      await button(ai,'Use translation').click();
      await button(p,'Replace text').click();
      const translated=await p.inputValue(notes);
      assert.notEqual(translated,'Private copper draft');
      await stay(p,notes);
      await button(p,'Generate draft').click();
      await button(p,'Apply suggestions').click();
      await p.waitForFunction(s=>document.querySelector(s)?.value==='Copper',field('material'));
      await p.fill(field('location'),'Pune');
      await p.fill(field('description'),'Public description');
      if(id==='lst')await p.fill(field('price'),'12');
      else {await p.fill(field('min-price'),'10');await p.fill(field('max-price'),'20');}
      await stay(p,field('description'));
      await button(p,'Save draft').click();
      await p.waitForURL('**/edit');
      const path=kind+'/'+new URL(p.url()).pathname.split('/')[2];
      await button(p,'Save changes').waitFor();
      assert.equal(await p.inputValue(notes),translated,'private scratch survives create to edit');
      await stay(p,notes);
      await p.waitForFunction(s=>document.querySelector(s)?.value==='Public description',field('description'));
      const saved=await call(actor,path);
      assert.equal(saved.description,'Public description');
      assert.equal(saved.status,'DRAFT');
      await p.fill(notes,'');
      await p.fill(field('material'),'Updated copper');
      await stay(p,field('material'));
      await button(p,'Save changes').click();
      await p.getByText(id==='lst'?'Listing updated.':'Requirement updated.').waitFor();
      assert.equal((await call(actor,path)).material,'Updated copper');
      await button(p,id==='lst'?'Publish listing':'Publish requirement').click();
      await button(p,'Publish').click();
      await p.getByRole('region',{name:'Notifications'}).getByText(id==='lst'?'Listing published.':'Requirement published.',{exact:true}).waitFor();
      assert.equal((await call(actor,path)).status,'ACTIVE');
      await dashboard(p);
      await p.waitForURL('**/dashboard');
    });
  }
  await check('stale',async()=>{
    const p=await open('supplier','/listings/new');
    const notes='#ai-notes-LISTING';
    const wav=Buffer.alloc(16044);
    wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
    wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
    wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);
    wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(16000,40);
    const ai=p.getByRole('group',{name:'Create with AI'});
    await ai.locator('input[type=file]').setInputFiles({name:'test.wav',mimeType:'audio/wav',buffer:wav});
    await button(ai,'Apply transcript').click();
    await stay(p,notes);
    for(const [action,path,selector,value] of [
      ['Generate draft','draft','#lst-material','Manual copper'],
      ['Generate draft','draft',notes,'Updated scratch'],
      ['Translate','translate',notes,'Newer text']
    ]) {
      let release,held;
      const gate=new Promise(r=>release=r),ready=new Promise(r=>held=r);
      await p.route('**/api/v1/ai/'+path,async route=>{
        const response=await route.fetch();
        assert.equal(response.status(),200);
        held();await gate;
        await route.fulfill({response}).catch(()=>{});
      },{times:1});
      if(path==='translate'){
        await ai.getByLabel('Translate to').selectOption('hi-IN');
      }
      await button(ai,action).click();
      await Promise.race([ready,p.waitForTimeout(8000).then(()=>assert.fail('provider response timeout'))]);
      await p.fill(selector,value);
      release();
      await button(ai,'Cancel').waitFor({state:'hidden'});
      assert.equal(await button(ai,'Apply suggestions').count()+await ai.getByLabel('Translation preview').count(),0);
      assert.equal(await p.inputValue(selector),value);
      assert.equal(await p.inputValue('#lst-material'),'Manual copper');
      assert.equal(await button(p,'Replace text').count(),0);
    }
    await button(p,'Generate draft').click();
    await button(p,'Keep my entries').click();
    assert.equal(await p.inputValue('#lst-material'),'Manual copper');
    await button(p,'Generate draft').click();
    await button(p,'Apply suggestions').click();
    assert.equal(await p.inputValue('#lst-material'),'Copper');
  });
  await check('offers',async()=>{
    const stock=await publish('supplier','listings',listing('Copper wire'));
    const p=await open('buyer','/listings/'+stock.id+'?offer=1');
    await p.fill('#offer-quantity','3');
    await stay(p,'#offer-quantity');
    await stay(p,'#offer-quantity',p=>p.locator('form').filter({has:p.locator('#offer-quantity')}).getByText('Cancel',{exact:true}).click());
    await button(p,'Send offer').click();
    await p.waitForURL('**/offers/*');
    const s=await open('supplier',new URL(p.url()).pathname);
    await button(s,'Counteroffer').click();
    await dashboard(s);
    await s.waitForURL('**/dashboard');
    await s.goto(p.url());
    await button(s,'Counteroffer').click();
    await s.fill('#offer-price','13');
    await stay(s,'#offer-price');
    const before=s.url();
    await button(s,'Send counteroffer').click();
    await s.waitForURL(url=>url.href!==before);
    await inventory(stock.id,100,0);
  });
  assert.deepEqual(errors,[]);
}
