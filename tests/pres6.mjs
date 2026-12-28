// node tests/stage1.mjs --ai6 --only=pres6. Loopback providers and disposable PostgreSQL.
import assert from 'node:assert/strict';
import {wave,wrongLanguage,teluguAudio,resetSpeechFixture} from './ai1.mjs';
import {truncateNextInsights} from './ai6.mjs';
import {verify as live} from './s5.mjs';
export async function verify(fixture){
  const {browser,ui,tokens,call,publish,listing,sql,inventory,offer,setTime}=fixture;
  const selected=(process.env.PRE_CASES||'forms,drafting,fallback,market,modules,trade,live').split(',');
  const errors=[];
  const btn=(p,name)=>p.getByRole('button',{name,exact:true});
  async function group(name,fn){
    if(!selected.includes(name))return;
    try{await fn();console.log('PASS pre-S6',name);}
    catch(e){
      console.error(name,e.stack);errors.push(name);
      for(const c of browser.contexts())for(const p of c.pages())console.error(p.url(),(await p.locator('body').innerText().catch(()=>'')).slice(-1100));
    }finally{resetSpeechFixture();for(const c of browser.contexts())await c.close();}
  }
  async function open(actor,path,width=1280){
    const p=await browser.newPage({viewport:{width,height:760},permissions:['microphone']});
    p.setDefaultTimeout(16000);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('response',r=>{if(r.status()>=400)console.log('HTTP',r.status(),new URL(r.url()).pathname);});
    await p.addInitScript(t=>localStorage.setItem('wastetrade_access_token',t),tokens[actor]);
    await p.goto(ui+path);
    return p;
  }
  async function fit(p){
    assert.ok(await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('main,dialog[open]')].every(el=>el.scrollWidth<=el.clientWidth+1)));
  }
  async function listen(region){
    for(const name of ['Listen','Pause audio','Resume','Stop'])await btn(region,name).click();
  }
  const file={name:'sample.wav',mimeType:'audio/wav',buffer:wave()};
  const upload=(box,source=file)=>box.locator('input[type=file]').setInputFiles(source);
  for(const [path,actor,key] of [['listings','supplier','lst'],['requirements','buyer','req']]){
    await group(selected.includes('forms')?'forms':path,async()=>{
      const p=await open(actor,'/'+path+'/new',key==='lst'?390:768);
      const ai=p.getByRole('group',{name:'Create with AI'});
      const input=ai.locator('textarea').first();
      await input.fill('Copper 100 kg in Pune');
      const toggle=ai.getByRole('button',{name:/Create with AI/});
      await toggle.click();await toggle.click();
      assert.equal(await input.inputValue(),'Copper 100 kg in Pune');
      await btn(ai,'Generate draft').click();
      await btn(ai,'Apply suggestions').click();
      assert.match(await p.inputValue('#'+key+'-material'),/Copper/i);
      await input.fill('');
      const fields={material:'Copper',location:'Pune',qty:'21',...(key==='lst'?{price:'12'}:{'min-price':'8','max-price':'15'})};
      const field=k=>p.locator('#'+key+'-'+k);
      for(const [k,v] of Object.entries(fields))await field(k).fill(v);
      const notes=p.getByRole('region',{name:'Notes tools'});
      const text=field('description');
      for(const edit of [false,true]){
        const original=edit?'Edited notes':'New notes';
        await text.fill(original);
        const unchanged={};
        for(const k of [...Object.keys(fields),'unit','category','quality'])unchanged[k]=await field(k).inputValue();
        assert.equal(await notes.getByText(/Speaking language/).count(),0);
        teluguAudio();
        await btn(notes,'Record voice').click();
        await btn(notes,'Stop recording').waitFor();
        // Chrome's fake microphone emits intermittent beeps. Capture a full cycle.
        await notes.getByText(/0:01 \/ 0:30/).waitFor();
        await p.waitForTimeout(350);
        await btn(notes,'Stop recording').click();
        const transcript=notes.getByLabel('Transcript preview');
        await transcript.waitFor();
        assert.equal(await transcript.inputValue(),'రాగి');
        await transcript.fill('Reviewed');
        await btn(notes,'Append').click();
        assert.equal(await text.inputValue(),original+'\nReviewed');
        teluguAudio();await upload(notes);
        await transcript.waitFor();
        assert.equal(await transcript.inputValue(),'రాగి');
        await btn(notes,'Replace').click();
        await btn(p,'Keep editing').click();
        await btn(notes,'Keep original').click();
        assert.equal(await text.inputValue(),original+'\nReviewed');
        await listen(notes);
        await notes.getByLabel('Translate to').selectOption('gu-IN');
        await btn(notes,'Translate').click();
        const translated=notes.getByLabel('Translation preview');
        await translated.waitFor();
        assert.equal(await translated.inputValue(),'તાંબુ');
        await listen(notes);
        await fit(p);
        await translated.fill('Reviewed translation');
        if(!edit){
          await p.getByText('Private recovery copy saved for 24 hours.').waitFor();
          await p.waitForFunction(()=>document.body.innerText.includes('Private recovery copy saved'));
          const copy=(await call(actor,'editor-recovery/'+path.slice(0,-1)+'/new')).copy;
          assert.equal(copy.content.notePreview.text,'Reviewed translation');
          await p.reload();
          await btn(p,'Resume draft').click();
          await translated.waitFor();
          assert.equal(await translated.inputValue(),'Reviewed translation');
        }
        await btn(notes,'Use translation').click();
        await btn(p,'Replace text').click();
        for(const [k,v] of Object.entries(unchanged))assert.equal(await field(k).inputValue(),v);
        await text.fill(original+' reviewed');
        const saved=p.waitForResponse(r=>r.url().includes('/api/v1/'+path)&&r.request().method()===(edit?'PUT':'POST'));
        await btn(p,edit?'Save changes':'Save draft').click();
        const r=await saved;assert.ok(r.ok());const record=await r.json();
        assert.equal((await call(actor,path+'/'+record.id)).description,original+' reviewed');
        await p.waitForURL('**/'+path+'/'+record.id+'/edit');
        console.log('PASS',path,edit?'edit':'create','record, upload, confirmation, translation, playback, persistence');
      }
    });
  }
  await group('drafting',async()=>{
    const p=await open('member','/requirements/new',390);
    const ai=p.getByRole('group',{name:'Create with AI'});
    await p.fill('#req-material','Manual copper');
    await p.fill('#req-description','Private instructions');
    await upload(ai);
    await btn(ai,'Apply transcript').click();
    const input=p.locator('#ai-notes-REQUIREMENT');
    assert.equal(await input.inputValue(),'Copper');
    await btn(ai,'Translate').click();
    await ai.getByLabel('Translation preview').waitFor();
    await btn(ai,'Use translation').click();await btn(p,'Replace text').click();
    assert.match(await input.inputValue(),/तांबा/);
    await btn(ai,'Generate draft').click();
    await ai.getByLabel('Suggested material',{exact:true}).fill('Review edit');
    await btn(ai,'Keep my entries').click();
    assert.equal(await p.inputValue('#req-material'),'Manual copper');
    await btn(ai,'Use text as notes').click();await btn(p,'Continue editing').click();
    assert.equal(await p.inputValue('#req-description'),'Private instructions');
    await btn(ai,'Record voice').click();await btn(ai,'Stop recording').waitFor();
    await btn(ai,'Cancel').click();await btn(ai,'Record voice').waitFor();
    await fit(p);
  });
  await group('language',async()=>{
    const p=await open('other','/requirements/new',390);
    const notes=p.getByRole('region',{name:'Notes tools'});
    const text=p.locator('#req-description');
    await text.fill('Copper');
    assert.equal(await notes.getByText(/Speaking language/).count(),0);
    await btn(notes,'Record voice').click();await btn(notes,'Stop recording').waitFor();await p.waitForTimeout(1450);
    await btn(notes,'Stop recording').click();
    const transcript=notes.getByLabel('Transcript preview');
    await transcript.waitFor();assert.equal(await transcript.inputValue(),'Copper');
    await btn(notes,'Keep original').click();

    wrongLanguage();await upload(notes);
    await notes.getByText(/transcript did not match/).waitFor();
    assert.equal(await text.inputValue(),'Copper');
    await notes.getByLabel('Translate to').selectOption('gu-IN');
    wrongLanguage();await btn(notes,'Translate').click();
    await notes.getByText(/translation did not match/).waitFor();
    assert.equal(await notes.getByLabel('Translation preview').count(),0);
    teluguAudio();await upload(notes);
    await btn(notes,'Replace').click();await btn(p,'Replace text').click();
    assert.equal(await text.inputValue(),'రాగి');
    await btn(notes,'Translate').click();
    await notes.getByLabel('Translation preview').waitFor();
    assert.equal(await notes.getByLabel('Translation preview').inputValue(),'તાંબુ');
    assert.equal(await text.inputValue(),'రాగి');
    await fit(p);
  });
  await group('fallback',async()=>{
    const p=await open('other','/listings/new',375);
    const n=p.getByRole('region',{name:'Notes tools'});
    const text=p.locator('#lst-description');
    await text.fill('Manual');
    await p.evaluate(()=>navigator.mediaDevices.getUserMedia=()=>Promise.reject(new Error('Denied')));
    await btn(n,'Record voice').click();await n.getByText(/permission denied/).waitFor();
    await upload(n,{...file,mimeType:'text/plain'});await n.getByText(/non-empty WAV/).waitFor();
    await p.route('**/ai/transcribe*',r=>r.fulfill({status:503,json:{message:'Speech unavailable'}}));
    await upload(n);await n.getByRole('alert').waitFor();
    await p.route('**/ai/notes/translate',async r=>{await p.waitForTimeout(400).catch(()=>{});await r.fulfill({json:{translatedText:'Late',targetLanguageCode:r.request().postDataJSON().targetLanguageCode}}).catch(()=>{});});
    await btn(n,'Translate').click();await btn(n,'Cancel').click();
    await btn(n,'Translate').click();await n.getByLabel('Translate to').selectOption('te-IN');
    await p.waitForTimeout(520);assert.equal(await n.getByLabel('Translation preview').count(),0);
    await btn(n,'Translate').click();await text.fill('Still manual');await p.waitForTimeout(520);
    assert.equal(await n.getByLabel('Translation preview').count(),0);
    assert.equal(await text.inputValue(),'Still manual');
    await p.locator('a[href="/dashboard"]').first().evaluate(el=>el.click());
    await p.getByRole('dialog',{name:/unsaved/}).waitFor();await p.keyboard.press('Escape');
    assert.equal(await text.inputValue(),'Still manual');
  });
  const need={material:'Copper',category:'METAL',quantity:'50',minimumQuality:'B',unit:'KG',minPrice:'8',maxPrice:'20',location:'Pune',description:'Buyer specification'};
  await group('market',async()=>{
    const mine=await publish('supplier','listings',{...listing('Copper'),description:'Internal stock'});
    const remote=await publish('buyer','listings',{...listing('Copper'),description:'Sorted copper'});
    const demand=await publish('supplier','requirements',need);
    for(const actor of ['member','supplier','other']){
      const data=await call(actor,'marketplace?q=Copper&city=Pune&category=METAL&size=1');
      assert.equal(data.totalElements,actor==='other'?2:1);
      if(actor!=='other')assert.equal(data.items[0].id,remote.id);
    }
    await call('member','offers',{listingId:mine.id,quantity:'1',pricePerUnit:'12'},403);
    await call('buyer','requirements/'+demand.id,undefined,403);
    const matches=await call('member','matches?requirementId='+demand.id);
    assert.deepEqual(matches.items.map(m=>m.listing.id),[remote.id]);
    async function read(box,value){
      await box.getByText(value,{exact:true}).waitFor();
      await listen(box);
      assert.equal(await box.getByRole('combobox').count(),1);
      await box.getByLabel('Translate to').selectOption('gu-IN');
      await btn(box,'Translate').click();
      await btn(box,'Show original').waitFor();
      await box.getByText('તાંબુ',{exact:true}).waitFor();
      assert.equal(await box.locator('textarea').count(),0);
      await listen(box);
      await btn(box,'Show original').click();
      await box.getByText(value,{exact:true}).waitFor();
    }
    for(const [route,company,value,detail,width] of [
      ['/marketplace','buyer','Sorted copper','/listings/'+remote.id,390],
      ['/listings?scope=available&q=Copper','supplier','Internal stock',null,1280],
      ['/requirements?view=active','supplier','Buyer specification','/requirements/'+demand.id,768],
      ['/matches?requirementId='+demand.id,'buyer','Sorted copper',null,390]
    ]){
      const p=await open('member',route,width);
      if(route==='/marketplace'){
        await btn(p,'Search with AI').click();
        await p.getByLabel('Describe the material you need').fill('Copper in Pune');
        await btn(p,'Interpret search').click();
        await Promise.all([p.waitForResponse(r=>r.url().includes('/api/v1/marketplace?')&&r.url().includes('q=Copper')),btn(p,'Apply suggested filters').click()]);
        await p.waitForURL(/q=Copper/);
        await p.locator('a[href="'+detail+'"]').first().waitFor();
        assert.equal(await p.locator('a[href="/listings/'+mine.id+'"]').count(),0);
      }
      if(route.startsWith('/matches')){
        await btn(p,'Explain match').click();
        await p.getByText('Match explanation',{exact:true}).waitFor();
      }
      const trigger=btn(p,'View notes').last();
      await trigger.press('Enter');
      const dialog=p.getByRole('dialog',{name:'View Notes · Copper'});
      await dialog.getByText('Fixture '+company,{exact:true}).waitFor();
      await read(dialog,value);await fit(p);
      await p.keyboard.press('Escape');
      await dialog.waitFor({state:'hidden'});
      assert.ok(await trigger.evaluate(el=>el===document.activeElement));
      if(detail){
        await p.locator('a[href="'+detail+'"]').first().click();
        await read(p.locator('main'),value);await fit(p);
      }
      await p.close();
    }
  });
  await group('modules',async()=>{
    const profile=await open('other','/profile',390);
    await profile.getByText(/Preferred language/).first().waitFor();
    assert.doesNotMatch(await profile.locator('main').innerText(),/Optional AI features|Local update settings/);
    await fit(profile);
    const stock=await publish('other','listings',listing('Zinc'));
    const p=await open('other','/dashboard?view=supplier',768);
    truncateNextInsights();
    await btn(p,'Generate AI Insights').click();
    await p.getByText(/response was incomplete/).waitFor();
    await btn(p,'Retry insights').click();
    await p.getByRole('region',{name:'AI dashboard insights'}).getByText(/100 KG/).first().waitFor();
    await btn(p,'AI Assistant').click();
    assert.equal(await btn(p,'Start session').count(),0);
    const modal=p.getByRole('dialog',{name:'WasteTrade Assistant'});
    const q=modal.getByLabel('Ask a question');
    await q.fill('my stock');await q.press('Enter');
    await modal.getByText(/100.000 KG/).first().waitFor();
    await p.keyboard.press('Escape');
    await p.goto(ui+'/listings/'+stock.id+'/edit');
    await btn(p,'Check consistency').click();await btn(p,'Dismiss check').click();
    await p.goto(ui+'/listings/new');
    const recovery=(await call('other','editor-recovery/listing/new')).copy;
    if(recovery){
      await btn(p,'Resume draft').click();
      await btn(p,'Resume draft').waitFor({state:'hidden'});
      assert.equal(await p.inputValue('#lst-description'),recovery.content.fields.description);
    }
    await btn(p,'Import from PDF').click();
    const panel=p.getByRole('region',{name:'Document import'});
    const {pdf}=await import('./ai3.mjs');
    await panel.getByLabel('Material PDF').setInputFiles({name:'sample.pdf',mimeType:'application/pdf',buffer:pdf()});
    await btn(panel,'Extract materials').click();
    await panel.getByLabel('Select row 1').check();
    await panel.getByText(/Source page 1/).first().waitFor();
    if(recovery)assert.equal(await p.inputValue('#lst-description'),recovery.content.fields.description);
    await fit(p);
    assert.equal(sql("select count(*) from listings where material='Zinc'"),'1');
  });
  await group('assistant',async()=>{
    const flags=await call('buyer','ai/capabilities');
    assert.equal(flags.chat,true);assert.ok(!flags.voice);
    const stock=await publish('supplier','listings',listing('Copper pipe'));
    const request=await publish('buyer','requirements',need);
    const p=await open('buyer','/dashboard?view=buyer',390);
    await btn(p,'Generate AI Insights').click();
    await p.getByRole('region',{name:'AI dashboard insights'}).getByText(/50 KG/).first().waitFor();
    await btn(p,'View notes').first().click();
    const notes=p.getByRole('dialog',{name:/View Notes/});
    await notes.getByLabel('Translate to').selectOption('gu-IN');
    await btn(notes,'Translate').click();await notes.getByText('તાંબુ').waitFor();await listen(notes);
    await btn(notes,'Close notes').click();await btn(p,'View notes').first().click();
    assert.equal(await notes.getByLabel('Translate to').inputValue(),'gu-IN');
    await notes.getByText(need.description,{exact:true}).waitFor();await btn(notes,'Close notes').click();
    const launch=btn(p,'AI Assistant');
    for(const path of ['/','/listings','/requirements','/matches','/offers','/deals','/profile','/listings/'+stock.id,'/requirements/'+request.id,'/marketplace']){
      await p.goto(ui+path);await launch.waitFor();await fit(p);
    }
    await launch.click();
    const modal=p.getByRole('dialog',{name:'WasteTrade Assistant'});
    await btn(modal,'Record question').click();
    await btn(modal,'Stop').waitFor();await p.waitForTimeout(1450);await btn(modal,'Stop').click();
    await p.waitForFunction(()=>document.querySelector('dialog[open] input[aria-label="Ask a question"]')?.value==='Copper');
    assert.equal(await btn(modal,'Start session').count(),0);
    const ask=async(question,expected)=>{
      await modal.getByLabel('Ask a question').fill(question);
      await btn(modal,'Send').click();await modal.getByText(expected).first().waitFor();
      await modal.locator('input:enabled').waitFor();
    };
    await ask('How do I sell?',/In My Listings/);
    assert.equal(await btn(modal,'Use microphone').count(),0);
    const owned=await call('buyer','listings/mine');
    await ask('my stock',new RegExp('My listings '+owned.totalElements+'[.]'));
    assert.equal(await modal.getByText(/Copper pipe/).count(),0);
    await ask('my requirements',/50(?:\.000)? KG/);
    await ask('find copper',/Copper pipe/);
    await ask('my matches',/Distinct matches/);
    await btn(modal,'Minimize assistant').click();await launch.click();await modal.locator('input:enabled').waitFor();
    await ask('make requirement',/Unsaved preview/);await fit(p);
    await btn(modal,'Review in editor').click();await btn(p,'Open editor').click();
    await p.waitForURL('**/requirements/new');
    await btn(p,'Apply reviewed fields').click();await btn(p,'Apply suggestions').click();
    assert.equal(await p.inputValue('#req-material'),'Copper');
    assert.equal(sql("select count(*) from requirements where status='DRAFT' and business_id=(select business_id from users where name='buyer')"),String(selected.includes('forms')||selected.includes('requirements')?1:0));
  });
  await group('trade',async()=>{
    const item=await publish('supplier','listings',listing('Alloy'));
    const req=await publish('buyer','requirements',{...need,material:'Alloy',quantity:'15'});
    const pair={listingId:item.id,requirementId:req.id};
    const p=await open('buyer','/listings/'+item.id+'?offer=1&requirementId='+req.id,390);
    const deals=()=>sql("select count(*) from deals d join offers o on d.offer_id=o.id where o.listing_id='"+item.id+"'");
    await p.locator('#offer-quantity').fill('15');
    await p.locator('#offer-price').fill('9');
    await btn(p,'Suggest terms').click();await btn(p,'Apply suggestion').click();
    await btn(p,'Replace terms').click();
    await p.locator('#offer-price').fill('10');
    await btn(p,'Send offer').click();await btn(p,'Confirm and send').click();
    await p.waitForURL('**/offers/*');
    assert.equal(deals(),'0');
    const s=await open('supplier',new URL(p.url()).pathname);
    await btn(s,'Summarize').click();await s.getByText(/Latest · Buyer/).waitFor();
    await btn(s,'Counteroffer').click();await btn(s,'Suggest terms').click();
    await btn(s,'Apply suggestion').click();await btn(s,'Replace terms').click();
    await btn(s,'Send counteroffer').click();await btn(s,'Confirm and send').click();
    await btn(p,'Accept offer').waitFor();
    assert.equal(deals(),'0');await inventory(item.id,100,0);
    await btn(p,'Accept offer').click();await btn(p,'Accept & reserve').click();
    await p.waitForURL('**/deals/*');
    assert.equal(deals(),'1');await inventory(item.id,100,15);
    const demand=async()=>+(await call('buyer','requirements/'+req.id)).outstandingQuantity;
    assert.equal(await demand(),0);
    await listen(p);
    await call('supplier',new URL(p.url()).pathname.slice(1)+'/cancel',{});
    await btn(p,'Cancel deal').waitFor({state:'hidden'});
    await p.getByText(/cancelled/i).first().waitFor();
    await inventory(item.id,100,0);assert.equal(await demand(),15);
    const next=await call('buyer','offers',{...pair,quantity:'15',pricePerUnit:'12'},201);
    const deal=await call('supplier','offers/'+next.id+'/accept',{reviewToken:next.reviewToken},201);
    await call('supplier','deals/'+deal.id+'/complete',{});
    await call('buyer','deals/'+deal.id+'/complete',{},409);
    await inventory(item.id,85,0);assert.equal(await demand(),0);
  });
  await group('voice',async()=>{await (await import('./ai5.mjs')).verify(fixture,'browser');});
  await group('session',async()=>{
    const p=await open('buyer','/dashboard');
    const modal=p.getByRole('dialog',{name:'WasteTrade Assistant'});
    await p.route('**/ai/voice/sessions',async route=>{
      const response=await route.fetch();
      await route.fulfill({response,json:{...await response.json(),expires:new Date(Date.now()+3500).toISOString()}});
    },{times:1});
    await btn(p,'AI Assistant').click();await btn(modal,'My stock').click();
    await modal.getByText(/My listings/).first().waitFor();
    await modal.getByText(/Session expired/).waitFor();
    await modal.locator('input:enabled').waitFor();
    await modal.getByLabel('Ask a question').fill('How do I sell?');
    await btn(modal,'Send').click();await modal.getByText(/In My Listings/).waitFor();
    await btn(modal,'Minimize assistant').click();await btn(p,'Sign out').first().click();
    await p.waitForURL('**/login*');
    await p.fill('#login-email','other@example.org');await p.fill('#login-password',fixture.password);
    await p.locator('#login-password').press('Enter');
    await p.getByText('Fixture other',{exact:true}).first().waitFor();
    await btn(p,'AI Assistant').click();await btn(modal,'My stock').click();
    await modal.getByText(/My listings/).first().waitFor();
    assert.equal(await modal.getByText(/In My Listings/).count(),0);
    await btn(modal,'Close assistant').click();
    await p.route('**/ai/capabilities',r=>r.fulfill({json:{descriptions:false,speech:false}}));
    for(const path of ['/listings/new','/requirements/new']){
      await p.goto(ui+path);await btn(p,'Import from PDF').click();
      await p.getByText(/PDF import is unavailable/).waitFor();
      await btn(p,'AI Assistant').click();await modal.getByText(/Chat is currently unavailable/).waitFor();
      await btn(modal,'Close assistant').click();
    }
  });
  if(selected.includes('live'))await live({...fixture,mode:selected.includes('modules')?'sse,poll,calendar':'trade,sse,poll,calendar'});
  assert.deepEqual(errors,[]);
}
