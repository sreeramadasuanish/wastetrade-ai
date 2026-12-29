import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {setTimeout as wait} from 'node:timers/promises';
import {provider as reading} from './ai1.mjs';
import {pdf,provider as editor} from './ai3.mjs';
import {provider as negotiate} from './ai4.mjs';
import {provider as voice} from './ai5.mjs';
export {attach} from './ai5.mjs';

const calls=[],errors=[];
export const dictation={mode:'ok',count:0};
let fault,gate;
let truncate=false;
export function truncateNextInsights(){truncate=true;}
async function until(fn){
  for(let n=0;n<100;n++){if(await fn())return;await wait(50);}
  assert.fail('condition timed out '+errors.join());
}
function hold(){
  let release;
  const before=calls.length;
  gate=new Promise(resolve=>release=resolve);
  return async mutate=>{
    try{await until(()=>calls.length>before);await mutate();}finally{release();}
  };
}

export async function provider(req,res){
  try{
    const parts=[];
    for await(const part of req)parts.push(part);
    const raw=Buffer.concat(parts);
    const replay=Object.assign(Readable.from([raw]),{url:req.url,headers:req.headers,socket:req.socket});
    const path=req.url;
    calls.push(path);
    const problem=fault;fault=undefined;
    if(gate){const g=gate;gate=null;await g;}
    if(problem){res.writeHead(problem);res.end('{}');return;}
    if(path==='/v2/dictate'){
      dictation.count++;
      assert.equal(req.headers['api-subscription-key'],'test-only');
      const body=raw.toString('latin1');
      assert.match(body,/name="file"; filename="recording.wav"/);
      assert.match(body,/name="style"[\s\S]*"preset":"clean"/);
      assert.match(body,/name="language_code"[\s\S]*auto/);
      assert.doesNotMatch(body,/name="model"|Private notes/);
      const mode=dictation.mode;
      if(mode==='hint'){
        assert.match(body,/name="vocabulary"/);
        assert.ok(body.includes('"word":"Pune"') && body.includes('"sounds_like":["Pun"]'));
      }else assert.doesNotMatch(body,/name="vocabulary"/);
      if(mode==='delay')await wait(1100);
      if(mode==='failure'){res.writeHead(503);res.end('{}');return;}
      const transcript=mode==='hint'?'Um, 500 kg copper in Pun at 12 rupees.':'Um, 500 kg copper in Pune at 12 rupees.';
      res.setHeader('content-type','application/json');
      res.end(JSON.stringify({transcript,language_code:'en-IN',text:mode==='raw'?transcript:'500 kg copper in Pune at ₹12.',
        degraded:mode==='raw'?'timeout':null}));
      return;
    }
    if(path.startsWith('/doc-ai/')||path==='/v2/systemone')return editor(replay,res);
    if(path.startsWith('/api/app-runtime/'))return voice(replay,res);
    if(path!=='/v2/chat/completions')return reading(replay,res);
    const {messages,model}=JSON.parse(raw);
    const [system,input]=messages.map(m=>m.content);
    if(model==='sarvam-105b-conversations')return negotiate(replay,res);
    if(system.includes('Classify a WasteTrade')||system.includes('extract structured'))return voice(replay,res);
    if(system.includes('Select the most useful'))return reading(replay,res);
    assert.equal(model,'sarvam-105b');
    assert.equal(req.headers['api-subscription-key'],'test-only');
    assert.ok(!req.headers.authorization);
    const data=JSON.parse(input);
    if(data.facts||data.input?.query){
      const payload=JSON.parse(raw);
      assert.equal(payload.reasoning_effort,null);
      assert.equal(payload.response_format.type,data.facts?'json_schema':'json_object');
      if(data.facts)assert.equal(payload.response_format.json_schema.strict,true);
    }
    if(data.facts){
      const payload=JSON.parse(raw);
      assert.equal(payload.max_tokens,350);
      if(truncate){
        truncate=false;
        res.writeHead(200,{'content-type':'application/json'});
        res.end(JSON.stringify({choices:[{finish_reason:'length',message:{content:'{"items":['}}]}));
        return;
      }
    }
    const result=data.facts?{ids:data.facts.filter(f=>['AVAILABLE','RESERVED','MATCHES','DEMAND','DEADLINE'].includes(f.action))
      .slice(0,4).map(({id})=>id)}:{changes:{q:'Copper',city:'Pune'},issues:[]};
    assert.ok(data.facts||data.input.query);
    res.writeHead(200,{'content-type':'application/json'});
    res.end(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(result)}}]}));
  }catch(e){errors.push(e.message);res.writeHead(500);res.end();}
}

