import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';

// Local provider fixture. No real content, credentials or external API traffic.
const calls=[], errors=[];
let fault, delay;
export function wrongLanguage(){fault='wrong';}
export function teluguAudio(){fault='telugu';}
export function resetSpeechFixture(){fault=undefined;}
export function wave(){
  const data=Buffer.alloc(44+22050*2*3);
  data.write('RIFF'); data.writeUInt32LE(data.length-8,4);
  data.write('WAVEfmt ',8); data.writeUInt32LE(16,16);
  data.writeUInt16LE(1,20); data.writeUInt16LE(1,22);
  data.writeUInt32LE(22050,24); data.writeUInt32LE(44100,28);
  data.writeUInt16LE(2,32); data.writeUInt16LE(16,34);
  data.write('data',36); data.writeUInt32LE(data.length-44,40);
  return data;
}
export async function provider(req,res){
  try {
    const chunks=[];
    for await (const chunk of req) chunks.push(chunk);
    assert.equal(req.headers['api-subscription-key'],'test-only');
    const raw=Buffer.concat(chunks).toString();
    const payload=req.url==='/speech-to-text'?{}:JSON.parse(raw);
    calls.push({...payload,url:req.url});
    const mode=fault;fault=undefined;
    if(delay){ const hold=delay;delay=undefined;await hold; }
    const send=(body,status=200)=>{
      res.writeHead(status,{'content-type':'application/json'});
      res.end(JSON.stringify(body));
    };
    if(mode==='timeout')await wait(3200);
    if(typeof mode==='number')return send({},mode);
    if(req.url==='/translate'){
      assert.equal(payload.model,'mayura:v1');
      assert.ok(payload.input.length<=1000 && payload.input.trim());
      assert.ok([payload.source_language_code,payload.target_language_code].includes('en-IN'));
      const target=payload.target_language_code;
      const translated=mode==='wrong'?'రాగి':target==='gu-IN'?'તાંબુ':target==='te-IN'?'రాగి':
        target==='hi-IN'?'तांबा '+payload.input:target==='ta-IN'?'செம்பு':'Translated copper';
      return send({source_language_code:payload.source_language_code,translated_text:mode==='empty'?'':translated});
    }
    if(req.url==='/text-to-speech'){
      assert.equal(payload.model,'bulbul:v4-flash');
      assert.equal(payload.speaker,'shubh_enhi_ads');
      assert.equal(payload.output_audio_codec,'wav');
      assert.ok(payload.language_code && payload.text.length<=2500);
      return send({audios:[mode==='bad'?'notwav':wave().toString('base64')]});
    }
    if(req.url==='/speech-to-text'){
      assert.match(raw,/saaras:v4/);
      assert.match(raw,/name="mode"[\s\S]*?\r\n\r\ntranscribe\r\n/);
      assert.match(raw,/filename="recording\.(wav|webm)"[\s\S]*?Content-Type: audio\/(wav|webm)/i);
      const language=raw.match(/name="language_code"[\s\S]*?\r\n\r\n([^\r]+)/)?.[1];
      assert.ok(['te-IN','en-IN','unknown'].includes(language));
      if(mode==='wrong')return send({transcript:'செம்பு',language_code:'te-IN'});
      if(mode==='telugu'){assert.equal(language,'unknown');return send({transcript:'రాగి',language_code:'te-IN'});}
      return send({transcript:'Copper',language_code:'en-IN'});
    }
    assert.equal(req.url,'/v2/chat/completions');
    assert.equal(payload.model,'sarvam-105b');
    return send({choices:[{message:{content:raw.includes('Select the most useful')?'quality':'{"material":"Copper"}'}}]});
  } catch(err){errors.push(err.message);res.writeHead(500);res.end();}
}

