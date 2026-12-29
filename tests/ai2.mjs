import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';

const calls=[], errors=[];
let reply, delay;
const example='At least 500 kg of Grade A copper in Pune, up to ₹450/kg';
const filters={q:'Copper',city:'Pune',unit:'KG',minQuantity:'500',quality:'A',maxPrice:'450'};
const success={changes:filters,issues:[]};
export async function provider(req,res) {
  try {
    const parts=[];
    for await (const part of req) parts.push(part);
    assert.equal(req.url,'/v2/chat/completions');
    assert.equal(req.headers['api-subscription-key'],'test-only');
    const {model,messages,max_tokens}=JSON.parse(Buffer.concat(parts).toString());
    assert.equal(model,'sarvam-105b');
    const data=JSON.parse(messages[1].content);
    assert.equal(max_tokens,data.facts?350:650);
    if(data.facts) {
      assert.deepEqual(Object.keys(data).sort(),['facts','locale','perspective']);
      for(const f of data.facts) assert.deepEqual(Object.keys(f).sort(),['action','id','value']);
      assert.ok(!JSON.stringify(data).includes('Copper'));
    } else assert.ok(!data.perspective && data.input.query);
    calls.push(data);
    const response=reply;reply=undefined;
    if(delay){const hold=delay;delay=undefined;await hold;}
    if(typeof response==='number'){res.writeHead(response);res.end('{}');return;}
    const result=response || (data.facts ? {ids:data.facts.slice(0,4).map(({id})=>id)} : success);
    res.writeHead(200,{'Content-Type':'application/json'});
    res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(result)},finish_reason:'stop'}]}));
  } catch(e){errors.push(e.message);res.writeHead(500);res.end();}
}

