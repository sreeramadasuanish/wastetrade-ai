import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';

let reply,delay;
const calls=[],errors=[];
export async function provider(req,res) {
  try {
    const parts=[];
    for await (const part of req) parts.push(part);
    assert.equal(req.url,'/v2/chat/completions');
    assert.equal(req.headers['api-subscription-key'],'test-only');
    const {model,messages,max_tokens,response_format}=JSON.parse(Buffer.concat(parts).toString());
    assert.equal(model,'sarvam-105b-conversations');
    assert.equal(max_tokens,256);
    assert.equal(response_format.type,'json_object');
    const serialized=messages[1].content;
    assert.doesNotMatch(serialized,/878\.91|771\.55|[\da-f]{8}-[\da-f]{4}-|fixture|example.org|token|budget|draft/i);
    const data=JSON.parse(serialized);
    calls.push(data);
    const revision=data.history.length;
    const result=reply ?? (data.highlights?{revision,highlight:revision>1?'PRICE':'LATEST'}:
      {revision,price:data.prices.MIDPOINT?'MIDPOINT':'LISTED',size:revision?'LATEST':'LIMIT'});
    reply=undefined;
    if(delay){const hold=delay;delay=undefined;await hold;}
    res.writeHead(200,{'Content-Type':'application/json'});
    res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(result)},finish_reason:'stop'}]}));
  } catch(e){errors.push(e.message);res.writeHead(500);res.end();}
}

function hold() {
  const before=calls.length;
  let release;
  delay=new Promise(r=>release=r);
  return async action=>{
    for(let i=0;i<200 && calls.length===before;i++)await wait(10);
    try {assert.ok(calls.length>before,errors.join());await action();}
    finally {release();}
  };
}

