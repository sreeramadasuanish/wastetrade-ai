import assert from 'node:assert/strict';

export async function verifyDashboard({browser,ui,api,tokens,call,supply,publish,offer,accept,sql}){
  const requirement={material:'Brass',unit:'KG',quantity:'10',category:'METAL',minimumQuality:'B',
    minPrice:'1',maxPrice:'20',location:'Pune'};
  const first=await publish('buyer','requirements',requirement);
  const second=await publish('buyer','requirements',requirement);
  sql("insert into listings(id,business_id,created_by,category,material,unit,remaining_quantity,price_per_unit,quality,description,location,status) "
    +"select gen_random_uuid(),business_id,id,'METAL','Brass','KG',100,12,'A','Stage 7 scale fixture','Pune','ACTIVE' "
    +"from users cross join generate_series(1,101) where name='supplier'");
  sql("insert into listings(id,business_id,created_by,category,material,unit,remaining_quantity,price_per_unit,quality,description,location,status) "
    +"select gen_random_uuid(),business_id,id,'METAL','Brass','KG',100,12,'A','Stage 7 inactive fixture','Pune',fixture.status "
    +"from users cross join (values ('PAUSED'),('CLOSED')) fixture(status) where name='supplier'");

  const matchPage=async id=>call('buyer','matches?requirementId='+id+'&page=0&size=50');
  const firstMatches=await matchPage(first.id);
  const nextMatches=await call('buyer','matches?requirementId='+first.id+'&page=1&size=50');
  const lastMatches=await call('buyer','matches?requirementId='+first.id+'&page=2&size=50');
  const secondMatches=await matchPage(second.id);
  assert.equal(firstMatches.totalElements,101);
  assert.equal(nextMatches.totalElements,101);
  assert.equal(secondMatches.totalElements,101);
  const allIds=new Set([...firstMatches.items,...nextMatches.items,...lastMatches.items].map(x=>x.listing.id));
  assert.equal(allIds.size,101);
  const union0=await call('buyer','matches/eligible?page=0&size=50');
  const union1=await call('buyer','matches/eligible?page=1&size=50');
  const union2=await call('buyer','matches/eligible?page=2&size=50');
  const unionIds=new Set([...union0.items,...union1.items,...union2.items].map(x=>x.match.listing.id));
  assert.equal(union0.totalElements,101);
  assert.equal(unionIds.size,101,'aggregate destination must show every distinct listing once');
  const dashboard=await call('buyer','dashboard');
  assert.equal(dashboard.buyer.activeRequirements,2);
  assert.equal(dashboard.buyer.distinctEligibleMatches,101);
  const activeReqs=await call('buyer','requirements?view=active');
  assert.equal(activeReqs.totalElements,2);
  const emptyPassword='Stage7-empty-'+Date.now();
  const emptyEmail='stage7-empty-'+Date.now()+'@example.org';
  await call('empty','auth/register',{name:'Stage 7 Empty',email:emptyEmail,password:emptyPassword,
    businessName:'Stage 7 Empty '+Date.now(),address:'1 Test Road',city:'Pune',state:'MH',postalCode:'411001'},201);
  tokens.empty=(await call('empty','auth/login',{email:emptyEmail,password:emptyPassword})).accessToken;
  const emptyDashboard=await call('empty','dashboard');
  assert.equal(emptyDashboard.supplier.totalListings,0);
  assert.equal(emptyDashboard.supplier.activeListings,0);
  assert.deepEqual(emptyDashboard.supplier.availableQuantityByUnit,[]);
  assert.equal(emptyDashboard.buyer.activeRequirements,0);
  assert.equal(emptyDashboard.buyer.distinctEligibleMatches,0);
  const fullyReserved=await supply('Brass');
  const fullReservation=await offer('buyer',fullyReserved.id,100);
  const fullDeal=await accept(fullReservation.id);
  assert.equal((await call('buyer','dashboard')).buyer.distinctEligibleMatches,101,
    'fully reserved active listings are not eligible matches');

  const latencies=[];
  sql('select pg_stat_statements_reset()');
  for(let i=0;i<12;i++){
    const before=performance.now();
    assert.equal((await call('buyer','dashboard')).buyer.distinctEligibleMatches,101);
    latencies.push(performance.now()-before);
  }
  latencies.sort((a,b)=>a-b);
  const selects=sql("select coalesce(sum(calls),0)::int from pg_stat_statements where dbid=(select oid from pg_database where datname=current_database()) and query ilike 'select%' and query not ilike '%pg_stat_statements%'");
  console.log('STAGE7 dashboard 101-listing n=12 p50/p95/max ms and SELECT calls',
    Math.round(latencies[5]),Math.round(latencies[Math.ceil(latencies.length*.95)-1]),Math.round(latencies.at(-1)),selects);

  const context=await browser.newContext();
  await context.addInitScript(token=>localStorage.setItem('wastetrade_access_token',token),tokens.buyer);
  const page=await context.newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror',e=>console.error('Stage 7 browser error:',e.message));
  await page.goto(ui+'/dashboard');
  await page.getByRole('link',{name:/Eligible matches/}).waitFor();
  await page.locator('a[href="/matches?scope=all"]').click();
  await page.goBack();
  await page.waitForURL(/\/dashboard\?view=buyer$/);
  assert.equal(await page.getByRole('tab',{name:'Buyer view'}).getAttribute('aria-selected'),'true',
    'back navigation preserves selected dashboard view');
  await page.locator('a[href="/matches?scope=all"]').click();
  await page.getByText('101 distinct eligible listings',{exact:true}).waitFor();
  assert.equal(await page.getByText('Best fit for Brass').count(),12,'aggregate destination renders the first page of distinct listings');
  const docs=await page.evaluate(()=>performance.getEntriesByType('navigation').length);
  await page.getByRole('button',{name:'Next'}).click();
  await page.getByText('Page 2 of 9 (101 total)').waitFor();
  assert.equal(await page.getByText('Best fit for Brass').count(),12,'aggregate listing pagination advances independently of requirement pagination');
  await page.getByRole('button',{name:'Previous'}).click();
  await page.getByText('Page 1 of 9 (101 total)').waitFor();

  const lastUnionPage=await call('buyer','matches/eligible?page=8&size=12');
  assert.equal(lastUnionPage.items.length,5);
  for(let i=0;i<7;i++) await page.getByRole('button',{name:'Next'}).click();
  await page.getByText('Page 8 of 9 (101 total)').waitFor();
  await page.getByRole('button',{name:'Next'}).click();
  await page.getByText('Page 9 of 9 (101 total)').waitFor();
  for(const row of lastUnionPage.items) await call('supplier','listings/'+row.match.listing.id+'/close',{});
  await page.getByText('Page 8 of 8 (96 total)').waitFor();
  assert.equal(await page.getByText('96 distinct eligible listings',{exact:true}).count(),1,
    'aggregate pagination moves to the last valid page after the current page disappears');

  await call('buyer','deals/'+fullDeal.id+'/cancel',{});
  await page.getByText('97 distinct eligible listings',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>performance.getEntriesByType('navigation').length),docs,
    'live dashboard count refresh must not reload the document');
  console.log('PASS 101 overlapping IDs, aggregate pagination recovery, reservation cancellation and live refresh');

  await call('buyer','requirements/'+second.id+'/close',{});
  await page.getByText('97 distinct eligible listings',{exact:true}).waitFor();
  await page.getByRole('link',{name:/Dashboard/}).first().click();
  await page.getByRole('tab',{name:'Buyer view'}).click();
  await page.locator('a[href="/requirements?view=active"]').waitFor();
  assert.equal(await page.locator('a[href="/requirements?view=active"]').count(),1);
  assert.equal(await page.locator('a[href="/matches?scope=all"]').count(),1);
  assert.ok(await page.locator('a[href="/offers?view=active&direction=received&role=buyer"]').count());
  assert.ok(await page.locator('a[href="/deals?status=CONFIRMED&role=buyer"]').count());
  const closedRow=page.locator('li').filter({hasText:'CLOSED'}).filter({hasText:'Brass'}).first();
  await closedRow.waitFor();
  assert.equal(await closedRow.getByRole('link').getAttribute('href'),'/requirements?view=all',
    'closed requirement must not open actionable matches');

  const linkedOffer=await offer('buyer',fullyReserved.id,10);
  const deal=await accept(linkedOffer.id);
  assert.equal(deal.status,'CONFIRMED');
  const otherSupply=await publish('other','listings',{material:'Brass',quantity:'100',unit:'KG',category:'METAL',quality:'A',pricePerUnit:'12',description:'Stage 7 role fixture',location:'Pune'});
  const incoming=await offer('supplier',otherSupply.id,10);
  const sellerBuyerDeal=await call('other','offers/'+incoming.id+'/accept',{},201);
  const dualRole=await call('supplier','dashboard');
  assert.equal(dualRole.supplier.confirmedDeals,1);
  assert.equal(dualRole.buyer.confirmedDeals,1);
  assert.equal((await call('supplier','deals?status=CONFIRMED&role=supplier')).totalElements,1);
  assert.equal((await call('supplier','deals?status=CONFIRMED&role=buyer')).totalElements,1);
  assert.equal((await call('supplier','deals?status=CONFIRMED')).totalElements,2);
  assert.equal((await call('buyer','deals?status=CONFIRMED&role=buyer')).totalElements,1);
  await call('buyer','deals/'+deal.id+'/complete',{});
  assert.equal((await call('buyer','deals?status=CONFIRMED&role=buyer')).totalElements,0);
  const history=await call('buyer','deals?status=COMPLETED');
  assert.equal(history.totalElements,1);
  assert.equal((await call('supplier','deals?status=COMPLETED&role=supplier')).totalElements,1);
  assert.equal((await call('supplier','deals?status=COMPLETED&role=buyer')).totalElements,0);
  await call('other','deals/'+sellerBuyerDeal.id+'/cancel',{});
  assert.equal((await call('supplier','deals?status=CANCELLED&role=buyer')).totalElements,1);
  await call('supplier','listings/'+fullyReserved.id+'/close',{});
  assert.equal((await call('buyer','deals?status=COMPLETED')).items[0].id,deal.id,
    'completed deal history remains available after listing closure');
  console.log('PASS deal status filters, close-safe history and active-requirement navigation');

  const pending=await offer('buyer',fullyReserved.id,5).catch(async()=>{
    const another=await supply('Brass');
    return offer('buyer',another.id,5);
  });
  const received=await call('supplier','offers?direction=received&role=supplier&actionable=true');
  assert.ok(received.items.some(x=>x.id===pending.id));
  const sellerContext=await browser.newContext();
  await sellerContext.addInitScript(token=>localStorage.setItem('wastetrade_access_token',token),tokens.supplier);
  const sellerPage=await sellerContext.newPage();
  sellerPage.setDefaultTimeout(12000);
  const offerReads=[];
  sellerPage.on('request',request=>{if(request.url().includes('/api/v1/offers?')) offerReads.push(request.url());});
  await sellerPage.goto(ui+'/dashboard?view=supplier');
  const activeOffersRead=sellerPage.waitForResponse(response=>response.url().includes('/api/v1/offers?')&&response.ok());
  await sellerPage.locator('a[href="/offers?view=active&direction=received&role=supplier"]').first().click();
  await sellerPage.waitForURL(/\/offers\?/);
  await activeOffersRead;
  assert.ok(offerReads.some(url=>new URL(url).searchParams.get('actionable')==='true'
    && new URL(url).searchParams.get('direction')==='received'
    && new URL(url).searchParams.get('role')==='supplier'));
  await sellerContext.close();
  await context.close();
  console.log('PASS actionable received-offer destination');
}