export async function verify({browser,ui,call,listing,tokens,publish,offer,inventory,sql,restart,commonServerArgs,setTime}) {
  const phase=process.argv.find(x=>x.startsWith('--only='))?.slice(7);
  const run=name=>!phase || phase===name;
  const search='ai/marketplace/interpret',insights='ai/dashboard/insights';
  const input={query:example,locale:'en-IN',filters:{category:'METAL',sort:'oldest'}};
  const insight=(actor,perspective=actor,code=200)=>call(actor,insights,{perspective,locale:'en-IN'},code);
  const stock=(props={})=>publish('supplier','listings',{...listing('Copper','600'),...props});
  const open=async(actor,path,width=390)=>{
    const p=await browser.newPage({viewport:{width,height:840}});
    p.setDefaultTimeout(14000);
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(t=>localStorage.setItem('wastetrade_access_token',t),tokens[actor]);
    await p.goto(ui+path);
    await p.locator('main').waitFor();
    return p;
  };
  const btn=(p,name)=>p.getByRole('button',{name,exact:true}).first();
  function hold() {
    let release;
    const before=calls.length;
    delay=new Promise(r=>release=r);
    return async()=>{for(let i=0;i<150&&calls.length===before;i++)await wait(10);
      assert.ok(calls.length>before);return release;};
  }
  const fits=async p=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  const cap=await call('buyer','ai/capabilities');
  assert.deepEqual(cap,{descriptions:true,speech:true,search:true,insights:true});
  setTime('2028-02-28T11:00:00Z');
  if(run('errors')) {
    await call('buyer',search,{...input,filters:{scope:'all'}},400);
    await call('buyer',search,{...input,locale:'xx'},400);
    await call('buyer',search,{...input,query:'a'.repeat(601)},400);
    await insight('other','admin',400);
    assert.equal((await insight('other','buyer')).items.length,0);
    assert.equal(calls.length,0);
    for(const changes of [{status:'ACTIVE'},{scope:'all'},{page:'1'},{q:'DROP TABLE listings'},{q:'<i>bad</i>'},
      {category:'SECRET'},{sort:'random'},{sort:'bogus',minQuantity:'1'},{unit:'BOX'},{minQuantity:'-1'},{q:'https://example.org'}]){
      reply={changes,issues:[]}; await call('buyer',search,input,502);
    }
    reply={changes:{q:'copper scrap',unit:'KG',minQuantity:'500',maxPrice:'199.99',city:''},issues:[]};
    assert.deepEqual((await call('buyer',search,{...input,query:'500 kg of copper scrap under ₹200 per kg'})).changes,
      {q:'copper scrap',unit:'KG',minQuantity:'500',maxPrice:'199.99'});
    reply={changes:{q:'copper scrap',windowFrom:'2024-01-01',windowTo:'2024-12-31'},issues:[]};
    await call('buyer',search,{...input,query:'500 kg of copper scrap under ₹200 per kg'},502);
    reply={changes:{minQuantity:'100'},issues:[]};
    assert.ok((await call('buyer',search,{...input,query:'at least 100 copper'})).clarifications.length);
    reply={changes:{minPrice:'40',maxPrice:'20',unit:'KG'},issues:[]};
    assert.ok((await call('buyer',search,input)).clarifications.length);
    reply={changes:{city:'Pune'},issues:['RADIUS']};
    assert.ok((await call('buyer',search,{...input,query:'near Pune within 10 km'})).unsupported[0].includes('Distance'));
    reply={changes:{windowFrom:'2028-02-29',endsWithinDays:'3'},issues:[]};
    assert.equal((await call('buyer',search,{...input,query:'tomorrow ending within 3 days'})).changes.windowFrom,'2028-02-29');
    assert.equal(calls.at(-1).businessDay,'2028-02-28');
    delay=wait(3100);
    await call('buyer',search,input,504);
    console.log('PASS invalid inputs, empty, hostile, ambiguous, dates, timeout');
  }

  if(run('search')||run('dashboard')) {
    const expired=await stock({availableUntil:'2028-02-28'});
    setTime('2028-02-29T11:00:00Z');
    const paused=await stock(), removed=await stock(), zero=await stock();
    await call('supplier','listings/'+paused.id+'/pause',{});
    await call('admin','admin/listings/'+removed.id+'/remove',{reason:'AI2 isolated check'});
    sql("update listings set remaining_quantity=0 where id='"+zero.id+"'");
    const future=await stock({availableFrom:'2028-03-02'});
    const rows=[await stock({availableUntil:'2028-03-01'})];
    const size=run('dashboard')?53:14;
    for(let i=1;i<size;i++)rows.push(await stock());
    if(run('search')) {
      const suggestion=await call('buyer',search,input);
      assert.deepEqual(suggestion.changes,filters);
      const found=[];
      for(let page=0;page<Math.ceil(size/12);page++){
        const read=changes=>call('buyer','marketplace?'+new URLSearchParams({...input.filters,...changes,page,size:12}));
        const actual=await read(suggestion.changes),manual=await read(filters);
        assert.deepEqual(actual,manual);assert.equal(actual.totalElements,size);
        found.push(...actual.items.map(x=>x.id));
      }
      assert.deepEqual(new Set(found),new Set(rows.map(x=>x.id)));
      for(const row of [expired,paused,removed,zero,future])assert.ok(!found.includes(row.id));
      reply={changes:{q:'No Such Product'},issues:[]};
      const empty=await call('buyer',search,{...input,query:'No Such Product'});
      assert.equal((await call('buyer','marketplace?'+new URLSearchParams(empty.changes))).totalElements,0);
      const p=await open('buyer','/marketplace?category=METAL&sort=oldest&page=1');
      const count=calls.length;
      await p.getByText('Search with AI',{exact:true}).click();
      const text=p.getByLabel('Describe the material you need');
      await text.fill(example);
      assert.equal(calls.length,count);
      await btn(p,'Interpret search').click();
      await btn(p,'Edit filters').click();
      assert.equal(await p.locator('dialog [name=city]').inputValue(),'Pune');
      await btn(p,'Close filters').click();
      await btn(p,'Apply suggested filters').click();
      await p.waitForURL(url=>url.searchParams.get('q')==='Copper');
      for(const [k,v] of Object.entries({...input.filters,...filters}))assert.equal(new URL(p.url()).searchParams.get(k),v);
      assert.ok(!new URL(p.url()).searchParams.has('page'));
      await btn(p,'Next').click();
      await p.waitForURL(url=>url.searchParams.get('page')==='1');
      await btn(p,'Interpret search').click();
      await btn(p,'Apply suggested filters').click();
      assert.equal(new URL(p.url()).searchParams.get('page'),'1');
      await fits(p);
      await p.goBack();
      await p.waitForURL(url=>!url.searchParams.has('page'));
      const late=hold();
      await btn(p,'Interpret search').click();
      const release=await late();
      await p.getByLabel('Filter by material category').selectOption('PAPER');release();
      await p.waitForURL(url=>url.searchParams.get('category')==='PAPER');
      await wait(300);assert.equal(await btn(p,'Apply suggested filters').count(),0);
      const cancel=hold();
      await btn(p,'Interpret search').click();
      const finish=await cancel();await btn(p,'Cancel').click();finish();
      reply=403;
      await btn(p,'Interpret search').click();await btn(p,'Retry interpretation').waitFor();
      await p.getByLabel('Filter by material category').selectOption('METAL');
      await p.getByText(new RegExp('of '+size+' available listings')).waitFor();
      const noPaid=calls.length;
      const extra=await stock();
      await p.getByText(new RegExp('of '+(size+1)+' available listings')).waitFor();
      assert.equal(calls.length,noPaid);
      await call('supplier','listings/'+extra.id+'/pause',{});
      await p.close();
      console.log('PASS manual parity, eligibility, paging, preview, editing, Back, cancellation, late filters, manual fallback and live results');
    }

    if(run('dashboard')) {
      const need={material:'Copper',quantity:'40',unit:'KG',minimumQuality:'B',category:'METAL',
        minPrice:'1',maxPrice:'20',location:'Pune',requiredBy:'2028-03-01'};
      const req=await publish('buyer','requirements',need);
      await publish('buyer','requirements',{...need,unit:'PIECE',quantity:'7'});
      await publish('buyer','requirements',{...need,requiredFrom:'2028-03-05',requiredBy:'2028-03-06'});
      const pieces=await stock({unit:'PIECE',material:'Wire',quantity:'8'});
      const accept=async o=>call('supplier','offers/'+o.id+'/accept',{reviewToken:o.reviewToken},201);
      const bid=await call('buyer','offers',{listingId:rows[1].id,requirementId:req.id,quantity:'8',pricePerUnit:'12'},201);
      const deal=await accept(bid);
      await accept(await offer('buyer',pieces.id,2));
      await offer('buyer',rows[2].id,2);
      await inventory(rows[1].id,600,8);
      const a=await insight('supplier'),supplier=calls.at(-1).facts;
      const b=await insight('buyer'),buyer=calls.at(-1).facts;
      const supplierDash=await call('supplier','dashboard'),buyerDash=await call('buyer','dashboard');
      assert.equal(a.version,supplierDash.insightVersions.supplier);
      assert.equal(b.version,buyerDash.insightVersions.buyer);
      const values=(facts,action)=>facts.filter(x=>x.action===action).map(x=>x.value).sort();
      assert.deepEqual(values(supplier,'AVAILABLE'),['31792 KG','6 PIECE']);
      assert.deepEqual(values(supplier,'RESERVED'),['2 PIECE','8 KG']);
      assert.deepEqual(values(supplier,'OFFERS'),['1']);
      assert.equal(supplierDash.supplier.receivedPendingOffers,1);
      assert.deepEqual(values(supplier,'UPCOMING'),['1']);
      assert.deepEqual(values(supplier,'DEADLINE'),['1']);
      assert.deepEqual(values(buyer,'UPCOMING'),['1']);
      assert.deepEqual(values(buyer,'DEADLINE'),['2']);
      assert.deepEqual(values(buyer,'MATCHES'),['52']);
      assert.equal(buyerDash.buyer.distinctEligibleMatches,52);
      assert.equal((await call('buyer','matches/eligible')).totalElements,52);
      assert.deepEqual(values(buyer,'DEMAND'),['32 KG','7 PIECE']);
      assert.deepEqual(values(buyer,'CONFIRMED'),['2']);
      assert.equal(sql("select count(*) from deals where status='CONFIRMED'"),'2');
      assert.equal(sql("select sum(o.quantity)::int from deals d join offers o on d.offer_id=o.id where d.status='CONFIRMED'"),'10');
      const select=items=>({ids:items.map(({id})=>id)});
      reply=select(supplier.filter(f=>f.action==='RESERVED'));
      const reserved=await insight('supplier');
      for(const item of reserved.items){
        assert.ok(item.path.endsWith('&unit='+item.value.split(' ')[1]));
        const details=await call('supplier',item.path.slice(1));
        assert.equal(details.totalElements,1);
        assert.equal(Number(details.items[0].quantity),parseInt(item.value));
      }
      const before=calls.length;
      assert.deepEqual((await insight('other','supplier')).items,[]);
      assert.deepEqual((await insight('other','buyer')).items,[]);
      assert.equal(calls.length,before);
      for(const item of [{id:'F999',action:'MATCHES'},{id:'F0',action:'OFFERS'},
          {...buyer[0],text:'Guaranteed profit 987654'}, {...buyer[0],path:'https://invalid'}]){
        reply={items:[item]};await insight('buyer','buyer',502);
      }
      for(const ids of [['F999'],['F0','F0'],[],[{id:'F0',action:'OFFERS'}]]){
        reply={ids};await insight('buyer','buyer',502);
      }
      const page=await open('buyer','/dashboard?view=buyer',1280);
      const panel=page.getByRole('region',{name:'AI dashboard insights'});
      const generate=btn(page,'Generate AI Insights');
      await generate.waitFor();
      reply={items:[{id:'F0',action:'ACTIVE',text:'Fabricated 987654'}]};
      await generate.click();
      await btn(page,'Retry insights').waitFor();
      assert.equal(await page.getByText(/987654/).count(),0);
      reply=select(buyer.filter(f=>['MATCHES','DEMAND'].includes(f.action)));
      await btn(page,'Retry insights').click();
      await panel.getByText(/52 distinct/).waitFor();
      await panel.getByText(/32 KG/).waitFor();
      assert.equal(await panel.getByText('Compare matches').getAttribute('href'),'/matches?scope=all');
      const noPaid=calls.length;
      const added=await stock();
      await panel.getByText(/Outdated insights/).waitFor();
      assert.equal(calls.length,noPaid);
      const slow=hold();
      const stale=insight('buyer','buyer',409);
      const release=await slow();
      await call('buyer','deals/'+deal.id+'/cancel',{});
      release();await stale;
      await inventory(rows[1].id,600,0);
      await insight('buyer');
      assert.deepEqual(values(calls.at(-1).facts,'DEMAND'),['40 KG','7 PIECE']);
      assert.deepEqual(values(calls.at(-1).facts,'MATCHES'),['54']);
      assert.deepEqual(values(calls.at(-1).facts,'CANCELLED'),['1']);
      await page.getByRole('tab',{name:'Supplier view'}).click();
      await generate.click();
      await panel.getByText(/No activity/).waitFor();
      await page.close();
      const mobile=await open('supplier','/dashboard?view=supplier');
      reply=429;
      await btn(mobile,'Generate AI Insights').click();
      await btn(mobile,'Retry insights').waitFor();
      await mobile.getByText('All owned listings',{exact:true}).waitFor();
      await btn(mobile,'Retry insights').click();
      await btn(mobile,'Regenerate insights').waitFor();
      await fits(mobile);
      const prior=calls.length;
      const oldDay=(await call('supplier','dashboard')).insightVersions.supplier;
      setTime('2028-03-01T11:00:00Z');
      assert.notEqual((await call('supplier','dashboard')).insightVersions.supplier,oldDay);
      await mobile.evaluate(()=>window.dispatchEvent(new Event('online')));
      await mobile.getByText(/Outdated insights/).waitFor();
      assert.equal(calls.length,prior);
      await mobile.close();
      console.log('PASS dashboard role isolation, SQL and filtered links, 52 matches, partial, mixed stock, cancellation, invalidation and recovery');
    }
  }
  if(run('off')){
    for(const flag of ['--ai.search.enabled=true','--ai.insights.enabled=true','--calendar.evaluation=true']){
      assert.ok(commonServerArgs.includes(flag));commonServerArgs.splice(commonServerArgs.indexOf(flag),1);
    }
    await restart();
    assert.deepEqual(await call('buyer','ai/capabilities'),{speech:true,descriptions:true});
    await call('buyer',search,input,503);
    await insight('buyer','buyer',503);
    const p=await open('buyer','/marketplace');
    await p.getByLabel('Search materials').waitFor();
    assert.equal(await p.getByText('Search with AI').count(),0);
    await p.goto(ui+'/dashboard?view=buyer');
    await p.getByText('Buyer view',{exact:true}).waitFor();
    assert.equal(await btn(p,'Generate AI Insights').count(),0);
    await p.close();
    console.log('PASS feature switches, AI1 capabilities, manual access');
  }
  assert.deepEqual(errors,[]);
  console.log('PASS no browser or provider fixture errors');
}