export async function verify({browser,ui,api,call,listing,tokens,publish,offer,inventory,sql,restart,password,commonServerArgs}){
  const translate='ai/descriptions/translate';
  const speech=async(actor,body,code=200)=>{
    const res=await fetch(api+'/api/v1/ai/speech',{method:'POST',body:JSON.stringify(body),
      headers:{Authorization:'Bearer '+tokens[actor],'content-type':'application/json'}});
    if(res.status!==code) throw Error('Speech '+res.status+' expected '+code+' '+(await res.text()).slice(0,190));
    if(code===200){
      assert.ok(res.headers.get('content-type').startsWith('audio/wav'));
      assert.ok(res.headers.get('cache-control').includes('no-store'));
      const result=Buffer.from(await res.arrayBuffer());
      assert.equal(result.toString('ascii',0,4),'RIFF');
      return result.length;
    }
  };
  const open=async(actor,path,width=390)=>{
    const p=await browser.newPage({viewport:{width,height:820}});
    p.setDefaultTimeout(12500);
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(token=>localStorage.setItem('wastetrade_access_token',token),tokens[actor]);
    await p.goto(ui+path);
    await p.locator('main').waitFor();
    return p;
  };
  const btn=(p,name)=>p.getByRole('button',{name,exact:true}).first();
  const playing=p=>btn(p,'Pause audio').waitFor();
  const count=path=>calls.filter(x=>x.url===path).length;
  const fits=async p=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),p.url());
  function hold(){
    const current=calls.length;
    let release;
    delay=new Promise(r=>release=r);
    return async ()=>{
      for(let i=0;i<100 && calls.length===current;i++)await wait(15);
      assert.ok(calls.length>current);
      return release;
    };
  }
  const cap=await call('buyer','ai/capabilities');
  assert.deepEqual(cap,{descriptions:true,speech:true});
  const item={...listing('Copper'),description:'Clean copper wire 100 KG Grade A'};
  const l=await publish('supplier','listings',item);
  const need={material:'Copper',quantity:'40',unit:'KG',minimumQuality:'B',category:'METAL',minPrice:'1',maxPrice:'20',location:'Pune',description:'Clean copper'};
  const req=await publish('buyer','requirements',need);
  const source={kind:'LISTING',id:l.id,version:l.updatedAt,sourceLanguageCode:'en-IN',targetLanguageCode:'hi-IN'};
  const personal={...source,kind:'REQUIREMENT',id:req.id,version:req.updatedAt};
  const phase=process.argv.find(x=>x.startsWith('--only='))?.slice(7);
  if(!phase || phase==='api'){
    // Provider requests start only after resource and version checks.
    await call('other',translate,personal,403);
    await speech('other',{...personal,targetLanguageCode:'en-IN'},403);
    await call('buyer',translate,{...source,version:'stale'},409);
    await call('buyer',translate,{...source,targetLanguageCode:'zz'},400);
    assert.equal(calls.length,0);
    console.log('Version from publish and PostgreSQL',source.version,(await call('supplier','listings/'+l.id)).updatedAt);
    const result=await call('supplier',translate,source);
    assert.ok(result.translatedText.includes('100 KG Grade A'));
    const n=calls.length;
    await speech('supplier',{...source,translationId:result.translationId});
    assert.equal(calls.length,n+1);
    assert.equal(calls.at(-1).text,result.translatedText);
    await speech('member',{...source,translationId:result.translationId},409);
    assert.ok((await call('buyer',translate,{...personal,sourceLanguageCode:'ta-IN'})).translatedText);
    const via=await call('buyer',translate,{...personal,sourceLanguageCode:'ta-IN',viaEnglish:true});
    assert.ok(via.translatedText.includes('Translated'));
    const long=await publish('supplier','listings',{...listing('Long'),description:'Copper foil '.repeat(281)});
    const many={...source,id:long.id,version:long.updatedAt};
    const before=count('/translate');
    const translated=await call('supplier',translate,many);
    assert.equal(count('/translate')-before,4);
    assert.equal(await speech('supplier',{...many,translationId:translated.translationId}),44+2*(wave().length-44));
    fault='empty';
    await call('supplier',translate,source,502);
    fault=429;
    await call('supplier',translate,source,429);
    fault=403;
    await call('supplier',translate,source,503);
    fault='timeout';
    await speech('buyer',{...source,targetLanguageCode:'en-IN'},504);
    const stale=hold();
    const delayed=call('buyer',translate,many,403);
    const release=await stale();
    await call('buyer',translate,many,429);
    await call('supplier','listings/'+long.id+'/pause',{});
    release();await delayed;
    assert.deepEqual(errors,[]);
    console.log('PASS ownership, versions, bridge, numeric safety, translation reuse, segmentation, rate, timeout and concurrent removal');
    const input=new FormData();
    input.append('audio',new Blob([wave()],{type:'audio/wav'}),'local.wav');
    const stt=await fetch(api+'/api/v1/ai/transcribe',{method:'POST',headers:{Authorization:'Bearer '+tokens.buyer},body:input});
    assert.equal((await stt.json()).transcript,'Copper');
    assert.equal((await call('buyer','ai/draft',{targetType:'LISTING',text:'Copper'})).material,'Copper');
    assert.ok((await call('buyer','ai/translate',{text:'Copper',sourceLanguageCode:'en-IN',targetLanguageCode:'hi-IN'})).translatedText);
    console.log('PASS existing transcribe, draft and translate routes');
  }

  if(!phase || phase==='descriptions'){
    const market=await open('buyer','/profile');
    await market.getByLabel('Interface language').waitFor();
    await market.goto(ui+'/marketplace?q=Copper&sort=oldest');
    const detail='**/api/v1/listings/'+l.id;
    let reads=0;
    await market.route(detail,async route=>{reads++;await route.continue();});
    await btn(market,'View notes').waitFor();
    const paid=calls.length;
    assert.equal(reads,0);
    await btn(market,'View notes').press('Enter');
    await market.getByText(item.description,{exact:true}).waitFor();
    await market.getByLabel('Translate to').selectOption('hi-IN');
    assert.equal(reads,1);
    assert.equal(calls.length,paid);
    await btn(market,'Translate').click();
    await market.getByText(/तांबा Clean copper wire/).waitFor();
    await market.route('**/api/v1/ai/speech',route=>route.fulfill({status:409,contentType:'application/json',body:JSON.stringify({message:'Translation expired.'})}),{times:1});
    await btn(market,'Listen').click();
    await btn(market,'Translate').click();
    await btn(market,'Show original').waitFor();
    const translated=count('/translate');
    fault='bad';
    await btn(market,'Listen').click();
    await btn(market,'Retry speech').click();
    await playing(market);
    await btn(market,'Pause audio').click();
    await btn(market,'Resume').click();
    await btn(market,'Replay').click();
    await playing(market);
    await btn(market,'Stop').click();
    assert.equal(count('/translate'),translated);
    await btn(market,'Show original').click();
    await market.getByText(item.description,{exact:true}).waitFor();
    assert.ok(market.url().includes('sort=oldest'));
    await fits(market);
    await market.getByLabel('Translate to').selectOption('ta-IN');
    const slow=hold();
    await btn(market,'Translate').click();
    const resume=await slow();
    await btn(market,'Cancel').click();
    resume();
    await wait(250);
    assert.equal(await btn(market,'Show original').count(),0);
    await market.goto(ui+'/listings/'+l.id);
    await btn(market,'Translate').click();
    await btn(market,'Show original').waitFor();
    await call('supplier','listings/'+l.id,{...item,description:'Updated copper',revision:l.revision},200,'PUT');
    await market.getByText('Updated copper',{exact:true}).waitFor();
    assert.equal(await btn(market,'Show original').count(),0);
    await btn(market,'Translate').click();
    await btn(market,'Listen').click();
    await playing(market);
    await call('supplier','listings/'+l.id+'/pause',{});
    await market.getByRole('heading',{name:'Listing unavailable'}).waitFor();
    assert.equal(await market.locator('button').filter({hasText:'Pause audio'}).count(),0);
    await call('supplier','listings/'+l.id+'/resume',{});
    await market.close();
    const mine=await open('member','/listings',1280);
    await btn(mine,'View notes').click();
    await mine.getByText('Updated copper',{exact:true}).waitFor();
    await btn(mine,'Listen').click();
    await playing(mine);
    await mine.close();
    const missing=await publish('buyer','requirements',{...need,material:'Zinc',description:null});
    assert.ok(missing.id);
    const own=await open('buyer','/requirements',768);
    const empty=own.locator('main').getByRole('heading',{name:'Zinc',exact:true});
    await empty.waitFor();
    assert.equal(await own.getByRole('button',{name:'View notes',exact:true}).count(),1);
    await own.locator('a[href="/requirements/'+missing.id+'"]').click();
    await own.getByText('No notes provided.').waitFor();
    await own.goBack();
    await btn(own,'View notes').click();
    await own.getByRole('dialog').getByText(need.description,{exact:true}).waitFor();
    await own.getByLabel('Translate to').selectOption('hi-IN');
    await btn(own,'Translate').click();
    await btn(own,'Listen').click();
    await playing(own);
    await fits(own);
    await own.close();
    console.log('PASS mobile lazy description, session preference, keyboard, language, audio controls, retry, cancellation, live edit, owner, private and empty text');
  }

  if(!phase || phase==='trade'){
    const matches=await open('buyer','/matches?requirementId='+req.id,1280);
    await btn(matches,'Explain match').click();
    await matches.getByText('Match explanation',{exact:true}).waitFor();
    const chats=count('/v2/chat/completions');
    await btn(matches,'Listen').click();
    await playing(matches);
    assert.equal(count('/v2/chat/completions'),chats);
    assert.ok(calls.at(-1).text.startsWith('Match score'));
    await speech('buyer',{...source,kind:'MATCH',targetLanguageCode:'en-IN',requirementId:req.id,
      version:l.updatedAt+'|'+req.updatedAt,explanation:'Invented text'},409);
    await matches.close();
    const bid=await offer('buyer',l.id,10);
    const counter=await call('supplier','offers/'+bid.id+'/counter',{quantity:'8',pricePerUnit:'11',reviewToken:bid.reviewToken},201);
    const trade={...source,kind:'OFFER',id:counter.id,version:counter.createdAt+'|'+counter.status,targetLanguageCode:'en-IN'};
    const previous=calls.length;
    await speech('other',trade,403);
    assert.equal(calls.length,previous);
    const p=await open('buyer','/offers/'+bid.id);
    const buttons=p.getByRole('button',{name:'Listen',exact:true});
    await buttons.nth(1).waitFor();
    await buttons.first().click();await playing(p);
    assert.match(calls.at(-1).text,/10.000 KG/);
    await btn(p,'Listen').click();
    await wait(300);
    await playing(p);
    assert.equal(await p.getByRole('button',{name:'Pause audio'}).count(),1);
    assert.match(calls.at(-1).text,/8.000 KG/);
    assert.ok(!JSON.stringify(calls).includes(counter.reviewToken));
    await fits(p);
    await inventory(l.id,100,0);
    await btn(p,'Accept offer').click();
    await btn(p,'Accept & reserve').click();
    await p.waitForURL('**/deals/*');
    const deal=await call('supplier','deals/'+p.url().split('/').at(-1));
    await speech('other',{...trade,kind:'DEAL',id:deal.id,version:deal.updatedAt+'|'+deal.status},403);
    await speech('buyer',trade,409);
    await p.getByLabel('Listen in').selectOption('hi-IN');
    await btn(p,'Listen').click();await playing(p);
    assert.equal(calls.at(-1).language_code,'hi-IN');
    assert.ok(calls.at(-1).text.includes('88.00 INR'));
    await inventory(l.id,100,8);
    await call('buyer','deals/'+deal.id+'/cancel',{});
    await btn(p,'Pause audio').waitFor({state:'hidden'});
    await inventory(l.id,100,0);
    await p.close();
    console.log('PASS verified match replay, participant history, player exclusivity, stale terms, mobile confirmation, multilingual deal and live cancellation');
  }
  if(!phase || phase==='page'){
    for(let i=0;i<12;i++)await publish('supplier','listings',listing('Paper '+i));
    const last=await publish('supplier','listings',listing('Paper rolls'));
    const form=new FormData();
    const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
    form.append('file',new Blob([bytes],{type:'image/png'}),'paper.png');
    assert.equal((await fetch(api+'/api/v1/listings/'+last.id+'/image',{method:'POST',headers:{Authorization:'Bearer '+tokens.supplier},body:form})).status,200);
    const grid=await open('buyer','/marketplace?q=Paper&sort=oldest&page=1',1280);
    const photo=grid.getByRole('img',{name:'Paper rolls'});
    await photo.waitFor();
    await photo.evaluate(el=>el.decode());
    const src=await photo.getAttribute('src');
    const search=grid.getByLabel('Search materials');
    await search.fill('Unsaved query');
    let extra=0;
    grid.on('request',r=>{if(r.url().includes('/image') || r.isNavigationRequest())extra++;});
    await btn(grid,'View notes').click();
    await grid.getByLabel('Translate to').selectOption('hi-IN');
    await btn(grid,'Translate').click();
    await btn(grid,'Listen').click();
    await playing(grid);
    assert.equal(await search.inputValue(),'Unsaved query');
    assert.equal(await photo.getAttribute('src'),src);
    assert.equal(extra,0);
    assert.match(grid.url(),/page=1/);
    await grid.keyboard.press('Escape');
    await grid.getByRole('dialog').waitFor({state:'hidden'});
    assert.equal(await btn(grid,'Pause audio').count(),0);
    await btn(grid,'Previous').click();
    await btn(grid,'Next').waitFor();
    await grid.getByRole('button',{name:'View notes',exact:true}).nth(11).waitFor();
    assert.equal(await btn(grid,'Pause audio').count(),0);
    await grid.close();
    console.log('PASS page two, preserved image and search input, navigation cleanup');
  }
  if(!phase || phase==='off'){
    commonServerArgs.push('--ai.reading.calls-per-minute=1');
    commonServerArgs.splice(commonServerArgs.indexOf('--ai.descriptions.enabled=true'),1);
    await restart(9000);
    assert.deepEqual(await call('buyer','ai/capabilities'),{descriptions:false,speech:true});
    const old=tokens.buyer;
    tokens.buyer=(await call('buyer','auth/login',{email:'buyer@example.org',password})).accessToken;
    const page=await open('buyer','/listings/'+l.id);
    await btn(page,'Listen').click();
    await playing(page);
    await btn(page,'Pause audio').click();
    await speech('buyer',{...source,version:(await call('buyer','listings/'+l.id)).updatedAt,targetLanguageCode:'en-IN'},429);
    await page.waitForURL('**/login*',{timeout:18000});
    assert.equal(await btn(page,'Resume').count(),0);
    await page.close();
    tokens.buyer=old;
    commonServerArgs.splice(commonServerArgs.indexOf('--ai.speech.enabled=true'),1);
    await restart();
    assert.deepEqual(await call('buyer','ai/capabilities'),{descriptions:false,speech:false});
    await speech('buyer',source,503);
    await call('buyer',translate,source,503);
    const manual=await open('buyer','/listings/'+l.id);
    await manual.getByText((await call('buyer','listings/'+l.id)).description,{exact:true}).waitFor();
    assert.equal(await btn(manual,'Listen').count(),0);
    await manual.close();
    console.log('PASS limits, JWT expiry, independent feature switches and original-only manual path');
  }
  assert.equal(sql("select count(*) from deals where status='CONFIRMED'"),'0');
  assert.deepEqual(errors,[]);
  console.log('PASS no browser or fixture errors');
}
