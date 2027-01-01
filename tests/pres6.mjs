// node tests/stage1.mjs --ai6 --only=pres6. Loopback providers and disposable PostgreSQL.
import assert from 'node:assert/strict';
import {wave,wrongLanguage,teluguAudio,resetSpeechFixture} from './ai1.mjs';
import {dictation,truncateNextInsights} from './ai6.mjs';
import {verify as live} from './s5.mjs';
import {consistencyMode} from './ai3.mjs';
export async function verify(fixture){
  const {browser,ui,tokens,call,publish,listing,sql,inventory,offer,setTime}=fixture;
  const selected=(process.env.PRE_CASES||'forms,drafting,fallback,market,modules,trade,live').split(',');
  const errors=[];
  const btn=(p,name)=>p.getByRole('button',{name,exact:true});
  async function toast(p,message,close=true){
    const region=p.getByRole('region',{name:'Notifications'});
    const match=region.getByText(message,{exact:true});
    await match.waitFor();
    assert.equal(await match.count(),1);
    assert.equal(await p.locator('main').getByText(message,{exact:true}).count(),0);
    assert.equal(await region.getAttribute('aria-live'),'polite');
    assert.ok(await region.evaluate(el=>{
      const box=el.getBoundingClientRect();
      return getComputedStyle(el).position==='fixed'&&box.top>=0&&box.bottom<=innerHeight&&box.right<=innerWidth;
    }));
    if(close)await btn(match.locator('..'),'Dismiss notification').click();
    await match.waitFor({state:'hidden',timeout:5500});
  }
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
        assert.equal(await notes.getByLabel('Check original language').inputValue(),'te-IN');
        await notes.getByLabel('Translate to').selectOption('en-IN');
        const translating=p.waitForRequest(r=>r.url().endsWith('/ai/notes/translate'));
        await btn(notes,'Translate').click();
        assert.equal((await translating).postDataJSON().text,'రాగి');
        await notes.getByLabel('Translation preview').waitFor();
        assert.equal(await notes.getByLabel('Translation preview').inputValue(),'Translated copper');
        assert.equal(await text.inputValue(),original);
        await listen(notes);
        await btn(notes,'Show original').click();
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
    await profile.getByLabel('Interface language').waitFor();
    assert.equal(await profile.getByLabel('Preferred language').count(),0);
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
    const modal=p.getByRole('dialog',{name:'WasteTrade Assistant'});
    const q=modal.getByLabel('Ask a question');
    await q.fill('my stock');await q.press('Enter');
    await modal.getByText(/100.000 KG/).first().waitFor();
    await p.keyboard.press('Escape');
    await p.goto(ui+'/listings/'+stock.id+'/edit');
    await p.locator('#lst-material').waitFor();
    assert.equal(await btn(p,'Check consistency').count(),0);
    await p.goto(ui+'/listings/new');
    const recovery=(await call('other','editor-recovery/listing/new')).copy;
    if(recovery){
      await btn(p,'Resume draft').click();
      await btn(p,'Resume draft').waitFor({state:'hidden'});
      assert.equal(await p.inputValue('#lst-description'),recovery.content.fields.description);
    }
    await fit(p);
    assert.equal(sql("select count(*) from listings where material='Zinc'"),'1');
  });
  await group('assistant',async()=>{
    setTime('2028-02-28T10:00:00Z');
    const flags=await call('buyer','ai/capabilities');
    assert.equal(flags.chat,true);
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
    const ask=async(question,expected)=>{
      await modal.getByLabel('Ask a question').fill(question);
      await btn(modal,'Send').click();await modal.getByText(expected).first().waitFor();
      await modal.locator('input:enabled').waitFor();
    };
    await p.evaluate(()=>{
      window.playedReply=false;
      const play=HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play=async function(){
        await play.call(this);
        if(this instanceof HTMLAudioElement && this.src.startsWith('blob:'))window.playedReply=true;
      };
    });
    await ask('How do I sell?',/In My Listings/);
    await p.waitForFunction(()=>window.playedReply);
    await modal.locator('input:enabled').waitFor();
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
    await toast(p,'Offer sent.');
    assert.equal(deals(),'0');
    const s=await open('supplier',new URL(p.url()).pathname);
    await btn(s,'Summarize').click();await s.getByText(/Latest · Buyer/).waitFor();
    await btn(s,'Counteroffer').click();await btn(s,'Suggest terms').click();
    await btn(s,'Apply suggestion').click();await btn(s,'Replace terms').click();
    await btn(s,'Send counteroffer').click();await btn(s,'Confirm and send').click();
    await toast(s,'Counteroffer submitted.');
    await btn(p,'Accept offer').waitFor();
    assert.equal(deals(),'0');await inventory(item.id,100,0);
    await btn(p,'Accept offer').click();await btn(p,'Accept & reserve').click();
    await p.waitForURL('**/deals/*');
    await toast(p,'Offer accepted. Stock reserved.');
    assert.equal(deals(),'1');await inventory(item.id,100,15);
    const demand=async()=>+(await call('buyer','requirements/'+req.id)).outstandingQuantity;
    assert.equal(await demand(),0);
    await listen(p);
    await s.goto(p.url());
    await btn(s,'Cancel deal').click();
    await btn(s.getByRole('dialog'),'Cancel deal').click();
    await toast(s,'Deal cancelled. Reserved stock released.');
    await btn(p,'Cancel deal').waitFor({state:'hidden'});
    await p.getByText(/cancelled/i).first().waitFor();
    await inventory(item.id,100,0);assert.equal(await demand(),15);
    const next=await call('buyer','offers',{...pair,quantity:'15',pricePerUnit:'12'},201);
    const deal=await call('supplier','offers/'+next.id+'/accept',{reviewToken:next.reviewToken},201);
    await s.goto(ui+'/deals/'+deal.id);
    await btn(s,'Mark completed').click();
    await btn(s.getByRole('dialog'),'Complete deal').click();
    await toast(s,'Deal completed. Stock updated.');
    await call('buyer','deals/'+deal.id+'/complete',{},409);
    await inventory(item.id,85,0);assert.equal(await demand(),0);
    for(const reject of [true,false]){
      const bid=await call('buyer','offers',{listingId:item.id,quantity:'2',pricePerUnit:'12'},201);
      const actor=reject?s:p;
      await actor.goto(ui+'/offers/'+bid.id);
      await btn(actor,reject?'Reject':'Withdraw offer').click();
      await btn(actor.getByRole('dialog'),reject?'Reject offer':'Withdraw').click();
      await toast(actor,reject?'Offer rejected.':'Offer withdrawn.');
      assert.equal((await call('buyer','offers/'+bid.id)).revisions.at(-1).status,reject?'REJECTED':'WITHDRAWN');
    }
    await inventory(item.id,85,0);
  });
  await group('voice',async()=>{await (await import('./ai5.mjs')).verify(fixture,'browser');});
  await group('help',async()=>{
    const p=await open('other','/',375);
    await p.getByText('Learn how to use WasteTrade AI').click();
    const box=p.locator('details').filter({hasText:'Learn how to use WasteTrade AI'});
    const topic=box.getByLabel('Topic');
    assert.equal(await topic.locator('option').count(),6);
    const language=box.getByLabel('Video language');
    const video=box.locator('video');
    for(const [width,code,word] of [[375,'en-IN','copper'],[375,'hi-IN','कॉपर'],[1280,'en-IN','copper']]){
      await p.setViewportSize({width,height:800});
      await language.selectOption(code);
      await fit(p);
      await video.evaluate(v=>{v.muted=true;return v.play()});
      await p.waitForFunction(lang=>{
        const v=document.querySelector('details video');
        const t=v?.textTracks[0];
        return v?.currentTime>0.2 && v.getVideoPlaybackQuality().totalVideoFrames>0 &&
          t?.language===lang && t.mode==='showing' && t.cues?.length===5;
      },code,{timeout:8000});
      assert.ok(await video.evaluate((v,w)=>v.textTracks[0].cues[2].text.includes(w),word));
      await box.locator('summary').click();
      await p.waitForFunction(()=>document.querySelector('details video')?.paused);
      await box.locator('summary').click();
    }
    await p.setViewportSize({width:375,height:800});
    for(const [i,path] of ['dashboard','listings/new','requirements/new','matches','offers','listings/new'].entries()){
      await topic.selectOption(String(i));
      assert.equal(await box.locator('video').count(),i===0?1:0);
      assert.equal(await box.getByRole('link').getAttribute('href'),'/'+path);
      await fit(p);
    }
    await box.getByRole('link').click();await p.waitForURL('**/listings/new');
  });
  await group('dictate',async()=>{
    setTime('2028-02-28T10:00:00Z');
    for(const [actor,path,key,fields] of [['other','listings','lst',listing('Copper')],['buyer','requirements','req',need]]){
      const d=await call(actor,path,fields,201);
      for(const suffix of ['new',d.id+'/edit']){
        const p=await open(actor,'/'+path+'/'+suffix,suffix==='new'?375:1200);
        const notes=p.getByRole('region',{name:'Notes tools'});
        const ai=p.getByRole('group',{name:'Create with AI'});
        const desc=p.locator('#'+key+'-description');
        const smart=notes.getByRole('checkbox',{name:/Smart dictation/});
        if(suffix==='new'){
          const fresh=btn(p,'Start fresh');
          await p.locator('#'+key+'-description:enabled').or(fresh).first().waitFor();
          if(await fresh.isVisible())await fresh.click();
        }
        await desc.fill('Private notes');
        await smart.check();
        const before=dictation.count;
        dictation.mode=suffix==='new'?'ok':'hint';
        if(suffix!=='new'){
          await notes.getByText('Help spell a place or material (optional)').click();
          await notes.getByLabel('Correct spelling').fill('Pune');
          await notes.getByLabel('Previously heard as (optional)').fill('Pun');
        }
        if(suffix==='new'){
          await btn(notes,'Record voice').click();await notes.getByText(/0:01 \/ 0:30/).waitFor();
          await btn(notes,'Stop recording').click();
        }else await upload(notes);
        const text=notes.getByLabel('Dictation preview');
        await text.waitFor();
        assert.equal(await text.inputValue(),'500 kg copper in Pune at ₹12.');
        assert.equal(await desc.inputValue(),'Private notes');
        await notes.getByText('Compare original transcript').click();
        await notes.getByText(/Um, 500 kg/).waitFor();
        await text.fill('Edited 500 kg');await btn(notes,'Append').click();
        assert.equal(await desc.inputValue(),'Private notes\nEdited 500 kg');
        if(!await ai.locator('textarea').first().isVisible())await ai.getByRole('button',{name:/Create with AI/}).click();
        await ai.getByRole('checkbox',{name:/Smart dictation/}).check();
        dictation.mode='raw';await upload(ai);
        await ai.getByText(/Cleanup unavailable/).waitFor();await btn(ai,'Keep original').click();
        assert.equal(await ai.locator('textarea').first().inputValue(),'');
        assert.equal(dictation.count,before+2);
        assert.equal(await p.inputValue('#'+key+'-material'),suffix==='new'?'':'Copper');
        if(path==='listings'&&suffix==='new'){
          dictation.mode='failure';await upload(notes);await btn(notes,'Retry dictation').waitFor();
          dictation.mode='delay';await btn(notes,'Retry dictation').click();
          await notes.getByText('Cleaning dictation…').waitFor();
          await btn(notes,'Cancel').click();await desc.fill('Manual edit');
          await p.waitForTimeout(1400);assert.equal(await text.count(),0);
          assert.equal(await desc.inputValue(),'Manual edit');
          await smart.uncheck();await upload(notes);await notes.getByLabel('Transcript preview').waitFor();
          await btn(notes,'Keep original').click();
        }
        await fit(p);await p.close();
        console.log('PASS smart dictation',path,suffix==='new'?'create':'edit');
      }
    }
  });
  await group('reports',async()=>{
    setTime('2028-02-28T10:00:00Z');
    const item=await publish('supplier','listings',listing('Test alloy'));
    const req=await publish('buyer','requirements',{...need,material:'Test alloy'});
    const accept=async quantity=>{
      const bid=await call('buyer','offers',{listingId:item.id,requirementId:req.id,quantity,pricePerUnit:'12'},201);
      return call('supplier','offers/'+bid.id+'/accept',{reviewToken:bid.reviewToken},201);
    };
    const deal=await accept('15');
    const base='dashboard/reports?role=SUPPLIER&kind=';
    const inventory=await call('supplier',base+'INVENTORY');
    const row=inventory.tables[0].rows.find(r=>r[0]==='Test alloy');
    assert.deepEqual(row.slice(3,6).map(Number),[100,15,85]);
    assert.ok(!JSON.stringify(await call('other',base+'INVENTORY&businessId='+item.businessId)).includes('Test alloy'));
    await call('anon',base+'INVENTORY',undefined,401);
    await call('supplier',base+'PURCHASES',undefined,400);
    await call('supplier',base+'SALES&from=2026-05-10&to=2026-01-01',undefined,400);
    const p=await open('buyer','/dashboard?view=buyer',375);
    const reports=p.locator('details').filter({hasText:'Business reports'});
    await reports.locator('summary').first().click();
    await btn(reports,'Preview report').click();
    await reports.getByText('Test alloy',{exact:true}).waitFor();
    assert.equal(await btn(p,'Generate AI Insights').count(),1);
    assert.equal(Number(await reports.locator('tr').filter({hasText:'Test alloy'}).locator('td').nth(5).innerText()),35);
    await fit(p);
    await call('supplier','deals/'+deal.id+'/complete',{});
    const day=sql("select (updated_at at time zone 'Asia/Kolkata')::date from deals where id='"+deal.id+"'");
    const range='&from='+day+'&to='+day;
    const sales=await call('supplier',base+'SALES'+range);
    assert.deepEqual(sales.tables[1].rows,[['COMPLETED','1','180.00']]);
    assert.doesNotMatch(JSON.stringify(sales),/businessId|buyer@example|description|reviewToken|location|Pune/i);
    const second=await publish('supplier','listings',listing('Other batch'));
    await offer('buyer',second.id,3);
    const pendingDay=sql("select (created_at at time zone 'Asia/Kolkata')::date from offers where listing_id='"+second.id+"'");
    const summary=await call('supplier',base+'NEGOTIATIONS&from='+pendingDay+'&to='+pendingDay);
    assert.deepEqual(summary.tables[0].rows,[['METAL','1']]);
    await reports.getByLabel('Report type').selectOption('MONTHLY');
    await reports.getByLabel('Activity month').fill(day.slice(0,7));
    await btn(reports,'Preview report').click();await reports.getByText('Agreed INR').waitFor();
    await fit(p);
    const file=p.waitForEvent('download');await btn(reports,'Download source CSV').click();
    const source=await (await import('node:fs/promises')).readFile(await (await file).path(),'utf8');
    assert.match(source,/COMPLETED","1","180.00/);
    await reports.getByText('Prepare a report in Indus Cowork').click();
    // Capture what the control would copy without touching the user's system clipboard.
    await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.brief=text;}}}));
    await btn(reports,'Copy brief').click();
    await reports.getByText('Brief copied.').waitFor();
    const brief=await p.evaluate(()=>window.brief);
    assert.equal(brief,await reports.getByLabel('Cowork brief').inputValue());
    assert.match(brief,/buyer monthly report/);
    assert.match(brief,/zero confirmed with positive completed is valid/);
    assert.doesNotMatch(brief,/Test alloy|180\.00|email|businessId|reviewToken/);
    assert.doesNotMatch(source,/reviewToken|businessId|@example|Pune|Buyer specification/);
    assert.equal(await reports.getByRole('link').getAttribute('href'),'https://indus.sarvam.ai/indus');
    await p.close();
    const s=await open('supplier','/dashboard?view=supplier');
    await s.getByText('Business reports',{exact:true}).click();await btn(s,'Preview report').click();
    await s.getByText('Current supply',{exact:true}).waitFor();await fit(s);
  });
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
      await p.goto(ui+path);await p.getByRole('region',{name:'Notes tools'}).waitFor();
      assert.equal(await p.getByRole('checkbox',{name:/Smart dictation/}).count(),0);
      await btn(p,'AI Assistant').click();await modal.getByText(/Chat is currently unavailable/).waitFor();
      await btn(modal,'Close assistant').click();
    }
  });
  await group('production',async()=>{
    assert.ok(process.argv.includes('--production-ui'));
    const p=await open('buyer','/profile?diagnostics');
    await p.getByRole('heading',{name:'Your account'}).waitFor();
    assert.equal(await p.getByText(/Local update settings|Optional AI features/).count(),0);
    const streams=[];
    p.on('request',r=>{if(r.url().endsWith('/api/v1/live'))streams.push(r);});
    await p.goto(ui+'/marketplace');
    await btn(p,'Filters').click();
    await p.locator('dialog[open] [name=windowFrom]').waitFor();
    assert.equal(streams.length,1);
    streams.length=0;
    // Simulate an older API or a proxy that strips the capability header.
    await p.route('**/api/v1/users/me',async route=>{
      const response=await route.fetch();
      const headers=response.headers();
      delete headers['x-market-evaluation'];
      await route.fulfill({response,headers});
    });
    await p.reload();
    await btn(p,'Filters').click();
    await p.locator('dialog[open] [name=city]').waitFor();
    assert.equal(await p.locator('[name=windowFrom]').count(),0);
    assert.equal(streams.length,0);
  });
  if(selected.includes('live'))await live({...fixture,mode:selected.includes('modules')?'sse,poll,calendar':'trade,sse,poll,calendar'});
  await group('transfer',async()=>{
    setTime('2028-02-28T10:00:00Z');
    for(const [actor,path,key] of [['supplier','listings','lst'],['buyer','requirements','req']]){
      const p=await open(actor,'/'+path+'/new',key==='lst'?390:1280);
      const ai=p.getByRole('group',{name:'Create with AI'});
      const isCheck=r=>r.method()==='POST'&&r.url().endsWith('/ai/consistency');
      let checks=0;
      p.on('request',r=>{if(isCheck(r))checks++;});
      await ai.locator('textarea').first().fill('Copper mixed sample');
      const pending=p.waitForRequest(isCheck);
      consistencyMode('delay');
      await btn(ai,'Generate draft').click();
      await pending;
      if(key==='req')await btn(ai,'Change to Metal').waitFor();
      await btn(ai,'Apply suggestions').click();
      await btn(p,'Change to Metal').click();
      await p.waitForTimeout(1000);
      assert.equal(await p.inputValue('#'+key+'-category'),'METAL');
      assert.equal(checks,1);
      await p.getByRole('link',{name:'Back to '+path}).click();
      await btn(p,'Discard & leave').click();
      await p.waitForURL('**/'+path);
      await p.close();
    }
    const draft=await call('supplier','listings',listing('Photo example'),201);
    const p=await open('supplier','/listings/'+draft.id+'/edit');
    await p.locator('input[accept^="image/jpeg"]').setInputFiles({name:'sample.png',mimeType:'image/png',
      buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')});
    await toast(p,'Listing photo uploaded.');
    await p.goto(ui+'/listings?view=drafts&q=Photo');
    await btn(p,'Delete').click();
    await btn(p,'Delete draft').click();
    await toast(p,'Draft listing deleted.');
  });
  await group('manual',async()=>{
    setTime('2028-02-28T10:00:00Z');
    for(const [path,actor,key,title] of [['listings','supplier','lst','Listing'],['requirements','buyer','req','Requirement']]){
      const supply=key==='lst';
      const p=await open(actor,'/'+path+'/new',supply?390:768);
      const field=k=>p.locator('#'+key+'-'+k);
      const material=field('material'),category=field('category');
      const region=p.getByRole('region',{name:'Notifications'});
      const checks=[];
      const isCheck=r=>r.method()==='POST'&&r.url().endsWith('/ai/consistency');
      p.on('request',r=>{if(isCheck(r))checks.push(r.postDataJSON());});
      await material.fill('C');
      await category.selectOption('PLASTIC');
      await p.waitForTimeout(950);
      assert.equal(checks.length,0);
      await btn(p,'Save draft').click();
      await p.getByText(/Please review the highlighted fields/).first().waitFor();
      assert.equal(await region.locator('button').count(),0);
      await material.fill('');
      await material.pressSequentially('Copper scrap',{delay:30});
      await btn(p,'Change to Metal').waitFor();
      assert.equal(checks.length,1);
      assert.equal(checks[0].description,undefined);
      assert.equal(checks[0].recordId,undefined);
      await field('qty').fill('25');
      await field('location').fill('Pune');
      if(supply)await field('price').fill('10');
      else {await field('min-price').fill('10');await field('max-price').fill('15');}
      await btn(p,'Keep original').click();
      await p.waitForTimeout(900);
      assert.equal(await category.inputValue(),'PLASTIC');
      assert.equal(await btn(p,'Change to Metal').count(),0);
      assert.equal(checks.length,1);
      await material.fill('Cardboard');
      await category.selectOption('METAL');
      await btn(p,'Change to Paper & Cardboard').click();
      assert.equal(await category.inputValue(),'PAPER');
      assert.equal(await field('qty').inputValue(),'25');
      assert.equal(await material.inputValue(),'Cardboard');
      assert.equal(await field('location').inputValue(),'Pune');
      await p.waitForTimeout(900);assert.equal(checks.length,2);
      const save=p.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/'+path&&r.request().method()==='POST');
      await btn(p,'Save draft').click();
      const record=await (await save).json();
      await p.waitForURL('**/'+record.id+'/edit');
      await toast(p,title+' draft saved.',!supply);
      await p.waitForTimeout(900);
      assert.equal(checks.length,2);
      const read=()=>call(actor,path+'/'+record.id);
      assert.equal((await read()).category,'PAPER');
      await category.selectOption('METAL');
      await btn(p,'Change to Paper & Cardboard').waitFor();
      assert.equal(checks.at(-1).recordId,record.id);
      await material.fill('Cotton fabric');
      assert.equal(await btn(p,'Change to Paper & Cardboard').count(),0);
      await btn(p,'Change to Textile').click();
      assert.equal(await category.inputValue(),'TEXTILE');
      for(const name of ['Mixed waste','Cotton fabric']){
        const done=p.waitForResponse(r=>isCheck(r.request()));
        await material.fill(name);
        const report=await (await done).json();
        assert.equal(report.findings[0].code,name==='Mixed waste'?'INSUFFICIENT':'CONSISTENT');
        assert.equal(await btn(p,'Keep original').count(),0);
      }
      consistencyMode('delay');
      const started=p.waitForRequest(isCheck);
      await material.fill('Delayed sample');
      await started;
      await material.fill('Copper scrap');
      await category.selectOption('PLASTIC');
      await btn(p,'Change to Metal').click();
      await p.waitForTimeout(1000);
      assert.equal(await category.inputValue(),'METAL');
      assert.equal(await btn(p,'Keep original').count(),0);
      consistencyMode('providerOff');
      const failed=p.waitForResponse(r=>isCheck(r.request()));
      await material.fill('Manual copper');
      assert.equal((await failed).status(),503);
      assert.equal(await region.locator('button').count(),0);
      await btn(p,'Save changes').click();
      await toast(p,title+' updated.');
      assert.equal((await read()).material,'Manual copper');
      await btn(p,'Publish '+title.toLowerCase()).click();
      await btn(p,'Publish').click();
      await toast(p,title+' published.');
      assert.equal((await read()).status,'ACTIVE');
      assert.equal(checks.length,9);
      await p.setViewportSize({width:1280,height:680});
      await p.goto(ui+'/'+path+'?view=all&q=Manual');
      if(supply){
        await btn(p,'Pause').click();await toast(p,'Listing paused.');
        assert.equal((await read()).status,'PAUSED');
        await btn(p,'Resume').click();await toast(p,'Listing resumed.');
        assert.equal((await read()).status,'ACTIVE');
      }
      await btn(p,'Close').click();
      await btn(p,'Close '+title.toLowerCase()).click();
      await toast(p,title+' closed.');
      assert.equal((await read()).status,'CLOSED');
      await p.goto(ui+'/'+path+'?view='+(supply?'history':'closed')+'&q=Manual');
      await p.getByText('Manual copper',{exact:true}).first().waitFor();
      await fit(p);
      console.log('PASS manual',path,'new, edit, checks, draft, update, publish, close, history');
      await p.close();
    }
  });
  await group('prism',async()=>{
    setTime('2028-02-28T10:00:00Z');
    for(const [path,actor,key] of [['listings','supplier','lst'],['requirements','buyer','req']]){
      const p=await open(actor,'/'+path+'/new',key==='lst'?390:1280);
      const ai=p.getByRole('group',{name:'Create with AI'});
      const field=k=>p.locator('#'+key+'-'+k);
      const category=ai.getByLabel('Suggested category',{exact:true});
      const material=ai.getByLabel('Suggested material',{exact:true});
      const change=btn(ai,'Change to Metal');
      const keep=btn(ai,'Keep original');
      const isCheck=r=>r.method()==='POST'&&r.url().endsWith('/ai/consistency');
      let checks=0,unexpected=0;
      p.on('request',r=>{
        if(isCheck(r))checks++;
        if(r.url().endsWith('/live/calendar')||r.url().includes('withCalendar='))unexpected++;
      });
      await field('material').waitFor();
      for(const width of [390,768,1280]){
        await p.setViewportSize({width,height:760});
        const header=p.locator('header').first();
        assert.equal(await header.evaluate(el=>el.offsetHeight),64);
        assert.equal(await p.locator('aside[aria-label="Market updates"]').count(),0);
        assert.equal(await btn(header,'Dismiss').count(),0);
        assert.equal(await header.locator('a[href="/profile"]').isVisible(),width>=640);
        assert.equal(await btn(header,'Open navigation menu').isVisible(),width<1024);
        await fit(p);
      }
      await p.setViewportSize({width:key==='lst'?390:768,height:760});
      assert.equal(await btn(p,'Check consistency').count(),0);
      await field('material').fill('Manual copper');
      await p.waitForTimeout(1100);
      assert.equal(checks,1);
      const before=sql('select count(*) from '+path);
      const generate=async (fault,extra='')=>{
        const prior=checks;
        await ai.locator('textarea').first().fill(fault?'Copper mixed sample '+extra:'Copper wire');
        consistencyMode(fault);
        const pending=fault==='delay'?p.waitForRequest(isCheck):p.waitForResponse(r=>isCheck(r.request()));
        await btn(ai,'Generate draft').click();
        const response=await pending;
        if(fault!=='delay')assert.equal(response.status(),fault==='providerOff'?503:200);
        await material.waitFor();
        assert.equal(checks,prior+1);
        assert.equal(await field('material').inputValue(),'Manual copper');
      };
      await generate('');
      assert.equal(await keep.count(),0);
      await generate('mismatch');
      await change.waitFor();await fit(p);
      assert.equal(await category.inputValue(),'PLASTIC');
      await keep.click();
      assert.equal(await category.inputValue(),'PLASTIC');
      assert.equal(await change.count(),0);
      await generate('mismatch','second batch');
      await change.click();
      assert.equal(await category.inputValue(),'METAL');
      assert.equal(await field('material').inputValue(),'Manual copper');
      await generate('notes');
      await ai.getByText(/These notes may describe/).waitFor();
      await keep.click();
      await generate('delay');
      await material.fill('Fresh edit');
      await category.selectOption('METAL');
      await p.waitForTimeout(1250);
      assert.equal(await material.inputValue(),'Fresh edit');
      assert.equal(await keep.count(),0);
      await generate('providerOff');
      await material.fill('Manual revision');
      await category.selectOption('METAL');
      const beforeTransfer=checks;
      await btn(ai,'Apply suggestions').click();
      await p.waitForTimeout(1200);
      assert.equal(checks,beforeTransfer+1);
      assert.equal(await field('material').inputValue(),'Manual revision');
      assert.equal(await field('category').inputValue(),'METAL');
      assert.equal(sql('select count(*) from '+path),before);
      await field('location').fill('Pune');
      if(key==='lst')await field('price').fill('10');
      else {await field('min-price').fill('10');await field('max-price').fill('15');}
      const saved=p.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/'+path&&r.request().method()==='POST');
      await btn(p,'Save draft').click();
      const result=await saved;assert.ok(result.ok());
      const record=await result.json();
      await p.waitForURL('**/'+record.id+'/edit');
      assert.equal((await call(actor,path+'/'+record.id)).material,'Manual revision');
      // After the redirect, the editor checks private recovery for the new record.
      // Use the native enabled state, including the outer fieldset around the form.
      const publish=btn(p,key==='lst'?'Publish listing':'Publish requirement');
      await publish.and(p.locator('button:enabled')).click();
      const confirm=btn(p.getByRole('dialog'),'Publish');
      await confirm.waitFor();
      const [published]=await Promise.all([
        p.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/'+record.id+'/publish')&&r.request().method()==='POST'),
        confirm.click()
      ]);
      assert.equal(published.status(),200);
      assert.equal((await call(actor,path+'/'+record.id)).status,'ACTIVE');
      assert.equal(checks,9);assert.equal(unexpected,0);
      console.log('PASS',path,'clean header, automatic checks, keep/change, stale, unavailable, explicit draft save and publish');
      await p.close();
    }
  });
  await group('localized',async()=>{
    const item=await publish('supplier','listings',listing('Copper'));
    const demand=await publish('buyer','requirements',need);
    const p=await open('buyer','/listings/'+item.id,768);
    let translations=0;
    p.on('request',r=>{if(r.method()==='POST' && r.url().endsWith('/ai/translate'))translations++;});
    for(const url of ['/listings/'+item.id,'/requirements/'+demand.id]){
      if(!p.url().endsWith(url))await p.goto(ui+url);
      const details=p.locator('details').filter({hasText:'Translate material name'});
      await details.locator('summary').click();
      const before=translations;
      await details.getByLabel('Target language').selectOption('hi-IN');
      await btn(details,'Translate name').click();
      await details.getByText('तांबा Copper',{exact:true}).waitFor();
      await details.getByLabel('Target language').selectOption('te-IN');
      await details.getByLabel('Target language').selectOption('hi-IN');
      await details.getByText('तांबा Copper',{exact:true}).waitFor();
      assert.equal(translations,before+1);
      assert.equal(await p.locator('h1').first().innerText(),'Copper');
      await fit(p);
    }
    for(const path of ['/marketplace','/listings','/requirements','/matches?requirementId='+demand.id]){
      await p.goto(ui+path);
      await p.getByLabel('Sort by',{exact:true}).selectOption('price_asc');
      const modal=p.locator('dialog[open]');
      await modal.locator('[name=unit]').selectOption('KG');
      await modal.locator('[name=city]').fill('Pune');
      await btn(modal,'Apply filters').click();
      await p.waitForURL(u=>u.searchParams.get('city')==='Pune' && u.searchParams.get('sort')==='price_asc');
      await btn(p,'Remove Unit').click();
      await p.waitForURL(u=>!u.searchParams.has('unit')&&!u.searchParams.has('sort'));
      await btn(p,'Clear all').click();
      await p.waitForURL(u=>!u.searchParams.has('city'));await fit(p);
    }
    for(const path of ['/deals','/offers']){
      await p.goto(ui+path);
      await btn(p,'Filters').click();
      const modal=p.locator('dialog[open]');
      await modal.locator('[name=material]').fill('Copper');
      await modal.locator('[name=role]').selectOption('buyer');
      await btn(modal,'Apply filters').click();
      await p.waitForURL(u=>u.searchParams.get('material')==='Copper'&&u.searchParams.get('role')==='buyer');
      await btn(p,'Clear all').click();
      await p.waitForURL(u=>!u.searchParams.has('material'));await fit(p);
    }
  });
  await group('discovery',async()=>{
    const categories=['METAL','PLASTIC','PAPER','TEXTILE','GLASS','E_WASTE','RUBBER','WOOD','ORGANIC_WASTE','CONSTRUCTION_WASTE','OTHER'];
    const materials=['Copper','PET','Cartons','Cotton','Glass jars','Recovered cases','Rubber mats','Timber','Compost','Clean bricks','Ceramic tiles'];
    assert.equal(sql("select count(*) from flyway_schema_history where version='6' and success"),'1');
    await call('supplier','listings',{...listing('Unknown'),category:'UNLISTED'},400);
    await call('supplier','listings',{...listing('Asbestos'),category:'CONSTRUCTION_WASTE'},400);
    let selected;
    for(const [i,category] of categories.entries()){
      const material=materials[i];
      const l=await publish('supplier','listings',{...listing(material),category});
      const r=await publish('buyer','requirements',{...need,material,category});
      const result=await call('buyer','marketplace?category='+category);
      assert.ok(result.items.some(item=>item.id===l.id && item.category===category));
      assert.ok(result.items.every(item=>item.category===category));
      const linked=await call('buyer','matches?requirementId='+r.id+'&category='+category);
      assert.ok(linked.items.some(item=>item.listing.id===l.id));
      if(category==='GLASS')selected=r;
    }
    for(let i=0;i<13;i++) await publish('supplier','listings',{...listing('Glass jars'),category:'GLASS',pricePerUnit:String(14+i)});
    for(const route of ['matches?requirementId='+selected.id,'matches/eligible?scope=all']){
      const result=await call('buyer',route+'&category=GLASS&unit=KG&minQuantity=10&sort=price_desc&page=1&size=12');
      assert.equal(result.totalElements,14);
      assert.deepEqual(result.items.map(x=>(x.match||x).listing.pricePerUnit),['14.00','12.00']);
      assert.equal((await call('buyer',route+'&category=GLASS&city=Nowhere')).totalElements,0);
    }
    const p=await open('buyer','/marketplace',1440);
    await p.locator('.material-card').first().waitFor();
    const language=p.locator('header select').first();
    const choose=async code=>{
      await language.selectOption(code);
      await p.waitForFunction(c=>document.documentElement.lang===c,code);
      await fit(p);
    };
    const snap=async name=>{if(process.env.WT_UI_CAPTURE==='1') await p.screenshot({path:'target/locale/'+name+'.png'});};
    await snap('market');
    await p.getByLabel('Filter by material category').selectOption('GLASS');
    await p.waitForURL(u=>u.searchParams.get('category')==='GLASS');
    await p.getByText('Glass', {exact:true}).first().waitFor({state:'attached'});
    await btn(p,'Filters').click();
    const form=p.locator('dialog[open]');
    await form.locator('[name=unit]').selectOption('KG');
    await form.locator('[name=minPrice]').fill('20');
    await snap('advanced');
    assert.equal(await form.locator('[name=unit]').inputValue(),'KG');
    await btn(form,'Apply filters').click();
    await snap('submitted');
    await p.waitForURL(u=>u.searchParams.get('minPrice')==='20');
    await p.waitForFunction(()=>document.querySelectorAll('.material-card').length===7);
    await p.getByLabel('Sort by',{exact:true}).selectOption('price_desc');
    await p.waitForURL(/sort=price_desc/);
    await p.locator('.material-card').first().getByText(/26\.00/).waitFor();
    await p.setViewportSize({width:390,height:810});
    const url=p.url();
    for(const code of ['te','hi','ta','kn','ml','mr','gu','bn','pa','or']){
      await choose(code);
      assert.equal(p.url(),url);
      assert.doesNotMatch(await p.locator('h1').first().innerText(),/Marketplace/);
      const labels=await p.locator('.discovery-tools select').first().locator('option').allTextContents();
      assert.equal(labels.length,12);
      for(const label of labels)assert.match(label,/[\u0900-\u0D7F]/u,code+' category '+label);
      assert.equal(await p.locator('.material-card h2').first().innerText(),'Glass jars');
      if(code==='te')await snap('telugu');
    }
    await p.reload();
    await p.locator('html[lang="or"] .material-card').first().waitFor();
    await choose('en');
    await btn(p,'Remove Price minimum (INR)').click();
    await p.waitForURL(u=>!u.searchParams.has('minPrice'));
    await btn(p,'Filters').click();await fit(p);await snap('sheet');
    await p.keyboard.press('Escape');
    await btn(p,'Clear all').click();
    await p.waitForURL(u=>!u.searchParams.has('category'));
    await p.goto(ui+'/matches?scope=all');
    await p.getByLabel('Filter by material category').selectOption('GLASS');
    await p.getByText(/14 distinct eligible listings/).waitFor();await fit(p);
    await p.goto(ui+'/listings/new');
    await p.locator('#lst-category').selectOption('OTHER');
    await p.locator('#lst-material').fill('Ceramic tile');
    await choose('hi');
    assert.equal(await p.locator('#lst-material').inputValue(),'Ceramic tile');
    assert.equal(await p.locator('#lst-category').inputValue(),'OTHER');
    assert.equal(await p.locator('#lst-category option').count(),11);
    const guest=await browser.newPage({viewport:{width:1280,height:800}});
    await guest.goto(ui+'/login');await guest.locator('form').waitFor();
    if(process.env.WT_UI_CAPTURE==='1')await guest.screenshot({path:'target/locale/login.png'});
    await guest.locator('select').first().selectOption('te');
    await guest.locator('html[lang=te] form').waitFor();
    await fit(guest);
  });
  assert.deepEqual(errors,[]);
}