export async function verify({browser,ui,api,call,listing,tokens,publish,offer,inventory,sql,restart,commonServerArgs,setTime}) {
  const phase=process.argv.find(x=>x.startsWith('--only='))?.slice(7);
  setTime('2028-02-28T11:00:00Z');
  const stock=(props={})=>publish('supplier','listings',{...listing('Copper'),...props});
  const need={material:'Copper',quantity:'60',unit:'KG',minimumQuality:'B',category:'METAL',
    minPrice:'1',maxPrice:'878.91',location:'Pune'};
  const l=await stock(),r=await publish('buyer','requirements',need);
  const link={listingId:l.id,requirementId:r.id};
  const base='ai/negotiation/';
  const suggest=(actor,request,status)=>call(actor,base+'suggest',{locale:'en-IN',...request},status);
  const summary=(actor,o,status)=>call(actor,base+'summary',{offerId:o.id,locale:'en-IN'},status);
  const accept=(o,actor='supplier')=>call(actor,'offers/'+o.id+'/accept',{reviewToken:o.reviewToken},201);
  const counter=(actor,o,quantity,pricePerUnit)=>call(actor,'offers/'+o.id+'/counter',
    {quantity,pricePerUnit,reviewToken:o.reviewToken},201);
  const count=()=>Number(sql('select count(*) from offers'));
  const post=async(path,body,actor='supplier')=>fetch(api+'/api/v1/'+path,{method:'POST',
    headers:{Authorization:'Bearer '+tokens[actor],'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!phase || phase==='api') {
    await suggest('supplier',{listingId:l.id},403);
    await suggest('other',link,403);
    await suggest('buyer',{...link,draft:{quantity:'-1'}},400);
    assert.equal(calls.length,0);
    const input={...link,respectBudget:true,draft:{quantity:'42.555',pricePerUnit:'771.55'}};
    const first=await suggest('buyer',input);
    assert.deepEqual([first.terms.quantity,first.terms.total,+first.maximum,count()],['42.555','510.66',60,0]);
    const check=()=>post(base+'review?snapshot='+first.snapshot+'&summary=false',{...input,locale:'en-IN'},'buyer');
    assert.equal((await check()).status,204);
    const bid=await call('buyer','offers',{...link,quantity:'50',pricePerUnit:'10'},201);
    assert.equal((await check()).status,409);
    await suggest('buyer',link,409);
    const thread={offerId:bid.id};
    await suggest('buyer',thread,403);
    await suggest('supplier',{...thread,respectBudget:true},403);
    await summary('other',bid,403);
    assert.equal(calls.length,1);
    const competing=await offer('other',l.id,75);
    const during=hold();
    const stale=suggest('supplier',thread,409);
    await during(()=>accept(competing));
    await stale;
    const smaller=await suggest('supplier',thread);
    assert.deepEqual([+smaller.terms.quantity,+smaller.terms.pricePerUnit,count()],[25,11,2]);
    assert.equal(calls.at(-1).history.length,1);
    assert.doesNotMatch(JSON.stringify(smaller),/878\.91|reviewToken|771\.55/);
    const revision=hold();
    const old=summary('buyer',bid,409);
    let c;
    await revision(async()=>{c=await counter('supplier',bid,'20','11');});
    await old;
    await suggest('buyer',thread,409);
    const buyer=await suggest('buyer',{offerId:c.id,respectBudget:true});
    assert.deepEqual([buyer.terms.pricePerUnit,buyer.terms.total],['10.50','210.00']);
    const last=await counter('buyer',c,buyer.terms.quantity,buyer.terms.pricePerUnit);
    const confirmed=await accept(last);
    await inventory(l.id,100,95);
    const history=await call('buyer','offers/'+bid.id);
    const end=await summary('member',bid);
    assert.deepEqual(end.revisions.map(x=>x.id),history.revisions.map(x=>x.id));
    assert.match(end.nextAction,/confirmed/);
    await suggest('supplier',{offerId:last.id},409);
    assert.equal((await call('supplier','dashboard')).supplier.receivedPendingOffers,0);
    const second={...link,listingId:(await stock()).id};
    assert.equal(+(await suggest('buyer',second)).maximum,40);
    await call('buyer','deals/'+confirmed.id+'/cancel',{});
    assert.equal(+(await suggest('buyer',second)).maximum,60);
    await inventory(l.id,100,75);
    const competingId=sql("select id from deals where offer_id='"+competing.id+"'");
    await call('other','deals/'+competingId+'/complete',{});
    await call('supplier','deals/'+competingId+'/complete',{},409);
    await inventory(l.id,25,0);
    console.log('PASS private linked terms, stale history and reservation, both counters, partial coverage, summary, cancellation and completion');
    const race=await stock();
    const bids=[await offer('buyer',race.id,70),await offer('other',race.id,70)];
    assert.equal((await call('supplier','dashboard')).supplier.receivedPendingOffers,2);
    const responses=await Promise.all(bids.map(o=>post('offers/'+o.id+'/accept',{reviewToken:o.reviewToken})));
    assert.deepEqual(responses.map(r=>r.status).sort(),[201,409]);
    await inventory(race.id,100,70);
    assert.equal((await call('supplier','dashboard')).supplier.receivedPendingOffers,1);
    const low=await publish('buyer','requirements',{...need,maxPrice:'9'});
    const noTerms=await suggest('buyer',{...second,requirementId:low.id,respectBudget:true});
    assert.ok(!noTerms.terms && noTerms.reason==='BUDGET');
    console.log('PASS concurrent confirmation conflict, SQL, dashboard and budget fallback');
    for(const bad of [{revision:9,price:'LISTED',size:'LIMIT'},{revision:0,price:'LISTED',size:9999},
      {revision:0,price:'MARKET',size:'HALF'},{revision:0,price:'LISTED',size:'LIMIT',extra:true}]) {
      reply=bad;await suggest('other',{listingId:l.id},502);
    }
    delay=wait(3100);
    await suggest('other',{listingId:l.id},504);
    const until=await stock({availableUntil:'2028-02-28'});
    const pending=await offer('buyer',until.id,5);
    for(const [row,action] of [[second,()=>call('supplier','listings/'+second.listingId+'/close',{})],
        [{listingId:until.id},()=>setTime('2028-02-29T11:00:00Z')]]) {
      const gate=hold();
      const request=suggest('other',{listingId:row.listingId},409);
      await gate(action);
      await request;
    }
    await suggest('supplier',{offerId:pending.id},409);
    assert.match((await summary('supplier',pending)).nextAction,/unavailable/);
    console.log('PASS invalid outputs, timeout, closure and expiry during inference, blocked history');
    const flag=commonServerArgs.indexOf('--ai.negotiation.enabled=true');
    assert.ok(flag>=0);
    commonServerArgs.splice(flag,1);
    const before=calls.length;
    await restart();
    await suggest('buyer',{listingId:l.id},503);
    await summary('supplier',pending,503);
    await offer('buyer',l.id,3);
    assert.equal(calls.length,before);
    console.log('PASS provider off and manual trading');
  }
  if(!phase || phase==='browser') {
    const open=async(actor,path,width)=>{
      const page=await browser.newPage({viewport:{width,height:840}});
      page.setDefaultTimeout(12000);
      page.on('pageerror',e=>errors.push(e.message));
      await page.addInitScript(t=>localStorage.setItem('wastetrade_access_token',t),tokens[actor]);
      await page.goto(ui+path);
      return page;
    };
    const btn=(p,name)=>p.getByRole('button',{name,exact:true}).first();
    const fit=async p=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const p=await open('buyer','/matches?requirementId='+r.id,390);
    await p.getByRole('link',{name:'Express interest',exact:true}).first().click();
    await p.locator('#offer-quantity').fill('15');
    const price=p.locator('#offer-price');
    await price.fill('9');
    const gate=hold();
    await btn(p,'Suggest terms').click();
    await gate(()=>btn(p,'Cancel request').click());
    await wait(200);
    assert.equal(await btn(p,'Apply suggestion').count(),0);
    reply={revision:0,price:'UNSUPPORTED',size:'LIMIT'};
    await btn(p,'Suggest terms').click();
    await btn(p,'Retry suggest terms').click();
    await btn(p,'Apply suggestion').waitFor();
    await call('buyer','requirements/'+r.id,{...need,maxPrice:'20',expectedUpdatedAt:r.updatedAt},200,'PUT');
    await btn(p,'Apply suggestion').waitFor({state:'hidden'});
    assert.equal(await price.inputValue(),'9');
    await p.getByRole('checkbox',{name:/linked budget/}).check();
    await btn(p,'Suggest terms').click();
    await p.getByText('Estimated total INR 180.00').waitFor();
    await fit(p);
    await btn(p,'Apply suggestion').click();
    assert.equal(await price.inputValue(),'9');
    await btn(p,'Replace terms').click();
    await p.getByText(/Suggestion applied/).waitFor();
    assert.equal(await price.inputValue(),'12.00');
    await price.fill('10');
    await btn(p,'Send offer').click();
    await btn(p,'Confirm and send').waitFor();
    assert.equal(count(),0);
    await btn(p,'Confirm and send').click();
    await p.waitForURL('**/offers/*');
    assert.equal(count(),1);
    const path=new URL(p.url()).pathname;
    const s=await open('supplier',path,1280);
    await btn(s,'Summarize').click();
    await s.getByText(/Latest · Buyer/).waitFor();
    await btn(s,'Counteroffer').click();
    await btn(s,'Suggest terms').click();
    await s.getByText('Estimated total INR 165.00').waitFor();
    await btn(s,'Apply suggestion').click();
    await btn(s,'Replace terms').click();
    await s.getByText(/Suggestion applied/).waitFor();
    await btn(s,'Send counteroffer').click();
    await btn(s,'Confirm and send').waitFor();
    assert.equal(count(),1);
    await btn(s,'Confirm and send').click();
    await btn(p,'Accept offer').waitFor();
    assert.equal(count(),2);
    await inventory(l.id,100,0);
    await btn(p,'Accept offer').click();
    await btn(p,'Accept & reserve').click();
    await p.waitForURL('**/deals/*');
    await inventory(l.id,100,15);
    await s.getByText('ACCEPTED',{exact:true}).first().waitFor();
    await btn(s,'Summarize').click();
    await s.getByText('Deal is confirmed.').waitFor();
    await call('buyer','deals/'+p.url().split('/').pop()+'/complete',{});
    await s.getByText('Deal is confirmed.').waitFor({state:'hidden'});
    await btn(s,'Summarize').click();
    await s.getByText('Deal is completed.').waitFor();
    await fit(s);
    await inventory(l.id,85,0);
    await s.close();await p.close();
    console.log('PASS Chrome mobile matches, cancel, retry, budget edit, replace, manual edit, zero writes before send, desktop counter, live acceptance, completion and history');
  }
  assert.deepEqual(errors,[]);
}
