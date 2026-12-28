import assert from 'node:assert/strict';

export async function verify({browser,ui,call,listing,tokens,sql,publish,inventory,offer,supply}) {
  if(process.argv.includes('--filters')) {
    const l=await supply('Zinc');
    const proposal=await offer('buyer',l.id,5);
    const page=await browser.newPage();
    page.setDefaultTimeout(15000);
    await page.addInitScript(t=>localStorage.setItem('wastetrade_access_token',t),tokens.supplier);
    const button=name=>page.getByRole('button',{name,exact:true});
    const path='offers/'+proposal.id;
    await page.goto(ui+'/offers?unit=KG&sort=oldest&direction=received');
    await page.getByRole('button',{name:/unit .*KG/i}).click();
    await page.waitForURL(url=>!url.searchParams.has('unit')&&url.searchParams.get('sort')==='oldest');
    await page.getByRole('link',{name:'Respond',exact:true}).waitFor();
    await call('supplier','listings/'+l.id+'/pause',{});
    await page.getByText('No active negotiations').waitFor();
    await button('All history').click();
    await page.getByText(/Listing is not active/).waitFor();
    await page.getByRole('link',{name:'View history',exact:true}).click();
    await button('Reject').waitFor();
    assert.equal(await button('Accept offer').count(),0);
    await call('supplier','listings/'+l.id+'/resume',{});
    await button('Accept offer').waitFor();
    await page.getByRole('link',{name:'Back to Offers',exact:true}).click();
    assert.equal(new URL(page.url()).searchParams.get('sort'),'oldest');
    const accepted=await call('supplier',path+'/accept',{reviewToken:(await call('supplier',path)).revisions[0].reviewToken},201);
    await page.goto(ui+'/deals?unit=KG&sort=price_asc&role=supplier');
    await page.getByRole('button',{name:/unit .*KG/i}).click();
    await page.waitForURL(url=>!url.searchParams.has('unit')&&!url.searchParams.has('sort')&&url.searchParams.get('role')==='supplier');
    await page.getByRole('link',{name:'View deal',exact:true}).waitFor();
    await call('buyer','deals/'+accepted.id+'/cancel',{});
    await page.getByText('No deals in this view').waitFor();
    await button('Cancelled').click();
    await page.getByRole('link',{name:'View deal',exact:true}).waitFor();
    await page.close();
    console.log('PASS unit removal preserves date sort, clears numeric sort, blocked history and live deal changes');
    return;
  }
  const day=sql("select (now() at time zone 'Asia/Kolkata')::date");
  const dates='createdFrom='+day+'&createdTo='+day;
  const accept=(o,actor='supplier')=>call(actor,'offers/'+o.id+'/accept',{reviewToken:o.reviewToken},201);
  const total=async(actor,path)=>(await call(actor,path)).totalElements;
  async function compare(actor){
    const dash=await call(actor,'dashboard');
    for(const role of ['buyer','supplier']){
      const side=dash[role];
      for(const status of ['CONFIRMED','CANCELLED','COMPLETED'])
        assert.equal(side[status.toLowerCase()+'Deals'],await total(actor,'deals?status='+status+'&role='+role));
      assert.equal(side.receivedPendingOffers,await total(actor,'offers?direction=received&actionable=true&role='+role));
    }
    assert.equal(dash.supplier.totalListings,await total(actor,'listings/mine?view=all'));
    assert.equal(dash.supplier.activeListings,await total(actor,'listings/mine?scope=published'));
    assert.equal(dash.supplier.ownerActiveListings,await total(actor,'listings/mine?view=active'));
    assert.equal(dash.buyer.activeRequirements,await total(actor,'requirements?view=active'));
    assert.equal(dash.buyer.distinctEligibleMatches,await total(actor,'matches/eligible'));
    return dash;
  }
  assert.equal((await compare('other')).supplier.totalListings,0);
  const l=await supply('Copper');
  const extra=await publish('other','listings',listing('Tin'));
  const pending=await offer('buyer',l.id,40);
  const counter=await call('supplier','offers/'+pending.id+'/counter',
    {quantity:'30',pricePerUnit:'11',reviewToken:pending.reviewToken},201);
  assert.equal(await total('buyer','offers?actionable=true&direction=sent'),0);
  assert.equal(await total('buyer','offers?actionable=true&direction=received'),1);
  assert.equal(await total('supplier','offers?actionable=true&direction=sent'),1);
  assert.equal(await total('buyer','offers?status=SUPERSEDED&direction=sent&'+dates),1);
  assert.equal(await total('buyer','offers?status=SUPERSEDED&actionable=true'),0);
  const c=await accept(counter,'buyer');
  const bought=await accept(await offer('supplier',extra.id,10),'other');
  const cancelled=await accept(await offer('buyer',l.id,20));
  await call('buyer','deals/'+cancelled.id+'/cancel',{});
  await inventory(l.id,100,30);
  const seller=await compare('supplier');
  assert.deepEqual([seller.supplier.confirmedDeals,seller.buyer.confirmedDeals,seller.supplier.cancelledDeals],[1,1,1]);
  assert.equal(+seller.supplier.availableQuantityByUnit[0].availableQuantity,70);
  assert.equal(await total('supplier','deals'),3);
  assert.equal(await total('supplier','deals?role=supplier&unit=KG&sort=quantity_desc&material=opp&counterparty=BUYER&'+dates),2);
  assert.equal(await total('supplier','deals?counterparty=supplier'),0);
  assert.equal(await total('supplier','deals?createdTo=2001-01-01'),0);
  assert.equal(await total('other','deals?material=copper'),0);
  assert.equal(await total('other','offers?listingId='+l.id),0);
  await call('other','deals/'+c.id,undefined,403);
  await call('other','offers/'+pending.id,undefined,403);
  for(const path of ['offers?sort=quantity_desc','deals?createdFrom=2028-01-02&createdTo=2028-01-01','offers?sort=bad'])
    await call('supplier',path,undefined,400);
  console.log('PASS empty and dual roles, latest before direction, filters, participant isolation and totals');
  const blocked=await offer('buyer',l.id,10);
  await call('supplier','listings/'+l.id+'/pause',{});
  assert.equal(await total('supplier','offers?actionable=true'),0);
  const row=(await call('supplier','offers?status=PENDING')).items[0];
  assert.ok(row.reason && row.canReject && !row.canAccept);
  assert.ok((await call('buyer','offers?status=PENDING')).items[0].canWithdraw);
  await call('supplier','listings/'+l.id+'/resume',{});
  assert.equal(await total('supplier','offers?actionable=true'),1);
  await call('supplier','offers/'+blocked.id+'/reject',{});
  const withdrawn=await offer('buyer',l.id,10);
  await call('supplier','listings/'+l.id+'/close',{});
  await call('buyer','offers/'+withdrawn.id+'/withdraw',{});
  await call('buyer','deals/'+c.id+'/complete',{});
  await call('supplier','deals/'+bought.id+'/cancel',{});
  await inventory(l.id,70,0);
  for(const actor of ['buyer','supplier']){
    const revs=(await call(actor,'offers/'+pending.id)).revisions;
    assert.deepEqual(revs.map(o=>o.status),['SUPERSEDED','ACCEPTED']);
    assert.deepEqual(revs.map(o=>+o.quantity),[40,30]);
    assert.equal(await total(actor,'offers?status=REJECTED'),1);
    assert.equal(await total(actor,'offers?status=WITHDRAWN'),1);
    assert.equal(await total(actor,'deals?status=COMPLETED'),1);
    assert.equal((await call(actor,'deals/'+c.id)).listingDiscoverable,false);
  }
  assert.equal(sql("select count(*) from offers where listing_id='"+l.id+"'"),'5');
  assert.equal(sql("select count(*) from deals where status='COMPLETED'"),'1');
  console.log('PASS blocked, resumed, rejected, withdrawn, closed parent, retained revisions and terminal deals');
  sql(`insert into listings(id,business_id,created_by,category,material,unit,remaining_quantity,price_per_unit,quality,description,location,status)
    select gen_random_uuid(),business_id,id,'METAL','Brass','KG',100,12,'A','Scale','Pune','ACTIVE' from users cross join generate_series(1,53) where name='supplier';
    insert into requirements(id,business_id,created_by,category,material,unit,quantity,minimum_quality,min_price,max_price,location,status,required_by)
    select gen_random_uuid(),business_id,id,'METAL','Brass','KG',10,'B',1,20,'Pune','ACTIVE',case when n=53 then date '${day}'-1 end
    from users cross join generate_series(1,53) n where name='buyer';`);
  const buyer=await compare('buyer');
  assert.deepEqual([buyer.buyer.activeRequirements,buyer.buyer.distinctEligibleMatches],[52,53]);
  const ids=new Set();
  for(const page of [0,1])for(const item of (await call('buyer','matches/eligible?size=50&page='+page)).items)ids.add(item.match.listing.id);
  assert.equal(ids.size,53);
  const stock=await supply('Zinc');
  const proposals=[];
  for(let n=1;n<=13;n++) proposals.push(await offer('buyer',stock.id,n));
  const expired=await supply('Lead');
  await offer('buyer',expired.id,1);
  await call('supplier','listings/'+expired.id,{...listing('Lead'),revision:expired.revision,availableFrom:'2000-01-01',availableUntil:'2000-01-02'},200,'PUT');
  assert.equal((await compare('supplier')).supplier.receivedPendingOffers,13);
  const sorted=await call('supplier','offers?actionable=true&unit=KG&sort=quantity_desc&size=2&page=6');
  assert.equal(sorted.items[0].id,proposals[0].id);
  console.log('PASS overlap beyond 50, expired parent and filtered count before pagination');

  const page=await browser.newPage({viewport:{width:390,height:850}});
  page.setDefaultTimeout(15000);
  await page.addInitScript(t=>localStorage.setItem('wastetrade_access_token',t),tokens.supplier);
  const button=name=>page.getByRole('button',{name,exact:true});
  const link=path=>page.locator('a[href="'+path+'"]').first();
  await page.goto(ui+'/dashboard?view=supplier');
  await link('/listings?view=active').waitFor();
  await link('/listings?scope=available&unit=KG').waitFor();
  await link('/offers?view=active&direction=received&role=supplier').click();
  await page.getByText('Page 1 of 2 (13 total)').waitFor();
  await button('Next').click();
  await page.getByText('Page 2 of 2 (13 total)').waitFor();
  await link('/offers/'+proposals[0].id).click();
  await page.getByRole('link',{name:'Back to Offers',exact:true}).click();
  await page.getByText('Page 2 of 2 (13 total)').waitFor();
  await call('buyer','offers/'+proposals[0].id+'/withdraw',{});
  await page.waitForURL(url=>url.pathname==='/offers'&&!url.searchParams.has('page'));
  await button('All history').click();
  await page.getByText('Filter and sort').click();
  await page.locator('select[name=status]').selectOption('WITHDRAWN');
  await page.locator('input[name=material]').fill('Zinc');
  await button('Apply filters').click();
  await link('/offers/'+proposals[0].id).waitFor();
  await page.goto(ui+'/deals');
  await page.getByText('No deals in this view').waitFor();
  await button('Completed').click();
  await link('/deals/'+c.id).click();
  await page.getByText('Completed at').waitFor();
  await page.getByRole('link',{name:'Back to Deals',exact:true}).click();
  await link('/deals/'+c.id).waitFor();
  await button('All history').click();
  await link('/deals/'+cancelled.id).waitFor();
  await page.goBack();
  await page.waitForURL(/status=COMPLETED/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.goto(ui+'/dashboard?view=buyer');
  await link('/requirements?view=active').waitFor();
  await link('/deals?status=CANCELLED&role=buyer').click();
  await link('/deals/'+bought.id).waitFor();
  await page.close();
  console.log('PASS mobile dashboard links, role filters, history, Back and live last-page recovery');
}
