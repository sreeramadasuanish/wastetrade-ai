import assert from 'node:assert/strict';
import requireHttp from 'node:http';
import {createRequire} from 'node:module';
import {setTimeout as wait} from 'node:timers/promises';
import {once} from 'node:events';
import {provider as speech} from './ai1.mjs';
const {ws:Socket,wsServer:Server}=createRequire(import.meta.url)('../target/stage1-browser/node_modules/playwright-core/lib/utilsBundle.js');
const errors=[],calls=[];
let followUp=false,endBeforeTranscript=false;
let delayed=false,silent=false,pcm=0,stall=false;
export function attach(server){
  const upstream=new Server({noServer:true});
  server.on('upgrade',(req,socket,head)=>{
    if(req.headers.upgrade==='h2c'){
      // JDK HttpClient attempts a cleartext HTTP/2 upgrade on loopback. Serve the ordinary GET.
      const response=new (requireHttp.ServerResponse)(req);
      response.assignSocket(socket);
      response.shouldKeepAlive=false;
      response.on('finish',()=>socket.end());
      server.emit('request',req,response);
      return;
    }
    upstream.handleUpgrade(req,socket,head,ws=>upstream.emit('connection',ws,req));
  });
  upstream.on('connection',(ws,req)=>{
    const query=new URL(req.url,'http://localhost').searchParams;
    const send=(type,data={})=>ws.send(JSON.stringify({type,...data}));
    let language,heard=false;
    ws.on('message',raw=>{
      try{
        const frame=JSON.parse(raw);
        assert.equal(query.get('user_identifier_type'),'custom');
        assert.equal(query.get('input_sample_rate'),'16000');
        assert.equal(query.get('interaction_type'),'call');
        assert.equal(frame.origin,'client');
        if(frame.type==='client.action.interaction_start'){
          language=frame.initial_language_name;
          assert.ok(['English','Hindi'].includes(language));
          if(language==='Hindi')send('server.action.interaction_connected');
          send('server.event.tool_call',{tool:'ACCEPT'});
          send('server.event.transcription',{role:'bot',content:'INVENTED INVENTORY'});
        }else if(frame.type==='client.media.audio_chunk'){
          assert.equal(frame.sample_rate,16000);
          assert.equal(frame.format,'audio/wav');
          assert.equal(Buffer.from(frame.audio_base64,'base64').length,960);
          pcm++;
          if(endBeforeTranscript){
            endBeforeTranscript=false;
            send('server.action.interaction_end');
            return;
          }
          if(!silent && heard && followUp){
            followUp=false;
            send('server.event.user_speech_start');
            send('server.event.transcription',{role:'user',content:'my deals'});
          }
          if(!silent&&!heard){
            // An English session must stream without waiting for an acknowledgement.
            if(language==='English')send('server.action.interaction_connected');
            heard=true;
            for(let i=0;i<2;i++)send('server.event.transcription',{role:'user',content:language==='Hindi'?'मेरा स्टॉक':'my stock'});
          }
        }else assert.fail('unexpected provider message');
      }catch(e){errors.push(e.message);}
    });
  });
}
export async function provider(req,res){
  if(req.url==='/v2/systemone')return (await import('./ai3.mjs')).provider(req,res);
  const send=value=>{res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify(value));};
  try{
    assert.ok(!req.headers.authorization);
    if(req.url.startsWith('/api/app-runtime/')){
      assert.equal(req.url,'/api/app-runtime/orgs/org/workspaces/workspace/apps/agent/url?interaction_type=call');
      assert.equal(req.headers['x-api-key'],'fixture-voice-only');
      if(stall){
        stall=false;
        res.writeHead(200,{'content-type':'application/json'});
        res.write('{');
        return;
      }
      return send({reference_id:'fixture',url:'ws://127.0.0.1:'+req.socket.localPort+'/voice?signature=local'});
    }
    if(req.url==='/text-to-speech') return speech(req,res);
    assert.equal(req.url,'/v2/chat/completions');
    assert.equal(req.headers['api-subscription-key'],'test-only');
    const parts=[];
    for await(const p of req)parts.push(p);
    const {model,messages,response_format}=JSON.parse(Buffer.concat(parts).toString());
    const [system,input]=messages.map(m=>m.content);
    assert.doesNotMatch(input,/reviewToken|businessId|fixture-voice-only|@example/);
    calls.push(input);
    let reply;
    if(system.includes('Classify a WasteTrade')){
      assert.equal(model,'sarvam-105b');
      assert.equal(response_format.type,'json_schema');
      assert.equal(response_format.json_schema.strict,true);
      const schema=response_format.json_schema.schema;
      assert.deepEqual([...schema.required].sort(),['argument','tool']);
      assert.equal(schema.additionalProperties,false);
      assert.ok(schema.properties.tool.enum.includes('STOCK') && schema.properties.tool.enum.includes('DEALS'));
      assert.ok(!schema.properties.tool.enum.includes('SHELL'));
      assert.equal(schema.properties.argument.type,'string');
      const question=JSON.parse(input).question;
      assert.equal(JSON.parse(Buffer.concat(parts)).reasoning_effort,null);
      const tool=({'My stock':'STOCK','my stock':'STOCK','मेरा स्टॉक':'STOCK','find copper':'MARKET','open marketplace':'OPEN',
        'make listing':'LISTING_DRAFT','make requirement':'REQUIREMENT_DRAFT','my offers':'OFFERS',
        'my deals':'DEALS','my matches':'MATCHES','my requirements':'REQUIREMENTS','buyer dashboard':'BUYER',
        'supplier dashboard':'SUPPLIER','unknown':'SHELL','inject':'DEALS','external URL':'OPEN'})[question]||'CLARIFY';
      reply={tool,argument:tool==='OPEN'?(question==='external URL'?'https://invalid.example/':'MARKET'):''};
      if(question==='inject')reply.businessId='another';
      if(question==='How do I sell?')reply={tool:'HELP',argument:'STOCK'};
      if(delayed){delayed=false;await wait(950);}
    }else if(system.includes('extract structured')){
      reply={material:input.includes('second batch')?'Copper scrap':'Copper',category:input.includes('mixed sample')?'PLASTIC':'METAL',quantity:'20',unit:'KG',
        ...(input.includes('mixed sample')?{description:'Copper wire'}:{})};
    }else if(system.includes('marketplace query')){
      reply={changes:{q:'Copper'},issues:[]};
    }else{
      assert.equal(model,'sarvam-105b-conversations');
      reply={revision:JSON.parse(input).history.length,highlight:'LATEST'};
    }
    send({choices:[{message:{content:JSON.stringify(reply)},finish_reason:'stop'}]});
  }catch(e){errors.push(e.message);res.writeHead(500);res.end();}
}
async function until(test){
  for(let i=0;i<200;i++){if(test())return;await wait(40);}
  assert.fail('condition timed out '+errors.join());
}
export async function verify({browser,ui,api,call,listing,tokens,publish,offer,inventory,sql,restart,password,commonServerArgs,setTime},phase=process.argv.find(x=>x.startsWith('--only='))?.slice(7)){
  setTime('2028-02-28T11:00:00Z');
  const l=await publish('supplier','listings',listing('Copper'));
  const need=await publish('buyer','requirements',{material:'Copper',quantity:'60',unit:'KG',minimumQuality:'B',
    category:'METAL',minPrice:'1',maxPrice:'20',location:'Pune'});
  const path=api+'/api/v1/ai/voice/sessions';
  const stream=api.replace('http:','ws:')+'/api/v1/ai/voice/stream';
  async function ticket(actor='buyer',language='en-IN',status=200,origin=ui,id=''){
    const r=await fetch(path+id,{method:id?'DELETE':'POST',headers:{Origin:origin,'Content-Type':'application/json',
        ...(tokens[actor]?{Authorization:'Bearer '+tokens[actor]}:{})},body:id?undefined:JSON.stringify({language})});
    assert.equal(r.status,status,'ticket '+actor+' '+status+' actual '+r.status);
    if(status===200)return r.json();
  }
  async function open(t,deny=false,origin=ui){
    const ws=new Socket(stream,['wt.voice',t.ticket],{origin,handshakeTimeout:6000});
    if(deny){const [e]=await once(ws,'error');assert.match(e.message,/403/);return;}
    const frames=[];
    ws.on('message',(raw,binary)=>frames.push(binary?raw:JSON.parse(raw)));
    await until(()=>frames.length);
    assert.equal(frames.shift().type,'ready');
    let i=0;
    const send=data=>ws.send(JSON.stringify(data));
    async function ask(text,speak=false,expected='answer'){
      const id=++i;
      const packet={id,type:'ask',text,speak};
      send(packet);send(packet);
      await until(()=>frames.some(f=>f.id===id&&['answer','error'].includes(f.type)))
        .catch(e=>{throw Error(text+' turn '+id+' socket '+ws.readyState+' '+e.message);});
      const f=frames.find(f=>f.id===id&&f.type!=='processing');
      assert.equal(f.type,expected,text+' '+JSON.stringify(errors));
      return f.answer;
    }
    return {ws,send,frames,ask,nextId:()=>++i};
  }
  const writeCounts=()=>sql("select (select count(*) from listings),(select count(*) from requirements),(select count(*) from offers),(select count(*) from deals)");
  if(phase==='deadlines'){
    const client=await open(await ticket('buyer'));
    stall=true;
    client.send({id:1,type:'listen',speak:false});
    await until(()=>client.frames.some(f=>f.type==='error'));
    assert.equal(stall,false);
    client.send({id:2,type:'ask',text:'my requirements',speak:false});
    await until(()=>client.frames.some(f=>f.id===2 && f.type==='answer'));
    client.ws.close();
    console.log('PASS stalled upstream body deadline and manual text recovery');
  }
  if(!phase || phase==='browser' || phase==='deadlines'){
    const counts=writeCounts();
    const p=await browser.newPage({viewport:{width:390,height:820}});
    p.setDefaultTimeout(12500);
    const violations=[],sockets=[];
    let reviewed=false;
    p.on('pageerror',e=>errors.push(e.message));
    p.on('request',r=>{
      if(/fixture-voice-only|sarvam\.ai|access_token=/.test(r.url()+JSON.stringify(r.headers())))violations.push('credential');
      // The editor runs a read-only Prism check after an explicit draft handoff.
      if(reviewed && r.method()==='POST' && r.url()===api+'/api/v1/ai/consistency'
        && /copper/i.test(r.postData()||''))return;
      // The ordinary editor privately backs up text after explicit application.
      if(reviewed && r.method()==='PUT' && r.url()===api+'/api/v1/editor-recovery/listing/new'
        && /copper/i.test(r.postData()||''))return;
      if(!['GET','OPTIONS'].includes(r.method()) && !r.url().includes('/ai/voice/sessions'))violations.push(r.url());
    });
    p.on('websocket',s=>{
      if(!s.url().endsWith('/ai/voice/stream'))return;
      sockets.push(s.url());
      s.on('framesent',f=>{if(typeof f.payload==='string'&&/fixture-voice-only|Bearer |eyJ/.test(f.payload))violations.push('frame');});
    });
    await p.addInitScript(t=>{
      localStorage.setItem('wastetrade_access_token',t);
      window.tracks=[];
      const media=navigator.mediaDevices;
      if(!media)return;
      const real=media.getUserMedia.bind(media);
      media.getUserMedia=async opts=>{
        if(window.deny)throw new DOMException('Denied','NotAllowedError');
        const stream=await real(opts);
        window.tracks.push(...stream.getTracks());
        return stream;
      };
    },tokens.supplier);
    await p.context().grantPermissions(['microphone'],{origin:ui});
    const button=name=>p.getByRole('button',{name,exact:true}).first();
    const click=name=>button(name).click();
    const modal=p.getByRole('dialog',{name:'WasteTrade Assistant'});
    const ask=async text=>{
      const input=modal.getByLabel('Ask a question');
      await input.fill(text);await input.press('Enter');
    };
    const stopped=async()=>p.waitForFunction(()=>window.tracks.length&&window.tracks.every(t=>t.readyState==='ended'));
    const state=name=>name==='Ready'||name==='Off'?modal.locator('input:enabled').waitFor():
      modal.getByText(name==='Listening'?'Mic on · Listening…':'Mic on · Playing reply…',{exact:true}).waitFor();
    try{
      if(phase==='deadlines')await p.clock.install();
      let release;
      const capabilities=new Promise(resolve=>release=resolve);
      await p.route('**/ai/capabilities',async route=>{await capabilities;await route.continue();});
      await p.goto(ui+'/dashboard');
      await button('AI Assistant').focus();await p.keyboard.press('Enter');
      await modal.getByText(/Checking chat availability/).waitFor();
      release();
      await state('Ready');
      if(phase==='deadlines'){
        silent=true;
        let resume;
        const hold=new Promise(resolve=>{resume=resolve;});
        await p.route('**/ai/voice/sessions',async r=>{
          const response=await r.fetch();
          await hold;await r.fulfill({response});
        },{times:1});
        const requested=p.waitForRequest(r=>r.url().endsWith('/ai/voice/sessions'));
        await click('Start voice chat');await requested;
        await click('Minimize assistant');await click('AI Assistant');await state('Ready');
        const revoked=p.waitForResponse(r=>r.url().includes('/ai/voice/sessions/')&&r.request().method()==='DELETE');
        resume();assert.ok((await revoked).ok());
        assert.equal(await p.evaluate(()=>window.tracks.length),0);
        endBeforeTranscript=true;
        const beforeEnd=pcm;
        await click('Start voice chat');
        await modal.getByText(/Voice chat ended without a new question/).waitFor();
        await stopped();
        assert.ok(pcm>beforeEnd);
        assert.equal(await modal.locator('article').count(),0);
        assert.ok(await button('Record question').isEnabled());
        assert.equal(await modal.getByLabel('Ask a question').inputValue(),'');
        console.log('PASS agent ends before transcription, microphone released and fallback enabled');
        const beforeTimeout=pcm;
        await click('Start voice chat');await state('Listening');
        await until(()=>pcm>beforeTimeout);
        await p.clock.fastForward(26000);
        await state('Off');await stopped();
        await modal.getByText(/timed out/).waitFor();
        assert.deepEqual(violations,[]);
        assert.deepEqual(errors,[]);
        console.log('PASS browser listening watchdog stops microphone without server close');
        return;
      }
      await p.evaluate(()=>window.deny=true);
      await click('Start voice chat');await modal.getByText(/permission denied/).waitFor();
      await p.evaluate(()=>window.deny=false);
      await click('Start voice chat');await state('Speaking');
      await modal.getByText(/100.000 KG available/).waitFor();
      assert.ok(await p.evaluate(()=>window.tracks.some(t=>t.readyState==='live')));
      assert.equal(await modal.locator('article').count(),1);
      followUp=true;
      await modal.getByText('my deals',{exact:true}).waitFor();
      await state('Speaking');
      assert.equal(await modal.locator('article').count(),2);
      assert.equal(sockets.length,1);
      assert.doesNotMatch(await modal.innerText(),/INVENTED/);
      await click('Skip reply');await state('Listening');
      await click('End voice chat');await stopped();await state('Ready');
      assert.ok(await button('Record question').isVisible());
      console.log('PASS continuous conversation, duplicate transcript, interruption and explicit microphone release');
      assert.equal(await button('Mute').count(),0);
      silent=true;
      const before=pcm;
      await click('Start voice chat');await state('Listening');await until(()=>pcm>before);
      await p.evaluate(()=>{
        Object.defineProperty(document,'hidden',{value:true,configurable:true});
        document.dispatchEvent(new Event('visibilitychange'));
        delete document.hidden;
      });
      await stopped();silent=false;
      await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
      await state('Ready');
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await ask('unknown');
      await modal.getByText(/Could not verify/).waitFor();
      await ask('open marketplace');await click('Open marketplace');await p.waitForURL('**/marketplace');
      await click('AI Assistant');await state('Ready');
      console.log('PASS mobile keyboard, denied and granted microphone, interrupted English audio, stopped tracks, background pause, manual resume, retry and navigation');
      await ask('make listing');
      await click('Review in editor');await click('Open editor');await p.waitForURL('**/listings/new');
      const field=p.locator('#lst-material');
      assert.equal(await field.inputValue(),'');
      await click('Apply reviewed fields');reviewed=true;await click('Apply suggestions');assert.equal(await field.inputValue(),'Copper');
      await field.fill('Unsaved copper');
      await click('AI Assistant');await state('Ready');
      await click('Open marketplace');
      await click('Continue editing');
      await modal.waitFor({state:'hidden'});
      assert.equal(await field.inputValue(),'Unsaved copper');
      assert.ok(p.url().endsWith('/listings/new'));
      await click('AI Assistant');await state('Ready');
      await click('Close assistant');await click('AI Assistant');
      await p.setViewportSize({width:1250,height:840});
      await modal.getByLabel('Voice language').selectOption('hi-IN');
      assert.equal(await modal.getByRole('combobox').count(),1);
      await state('Ready');
      await click('Start voice chat');await state('Speaking');await click('End voice chat');await stopped();
      await modal.getByText(/मेरा स्टॉक 1/).waitFor();
      await ask('मेरा स्टॉक');await modal.getByText(/मेरा स्टॉक 1/).nth(1).waitFor();
      await p.context().setOffline(true);
      await state('Off');await p.context().setOffline(false);
      await wait(300);
      assert.equal(sockets.length,2);
      assert.deepEqual(violations,[]);
      assert.equal(writeCounts(),counts);
      console.log('PASS preview confirmation, unsaved fields, dirty navigation refusal, Hindi text, network loss, no reconnect, no exposed key or trade requests');
    }catch(e){
      console.log('UI failure',pcm,calls.length,await modal.innerText({timeout:500}).catch(()=>p.url()),errors,violations);
      throw e;
    }finally{await p.close();}
  }
  if(!phase || phase==='api'){
    assert.ok((await call('buyer','ai/capabilities')).voice);
    await ticket('anon','en-IN',401);
    await ticket('other','en-IN',403,'https://untrusted.invalid');
    await ticket('other','zz',400);
    const t=await ticket();
    await open(t,true,'https://untrusted.invalid');
    const buyer=await open(t);
    await open(t,true);
    await ticket('buyer','en-IN',409);
    await ticket('other','en-IN',404,ui,'/'+t.id);
    const supplier=await open(await ticket('supplier'));
    const outsider=await open(await ticket('other'));
    const beforeLookups=calls.length;
    assert.match((await supplier.ask('Current stock.')).cards[0].text,/100\.000 KG/);
    assert.equal((await outsider.ask('Current stock.')).cards.length,0);
    assert.match((await supplier.ask('What is my current stock?')).cards[0].text,/100\.000 KG/);
    assert.equal((await outsider.ask('Please show my inventory.')).cards.length,0);
    assert.equal((await supplier.ask('Show me my deals.')).cards.length,0);
    assert.equal(calls.length,beforeLookups);
    assert.equal((await outsider.ask('my stock')).cards.length,0);
    assert.equal((await outsider.ask('my requirements')).cards.length,0);
    assert.match((await buyer.ask('find copper')).cards[0].path,new RegExp(l.id));
    assert.match((await buyer.ask('my requirements')).cards[0].text,/60\.000 KG/);
    assert.match((await buyer.ask('my matches')).cards[0].path,new RegExp(need.id));
    const stock=async value=>{
      const row=await call('supplier','listings/'+l.id);
      assert.equal(+row.availableQuantity,value);
      const before=calls.length;
      const a=await supplier.ask('my stock');
      assert.match(a.cards[0].text,new RegExp(value+'[.]000 KG'));
      assert.equal(calls.length,before+1);
    };
    await stock(100);
    await call('supplier','listings/'+l.id+'/pause',{});
    const paused=await supplier.ask('my stock');
    assert.match(paused.message,/available 0 KG/);
    assert.match(paused.cards[0].text,/unavailable for sale/);
    await call('supplier','listings/'+l.id+'/resume',{});
    assert.equal((await buyer.ask('my requirements')).cards[0].path,'/requirements?view=all');
    const bid=await offer('buyer',l.id,25);
    assert.match((await supplier.ask('my offers')).cards[0].text,/25\.000/);
    assert.equal((await supplier.ask('my offers')).cards[1].path,'/offers?view=history');
    assert.equal((await outsider.ask('my offers')).cards.length,0);
    const deal=await call('supplier','offers/'+bid.id+'/accept',{reviewToken:bid.reviewToken},201);
    await inventory(l.id,100,25);
    await stock(75);
    assert.match((await supplier.ask('Check my stock')).cards[0].text,/75\.000 KG/);
    assert.match((await supplier.ask('CURRENT  INVENTORY?')).cards[0].text,/75\.000 KG/);
    assert.match((await supplier.ask('Show me my deals.')).cards[0].path,new RegExp(deal.id));
    assert.equal((await outsider.ask('my deals')).cards.length,0);
    assert.match((await buyer.ask('my deals')).cards[0].path,new RegExp(deal.id));
    assert.ok((await buyer.ask('buyer dashboard')).cards.length);
    assert.ok((await supplier.ask('supplier dashboard')).cards.some(c=>c.text.includes('75 KG')));
    assert.equal((await buyer.ask('open marketplace')).cards[0].path,'/marketplace');
    const counts=writeCounts();
    assert.equal((await buyer.ask('make requirement')).draft.targetType,'REQUIREMENT');
    assert.equal((await supplier.ask('make listing')).draft.targetType,'LISTING');
    for(const q of ['unknown','inject','external URL'])await buyer.ask(q,false,'error');
    assert.equal(writeCounts(),counts);
    console.log('PASS origins, authentication, one-use tickets, all intents, owner isolation, live stock, read-only drafts, duplicate turns and rejected tool arguments');
    const before=calls.length;
    delayed=true;
    const cancelId=outsider.nextId();
    outsider.send({type:'ask',text:'make listing',speak:true,id:cancelId});
    await until(()=>calls.length>before);
    outsider.send({type:'cancel',id:cancelId});
    await wait(1100);
    assert.equal(calls.length,before+1);
    assert.ok(!outsider.frames.some(f=>f.id===cancelId&&f.type==='answer'));
    const closed=once(buyer.ws,'close');
    await ticket('buyer','en-IN',204,ui,'/'+t.id);
    await closed;
    supplier.ws.close();outsider.ws.close();
    console.log('PASS cancellation and owned revocation');
  }
  if(!phase || phase==='api' || phase==='transport'){
    const hi=await open(await ticket('admin','hi-IN'));
    hi.send({type:'listen',id:1,speak:true});
    await until(()=>hi.frames.some(f=>f.type==='listen'||f.type==='error'));
    assert.equal(hi.frames[0]?.type,'listen',JSON.stringify([hi.frames,errors]));
    hi.ws.send(Buffer.alloc(960));
    await until(()=>hi.frames.some(f=>Buffer.isBuffer(f)||f.type==='error'));
    assert.ok(hi.frames.some(Buffer.isBuffer),JSON.stringify([hi.frames,errors]));
    assert.equal(hi.frames.filter(f=>f.type==='answer').length,1);
    assert.match(hi.frames.find(f=>f.answer).answer.message,/मेरा स्टॉक/);
    assert.equal(hi.frames.find(Buffer.isBuffer).subarray(0,4).toString(),'RIFF');
    assert.ok(!JSON.stringify(hi.frames).includes('INVENTED'));
    hi.ws.close();
    console.log('PASS Hindi provider socket, duplicate transcript, bounded speech and ignored bot/tool messages');
    await restart(9000);
    tokens.member=(await call('member','auth/login',{email:'member@example.org',password})).accessToken;
    const short=await open(await ticket('member'));
    const ended=once(short.ws,'close',{signal:AbortSignal.timeout(13000)});
    await ended;
    await ticket('member','en-IN',401);
    commonServerArgs.splice(commonServerArgs.indexOf('--ai.voice.enabled=true'),1);
    await restart();
    assert.ok(!(await call('buyer','ai/capabilities')).voice);
    await ticket('buyer','en-IN',503);
    await inventory(l.id,100,phase==='transport'?0:25);
    console.log('PASS JWT expiry and feature-off isolation');
  }
  assert.deepEqual(errors,[]);
}
