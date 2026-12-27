// Run with node tests/stage1.mjs --stage2 against the packaged backend.
import assert from 'node:assert/strict';

export async function verifyAvailability({browser,ui,api,password,call,listing,supply,publish,offer,accept,inventory,compete}) {
  const post=(id,action)=>call('supplier','listings/'+id+'/'+action,{});
  const mine=scope=>call('supplier','listings/mine?scope='+scope);
  const market=(query='')=>call('buyer','marketplace?'+query);
  const detail=id=>call('supplier','listings/'+id);
  const edit=(row,quantity,status=200)=>call('supplier','listings/'+row.id,
    {...listing(row.material,String(quantity)),revision:row.revision},status,'PUT');
  const login=async name=>{
    const page=await browser.newPage();
    page.setDefaultTimeout(10000);
    await page.goto(ui+'/login');
    await page.fill('#login-email',name+'@example.org');
    await page.fill('#login-password',password);
    await page.click('button[type=submit]');
    await page.waitForURL(ui+'/');
    return page;
  };
  const open=(page,path)=>page.goto(ui+'/'+path,{waitUntil:'networkidle'});
  const [seller,buyer]=await Promise.all(['supplier','buyer'].map(login));
  const draft=await call('supplier','listings',listing('Scrap','0'),201);
  await call('supplier','listings/'+draft.id+'/publish',{confirmed:true},409);
  const original=await supply('Aluminium');
  const {id}=original;
  await open(seller,'listings/'+id+'/edit');
  await seller.fill('#lst-description','Preserve this input');
  const deal=await accept((await offer('buyer',id,40)).id);
  await call('buyer','deals/'+deal.id+'/complete',{});
  const sold=await detail(id);
  assert.ok(sold.revision>original.revision);
  await edit(original,100,409);
  await edit({...original,revision:undefined},100,409);
  await seller.getByRole('button',{name:'Save changes'}).click();
  await seller.getByText('Listing changed since you opened it').waitFor();
  assert.equal(await seller.inputValue('#lst-description'),'Preserve this input');
  await seller.getByText('Use current stock and review').click();
  assert.equal(+await seller.inputValue('#lst-qty'),60);
  const paused=await post(id,'pause');
  assert.equal(paused.status,'PAUSED');
  assert.equal((await market()).totalElements,0);
  const resumed=await post(id,'resume');
  assert.ok(resumed.revision>paused.revision);
  await inventory(id,60,0);
  console.log('PASS revision, conflict UI, stock-only reconciliation and status commands');

  const large=await supply('Copper');
  const small=await publish('supplier','listings',listing('Steel','60'));
  const partial=await accept((await offer('buyer',large.id,95)).id);
  await edit(large,90,409);
  const sorted=await market('unit=KG&sort=quantity_desc&size=2');
  assert.equal(sorted.totalElements,3);
  assert.deepEqual(sorted.items.map(x=>x.id),[id,small.id].sort());
  assert.equal((await market('unit=KG&sort=quantity_desc&size=2&page=1')).items[0].id,large.id);
  assert.equal((await market('unit=KG&minQuantity=6')).totalElements,2);
  const proposal=await offer('other',large.id,5);
  const read=()=>market('unit=KG&sort=quantity_desc&size=3');
  const [before,full,...during]=await Promise.all([read(),accept(proposal.id),read(),read(),read()]);
  for(const snapshot of [before,...during]){
    assert.equal(snapshot.items.length,snapshot.totalElements);
    assert.ok([2,3].includes(snapshot.totalElements));
    assert.ok(snapshot.items.every(x=>+x.availableQuantity>0));
  }
  await inventory(large.id,100,100);
  for(const query of ['', 'unit=KG&minQuantity=0','unit=KG&sort=quantity_desc&size=2&page=1']){
    const results=await market(query);
    assert.equal(results.totalElements,2);
    assert.ok(results.items.every(x=>+x.availableQuantity>0));
    if(query.includes('page=1')) assert.equal(results.items.length,0);
  }
  assert.equal((await mine('published')).totalElements,3);
  assert.equal((await mine('available')).totalElements,2);
  const dash=(await call('supplier','dashboard')).supplier;
  assert.equal(dash.activeListings,3);
  assert.equal(+dash.availableQuantityByUnit[0].availableQuantity,120);
  await call('buyer','offers',{listingId:large.id,quantity:'1',pricePerUnit:'12'},409);
  await open(buyer,'marketplace');
  assert.equal(await buyer.getByText('Copper',{exact:true}).count(),0);
  await buyer.getByText('Steel',{exact:true}).waitFor();
  await open(buyer,'listings/'+large.id);
  await buyer.getByText(/All stock is currently reserved/).waitFor();
  assert.equal(await buyer.getByText('Express interest').count(),0);
  await open(seller,'listings');
  await seller.getByText('Fully reserved',{exact:true}).waitFor();
  await open(seller,'dashboard');
  const published = seller.getByRole('link',{name:'3 published · Includes zero availability',exact:true});
  await published.waitFor();
  assert.equal(await published.getAttribute('href'),'/listings?scope=published');
  console.log('PASS filtering, ordering, totals, reserved views, dashboard and eligibility');

  await call('other','deals/'+full.id+'/cancel',{});
  assert.equal((await market('q=Copper')).totalElements,1);
  await post(large.id,'close');
  await call('buyer','deals/'+partial.id+'/cancel',{});
  assert.equal((await market('q=Copper')).totalElements,0);
  await open(buyer,'listings/'+large.id);
  await buyer.getByText(/no longer available/).waitFor();
  assert.equal(await buyer.getByText('Express interest').count(),0);
  const last=await accept((await offer('buyer',id,60)).id);
  await call('buyer','deals/'+last.id+'/complete',{});
  await inventory(id,0,0);
  await open(buyer,'listings/'+id);
  await buyer.getByText(/Stock exhausted/).waitFor();
  assert.equal((await market()).totalElements,1);
  const restocked=await edit(await detail(id),10);
  assert.equal(+restocked.availableQuantity,10);
  await call('admin','admin/listings/'+small.id+'/remove',{reason:'Fixture'});
  assert.equal((await market()).totalElements,1);
  assert.equal((await mine('all')).totalElements,4);
  assert.equal((await detail(small.id)).status,'REMOVED');
  assert.equal((await detail(large.id)).status,'CLOSED');
  console.log('PASS release, exhaustion, restock, closure, removal and preserved history');
  // Two editors start from one revision. The second cannot silently overwrite the first.
  const results=await Promise.all(['buyer price','supplier price'].map(async description=>{
    const response=await seller.request.put(api+'/api/v1/listings/'+id,{
      headers:{Authorization:'Bearer '+await seller.evaluate(()=>localStorage.getItem('wastetrade_access_token'))},
      data:{...listing('Aluminium','10'),description,revision:restocked.revision}
    });
    return response.status();
  }));
  assert.deepEqual(results.sort(),[200,409]);
  console.log('PASS overlapping page reads and competing edits');
  const competing=await Promise.all(['buyer','other'].map(a=>offer(a,id,8)));
  const codes=await compete(id,competing.map(o=>'offers/'+o.id+'/accept'));
  assert.deepEqual(codes.sort(),[201,409]);
  await inventory(id,10,8);
  console.log('PASS concurrent reservations');
}