export async function verify({browser,ui,api,call,listing,tokens,publish,offer,inventory,sql,setTime,password}){
  const off=process.argv.includes('--upgrade');
  const phase=process.argv.find(a=>a.startsWith('--only='))?.slice(7);
  const root=api+'/api/v1/';
  const header=a=>({Authorization:'Bearer '+tokens[a]});
  const button=(p,name)=>p.getByRole('button',{name,exact:true}).first();
  const open=async(actor,path,width,setup)=>{
    const page=await browser.newPage({viewport:{width,height:800}});
    page.setDefaultTimeout(14000);
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(t=>localStorage.setItem('wastetrade_access_token',t),tokens[actor]);
    if(setup)await setup(page);
    await page.goto(ui+path);
    await page.locator('main').waitFor();
    return page;
  };
  const fit=async p=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const source=l=>({kind:'LISTING',id:l.id,version:l.updatedAt,sourceLanguageCode:'en-IN',targetLanguageCode:'hi-IN'});
  const speech=async(actor,data)=>{
    const res=await fetch(root+'ai/speech',{method:'POST',headers:{...header(actor),'content-type':'application/json'},body:JSON.stringify(data)});
    assert.equal(res.status,200);assert.ok((await res.arrayBuffer()).byteLength>44);
  };
  const upload=async actor=>{
    const form=new FormData();
    form.append('file',new Blob([pdf(['Copper 12 KG Pune','Second line'])],{type:'application/pdf'}),'private-original.pdf');
    form.append('target','REQUIREMENT');form.append('requestId',randomUUID());
    const res=await fetch(root+'ai/documents',{method:'POST',headers:header(actor),body:form});
    assert.equal(res.status,202);
    return 'ai/documents/'+(await res.json()).id;
  };
  const enabled=await call('buyer','ai/capabilities');
  setTime('2028-02-28T11:00:00Z');
  assert.equal(sql("select count(*) from flyway_schema_history where version='4' and success"),'1');
  assert.equal(sql("select count(*) from flyway_schema_history where version='5' and success"),'1');
  if(off){
    assert.deepEqual(enabled,{descriptions:false,speech:false});
    await call('buyer','ai/marketplace/interpret',{locale:'en-IN',query:'Copper',filters:{}},503);
    const raw=listing('Copper');
    const l=await publish('supplier','listings',raw);
    const p=await open('buyer','/listings/'+l.id+'?offer=1',390);
    await button(p,'AI Assistant').click();
    await p.getByText(/Chat is currently unavailable/).waitFor();
    await button(p,'Close assistant').click();
    await p.locator('#offer-quantity').fill('5');
    for(const label of ['Suggest terms','Start session','Listen','Translate'])assert.equal(await button(p,label).count(),0);
    assert.equal(await p.evaluate(()=>performance.getEntriesByType('resource').filter(r=>r.name.endsWith('/api/v1/live')).length),0);
    await fit(p);
    await button(p,'Send offer').click();await p.waitForURL('**/offers/*');
    assert.equal(sql('select count(*) from offers'),'1');
    await p.close();
    await inventory(l.id,100,0);
    const draft=await call('supplier','listings',raw,201);
    const updated=await call('supplier','listings/'+draft.id,{...raw,quantity:'80',revision:draft.revision},200,'PUT');
    assert.equal(+updated.remainingQuantity,80);
    const deleted=await fetch(root+'listings/'+draft.id,{method:'DELETE',headers:header('supplier')});
    assert.equal(deleted.status,204);
    await call('admin','admin/listings/'+l.id+'/remove',{reason:'Fixture moderation'});
    await call('buyer','listings/'+l.id,undefined,403);
    assert.equal(calls.length,0);
    assert.deepEqual(errors,[]);
    console.log('PASS production SPA, V5 upgrade, manual CRUD, offer, moderation, all switches and live off, zero provider requests');
    return;
  }
  for(const flag of ['descriptions','speech','search','insights','check','documents','negotiation','voice'])assert.equal(enabled[flag],true);
  const check={target:'LISTING',material:'Copper',category:'METAL',description:'Sorted copper',fingerprint:randomUUID()};
  const listingData={...listing('Copper'),description:check.description};
  const disable=(actor,status)=>call('admin','admin/users/'+sql("select id from users where name='"+actor+"'"),{status},200,'PATCH');
  if(phase==='failure'||phase==='recovery'){
    const l=await publish('supplier','listings',listingData);
    let proceed;
    if(phase==='failure'){
    const translate='ai/descriptions/translate';
    for(const [code,expected] of [[401,503],[403,503],[429,429],[503,502]]){
      const before=calls.length;
      fault=code;await call('buyer',translate,source(l),expected);
      assert.equal(calls.length,before+1);
      assert.equal((await call('buyer','listings/'+l.id)).description,listingData.description);
    }
    assert.equal((await call('supplier','ai/consistency',check)).findings[0].code,'CONSISTENT');
    const job=await upload('other');
    assert.equal((await call('other',job)).state,'PROCESSING');
    proceed=hold();
    const pending=call('other',job,undefined,401);
    await proceed(()=>disable('other','DISABLED'));
    await pending;
    assert.equal(calls.filter(s=>s.endsWith('/results')).length,0);
    await disable('other','ACTIVE');
    proceed=hold();
    const abandoned=call('other',job,undefined,410);
    await proceed(async()=>assert.equal((await fetch(root+job,{method:'DELETE',headers:header('other')})).status,204));
    await abandoned;
    assert.equal(calls.filter(s=>s.endsWith('/results')).length,0);
    assert.equal(sql('select count(*) from ai_document_jobs where provider_ref is not null'),'0');
    console.log('PASS provider 401/403/429/503, independent Prism access, delayed account revocation and abandoned job, zero result fetches');

    const view=await open('member','/dashboard?view=supplier',1280);
    const launch=button(view,'AI Assistant');
    await launch.click();
    const input=view.getByLabel('Ask a question');
    await input.fill('my stock');await input.press('Enter');
    await view.getByText(/100.000 KG available/).waitFor();
    const prior=calls.length;
    proceed=hold();
    await input.fill('make listing');await input.press('Enter');
    await proceed(()=>disable('member','DISABLED'));
    await view.waitForURL('**/login*');
    assert.equal(calls.length,prior+1);
    assert.equal(await view.getByText('Review in editor').count(),0);
    await view.close();
    console.log('PASS member stock, revoked voice session and no downstream draft call');
    }
    const contact=await open('supplier','/dashboard?view=supplier',1280);
    proceed=hold();
    await button(contact,'Generate AI Insights').click();
    await proceed(async()=>{
      await button(contact,'Sign out').click();
      await contact.waitForURL('**/login*');
    });
    assert.equal(await contact.evaluate(()=>localStorage.getItem('wastetrade_access_token')),null);
    await contact.fill('#login-email','other@example.org');
    await contact.fill('#login-password',password);
    await contact.locator('#login-password').press('Enter');
    await contact.waitForURL(url=>url.pathname!=='/login');
    await contact.getByText('Fixture other',{exact:true}).first().waitFor();
    await button(contact,'Generate AI Insights').waitFor();
    assert.equal(await contact.getByText('Outdated insights').count(),0);
    await contact.close();
    console.log('PASS logout in flight and fresh account');
    let breakStream;
    const held=new Promise(resolve=>breakStream=resolve);
    let intercepted=0;
    const page=await open('supplier','/dashboard?view=supplier',1280,async p=>{
      await p.route('**/api/v1/live',async route=>{intercepted++;await held;await route.abort();});
    });
    const generate=button(page,'Generate AI Insights');
    await generate.waitFor();await until(()=>intercepted>0);
    const before=calls.length;
    const result=page.waitForResponse(r=>r.url().endsWith('/ai/dashboard/insights') && r.request().method()==='POST');
    proceed=hold();
    await generate.click();
    await proceed(async()=>{
      await call('supplier','listings/'+l.id+'/pause',{});
      const fresh=page.waitForResponse(r=>r.url().endsWith('/api/v1/dashboard')&&r.status()===200);
      breakStream();await fresh;
    });
    assert.equal((await result).status(),409);
    assert.equal(await page.getByText(/100 KG available now/).count(),0);
    assert.equal(calls.length,before+1);
    await call('supplier','listings/'+l.id+'/resume',{});
    await page.waitForResponse(r=>r.url().endsWith('/api/v1/dashboard')&&r.status()===200);
    assert.equal(calls.length,before+1);
    assert.equal(await page.evaluate(()=>performance.getEntriesByType('navigation').length),1);
    await page.close();
    console.log('PASS fallback during inference, no stale dashboard, automatic reconciliation without paid regeneration or reload');
    assert.deepEqual(errors,[]);return;
  }
  if(phase==='cross'){
    const a=await publish('supplier','listings',listingData);
    const b=await publish('other','listings',listingData);
    const req=await publish('buyer','requirements',{material:'Copper',minimumQuality:'B',quantity:'100',category:'METAL',
      unit:'KG',minPrice:'1',maxPrice:'20',location:'Pune',requiredBy:'2028-03-01'});
    const p=await open('buyer','/matches?requirementId='+req.id,390);
    const control=button(p,'AI Assistant');
    await button(p,'Explain match').waitFor();
    await button(p,'Explain match').click();
    await p.getByText('Match explanation',{exact:true}).waitFor();
    await button(p,'Listen').click();
    await button(p,'Pause audio').waitFor();
    await p.evaluate(()=>window.scrollTo(0,220));
    const top=await p.evaluate(()=>scrollY);
    assert.ok(top>0);
    await p.keyboard.press('Tab');
    await p.evaluate(y=>window.scrollTo(0,y),top);
    await control.focus();
    assert.ok(await control.evaluate(el=>el===document.activeElement&&el.matches(':focus-visible')));
    await control.press('Enter');
    const modal=p.getByRole('dialog',{name:'WasteTrade Assistant'});
    const question=modal.getByLabel('Ask a question');
    await question.fill('my matches');await question.press('Enter');
    await modal.getByText(/Distinct matches 2/).waitFor();
    assert.equal(await modal.getByRole('button',{name:'Open matches'}).count(),2);
    assert.ok(await question.isEnabled());
    await fit(p);
    await p.keyboard.press('Escape');
    await modal.waitFor({state:'hidden'});
    await until(()=>control.evaluate(el=>el===document.activeElement));
    assert.equal(await p.evaluate(()=>scrollY),top);
    await control.press('Enter');
    await question.waitFor();
    await question.fill('buyer dashboard');await question.press('Enter');
    await button(modal,'Open matches').last().waitFor();
    await modal.getByText(/distinct eligible listings/).waitFor();
    await modal.getByRole('button',{name:'Open matches'}).last().click();
    await p.waitForURL(url=>url.searchParams.get('scope')==='all');
    await fit(p);await p.close();
    console.log('PASS real match explanation, AI1 audio, voice tool counts, filtered dashboard route, phone keyboard and scroll preservation');
    const idea=async l=>call('buyer','ai/negotiation/suggest',{listingId:l.id,requirementId:req.id,locale:'en-IN'});
    const previews=await Promise.all([idea(a),idea(b)]);
    assert.deepEqual(previews.map(x=>+x.maximum),[100,100]);
    const drafts=await Promise.all([a,b].map(l=>call('buyer','offers',{listingId:l.id,requirementId:req.id,quantity:'70',pricePerUnit:'12'},201)));
    const accept=async(actor,o)=>fetch(root+'offers/'+o.id+'/accept',{method:'POST',headers:{...header(actor),'content-type':'application/json'},
        body:JSON.stringify({reviewToken:o.reviewToken})}).then(x=>x.status);
    const race=await Promise.all([accept('supplier',drafts[0]),accept('other',drafts[1])]);
    assert.deepEqual([...race].sort(),[201,409]);
    const losing=race.indexOf(409);
    const actor=['supplier','other'][losing];
    await inventory(a.id,100,losing===0?0:70);
    await inventory(b.id,100,losing===1?0:70,'other');
    assert.equal(+(await call('buyer','requirements/'+req.id)).outstandingQuantity,30);
    const smaller=await call(actor,'ai/negotiation/suggest',{offerId:drafts[losing].id,locale:'en-IN'});
    assert.equal(+smaller.maximum,30);
    assert.equal(+smaller.terms.quantity,30);
    const independent=await publish('supplier','listings',listingData);
    const competing=await Promise.all(['buyer','other'].map(name=>offer(name,independent.id,70)));
    const responses=await Promise.all(competing.map(o=>accept('supplier',o)));
    assert.deepEqual(responses.sort(),[201,409]);
    await inventory(independent.id,100,70);
    console.log('PASS competing linked suppliers and independent buyers, one reservation each, refreshed smaller counter');
    assert.deepEqual(errors,[]);return;
  }
  const supplierDraft=await call('supplier','ai/draft',{targetType:'LISTING',text:'Copper 100 kg in Pune'});
  assert.equal(supplierDraft.material,'Copper');
  assert.equal((await call('supplier','ai/consistency',check)).findings[0].code,'CONSISTENT');
  assert.equal(sql('select count(*) from listings'),'0');
  const l=await publish('supplier','listings',{...listingData,material:supplierDraft.material});
  const form=new FormData();
  form.append('file',new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64')],{type:'image/png'}),'sample.png');
  const image=root+'listings/'+l.id+'/image';
  assert.equal((await fetch(image,{method:'POST',body:form,headers:header('supplier')})).status,200);
  assert.equal((await fetch(image,{headers:header('buyer')})).status,200);
  assert.equal((await fetch(image)).status,401);
  const saved=await call('buyer','listings/'+l.id);
  const paid=calls.length;
  const translated=await call('buyer','ai/descriptions/translate',source(saved));
  await speech('buyer',{...source(saved),translationId:translated.translationId});
  assert.deepEqual(calls.slice(paid),['/translate','/text-to-speech']);
  assert.equal(saved.description,(await call('supplier','listings/'+l.id)).description);
  console.log('PASS typed extraction, Prism, publication, protected image, Mayura and Bulbul with one call each');
  const start=calls.length;
  const path=await upload('buyer');
  await call('supplier',path,undefined,404);
  assert.equal((await call('buyer',path)).state,'PROCESSING');
  const output=await call('buyer',path);
  const rows=output.rows.map(({key,fields})=>({key,fields}));
  assert.equal(rows.length,2);
  Object.assign(rows[0].fields,{requiredFrom:'2028-02-29',requiredBy:'2028-03-02'});
  const confirm={requestId:randomUUID(),confirmed:true,rows};
  const write=body=>call('buyer',path+'/drafts',body);
  const first=await write(confirm);
  assert.ok(first[0].draftId && first[1].error);
  rows[1].fields={...rows[0].fields,material:'Wire'};
  const retry={...confirm,requestId:randomUUID()};
  const [second,replayed]=await Promise.all([write(retry),write(retry)]);
  assert.deepEqual(second,replayed);assert.equal(second[0].draftId,first[0].draftId);
  assert.ok(second[1].draftId);
  assert.equal(sql("select count(*) from requirements where status='DRAFT'"),'2');
  assert.equal(sql('select count(*) from ai_document_receipts'),'2');
  assert.deepEqual(calls.slice(start).map(x=>x.split('/').pop()),['extract','status','status','results']);
  const rp='requirements/'+first[0].draftId;
  const r=await call('buyer',rp+'/publish',{confirmed:true});
  assert.equal(r.eligibility.window,'UPCOMING');
  assert.equal((await call('buyer','matches/eligible')).totalElements,0);
  setTime('2028-02-29T11:00:00Z');
  assert.equal((await call('buyer',rp)).eligibility.eligible,true);
  const matches=()=>call('buyer','matches?requirementId='+r.id);
  const ranked=await matches();
  assert.equal(ranked.items[0].listing.id,l.id);
  const search=await call('buyer','ai/marketplace/interpret',{query:'Copper in Pune',locale:'en-IN',filters:{}});
  const results=await call('buyer','marketplace?'+new URLSearchParams(search.changes));
  assert.deepEqual(results.items.map(x=>x.id),[l.id]);
  assert.deepEqual((await matches()).items,ranked.items);
  assert.equal((await call('buyer','live/calendar')).matches.length,1);
  console.log('PASS two-row future requirement, one extraction, two polls, one result, partial retry, duplicate confirmation, clock activation, AI search, match and calendar');
  const pair={listingId:l.id,requirementId:r.id};
  const n='ai/negotiation/';
  const locale='en-IN';
  const suggest=(actor,body)=>call(actor,n+'suggest',{...body,locale});
  const initial=await suggest('buyer',pair);
  assert.equal(+initial.maximum,12);
  assert.equal(sql('select count(*) from offers'),'0');
  const bid=await call('buyer','offers',{...pair,quantity:'8',pricePerUnit:'10'},201);
  const proposal=await suggest('supplier',{offerId:bid.id});
  assert.equal(proposal.terms.pricePerUnit,'11.00');
  const counter=await call('supplier','offers/'+bid.id+'/counter',{quantity:'6',pricePerUnit:proposal.terms.pricePerUnit,reviewToken:bid.reviewToken},201);
  const summary=await call('buyer',n+'summary',{offerId:bid.id,locale});
  assert.equal(summary.revisions.at(-1).id,counter.id);
  const terms={kind:'OFFER',id:counter.id,version:counter.createdAt+'|'+counter.status,sourceLanguageCode:locale,targetLanguageCode:locale};
  await speech('buyer',terms);
  await inventory(l.id,100,0);
  await call('buyer','offers/'+counter.id+'/accept',{reviewToken:bid.reviewToken},409);
  const accept=(actor,o)=>call(actor,'offers/'+o.id+'/accept',{reviewToken:o.reviewToken},201);
  const deal=await accept('buyer',counter);
  await inventory(l.id,100,6);
  assert.equal(+(await call('buyer',rp)).outstandingQuantity,6);
  assert.equal((await call('supplier','deals/'+deal.id)).status,'CONFIRMED');
  const extra=await publish('supplier','listings',{...listing('Parts','7'),unit:'PIECE'});
  const insights=actor=>call(actor,'ai/dashboard/insights',{perspective:actor,locale});
  const [seller,buyer]=await Promise.all([insights('supplier'),insights('buyer')]);
  const has=(response,key,value)=>response.items.some(f=>f.action===key&&f.value===value);
  assert.ok(has(seller,'RESERVED','6 KG') && has(seller,'AVAILABLE','94 KG') && has(seller,'AVAILABLE','7 PIECE'),JSON.stringify(seller));
  assert.ok(has(buyer,'DEMAND','6 KG') && has(buyer,'DEADLINE','1'),JSON.stringify(buyer));
  const link=seller.items.find(x=>x.action==='RESERVED').path;
  assert.equal((await call('supplier',link.slice(1))).items[0].id,deal.id);
  const dash=await open('buyer','/dashboard?view=buyer',768);
  await button(dash,'Generate AI Insights').click();
  await dash.getByRole('region',{name:'AI dashboard insights'}).getByText(/6 KG/).first().waitFor();
  await fit(dash);
  const count=calls.length;
  const release=hold();
  const stale=call('supplier','ai/dashboard/insights',{perspective:'supplier',locale},409);
  await release(()=>call('buyer','deals/'+deal.id+'/cancel',{}));
  await stale;
  await dash.getByText(/Outdated insights/).waitFor();
  assert.equal(calls.length,count+1);
  assert.equal(+(await call('buyer',rp)).outstandingQuantity,12);
  await inventory(l.id,100,0);
  await dash.close();
  const next=await call('buyer','offers',{...pair,quantity:'12',pricePerUnit:'12'},201);
  const done=await accept('supplier',next);
  await call('supplier','deals/'+done.id+'/complete',{});
  await call('buyer','deals/'+done.id+'/complete',{},409);
  await inventory(l.id,88,0);
  await inventory(extra.id,7,0);
  assert.equal(+(await call('buyer',rp)).outstandingQuantity,0);
  assert.equal((await call('buyer','matches/eligible')).totalElements,0);
  for(const who of ['buyer','supplier']){
    const dashboard=(await call(who,'dashboard'))[who];
    assert.deepEqual([dashboard.completedDeals,dashboard.cancelledDeals,dashboard.confirmedDeals],[1,1,0]);
    assert.equal((await call(who,'offers/'+next.id)).dealStatus,'COMPLETED');
  }
  console.log('PASS linked negotiation, terms speech, stale token, SQL reservations, mixed-unit insights, live invalidation, cancellation, fulfillment, deal history');
  assert.deepEqual(errors,[]);
}
