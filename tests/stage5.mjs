import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

export async function verifyLive({browser,ui,api,tokens,call,supply,offer,accept,sql,inventory}) {
  async function open(actor,path) {
    const context=await browser.newContext();
    await context.addInitScript(token=>{
      localStorage.setItem('wastetrade_access_token',token);
      window.hints=[];
      const parse=JSON.parse;
      JSON.parse=(...args)=>{
        const obj=parse(...args);
        if(obj?.version===1 && obj?.occurredAt) window.hints.push(obj);
        return obj;
      };
    },tokens[actor]);
    const page=await context.newPage();
    page.setDefaultTimeout(8500);
    page.on('pageerror',e=>console.error(e.message));
    const ready=page.waitForResponse(r=>r.url()===api+'/api/v1/live' && r.status()===200);
    await page.goto(ui+path);
    await ready;
    return page;
  }
  const listing=await supply('Copper');
  const market=await open('other','/marketplace');
  const buyer=await open('buyer','/listings/'+listing.id+'?offer=1');
  const qty=buyer.locator('#offer-quantity');
  await qty.fill('19');
  const card=market.getByText('Copper',{exact:true}).first();
  await card.waitFor();
  const search=market.getByPlaceholder(/Search materials/);
  await search.fill('unsent');
  await call('supplier','listings/'+listing.id+'/close',{});
  await card.waitFor({state:'hidden',timeout:5000});
  await buyer.waitForFunction(()=>document.querySelector('#offer-quantity')?.disabled ||
    [...document.querySelectorAll('button')].some(b=>b.textContent.includes('Send offer') && b.disabled));
  assert.equal(await qty.inputValue(),'19');
  assert.equal(await search.inputValue(),'unsent');
  console.log('PASS remote close, disabled action, retained offer terms and search');
  const stock=await supply('Zinc');
  const proposal=await offer('buyer',stock.id,100);
  const seller=await open('supplier','/offers/'+proposal.id);
  const acceptButton=seller.getByRole('button',{name:'Accept offer',exact:true});
  await acceptButton.waitFor();
  const zinc=market.getByText('Zinc',{exact:true}).first();
  await zinc.waitFor();
  sql("create function rollback_fixture() returns trigger language plpgsql as $$begin raise exception 'test rollback'; end$$; create constraint trigger fail_commit after insert on deals deferrable initially deferred for each row execute function rollback_fixture()");
  try {
    await accept(proposal.id,500);
    await delay(350);
    assert.equal(await seller.evaluate(()=>window.hints.length),0);
    await inventory(stock.id,100,0);
  } finally { sql('drop trigger fail_commit on deals; drop function rollback_fixture()'); }
  const deal=await accept(proposal.id);
  await acceptButton.waitFor({state:'hidden'});
  await zinc.waitFor({state:'hidden'});
  await seller.waitForFunction(()=>window.hints.some(h=>h.type==='OFFER_ACCEPTED'));
  const detail=await open('buyer','/deals/'+deal.id);
  const cancel=detail.getByRole('button',{name:'Cancel deal',exact:true});
  await cancel.waitFor();
  await call('supplier','deals/'+deal.id+'/cancel',{});
  await cancel.waitFor({state:'hidden'});
  await zinc.waitFor();
  await inventory(stock.id,100,0);
  const events=await market.evaluate(()=>window.hints);
  assert.ok(events.some(h=>h.ids.listingId===stock.id));
  assert.ok(events.every(h=>!h.ids.dealId && !h.ids.offerId && !h.ids.requirementId && h.type!=='DRAFT_CHANGED'));
  console.log('PASS rollback silence, acceptance, full reservation, cancellation and public scope');
  await market.route('**/api/v1/live',route=>route.abort());
  await market.context().setOffline(true);
  await delay(250);
  await market.context().setOffline(false);
  await market.evaluate(()=>window.dispatchEvent(new Event('online')));
  await market.getByText(/Reconnecting/).waitFor();
  await delay(500);
  const start=Date.now();
  await call('supplier','listings/'+stock.id+'/close',{});
  await zinc.waitFor({state:'hidden',timeout:10000});
  console.log('PASS fallback request to DOM ms',Date.now()-start);
  await market.unroute('**/api/v1/live');
  await market.evaluate(()=>window.dispatchEvent(new Event('online')));
  await market.getByText(/Reconnecting/).waitFor({state:'hidden',timeout:5000});
  for(const page of [seller,buyer,market,detail])
    assert.equal(await page.evaluate(()=>performance.getEntriesByType('navigation').length),1);
  console.log('PASS reconnect and retained documents');
}
