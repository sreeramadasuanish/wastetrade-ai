import assert from 'node:assert/strict';

export async function verifyViews({browser,ui,call,tokens,sql,publish,listing}) {
  const day=sql("select (now() at time zone 'Asia/Kolkata')::date");
  sql(`insert into listings(id,business_id,created_by,category,material,unit,remaining_quantity,price_per_unit,quality,description,location,status,available_from,available_until)
    select gen_random_uuid(),business_id,id,'METAL',m,'KG',qty,15,'A','Test','Delhi',st,date '${day}'+a,date '${day}'+b
    from users cross join (values ('Past','PAUSED',50,-2,-1),('Future','ACTIVE',10,1,2),
    ('Held','PAUSED',100,1,2),('Sold','ACTIVE',0,1,2),('Draft','DRAFT',0,-2,-1),
    ('Removed','REMOVED',1,1,2),('Closed','CLOSED',4,1,2)) v(m,st,qty,a,b) where name='supplier';
    insert into requirements(id,business_id,created_by,category,material,unit,quantity,minimum_quality,min_price,max_price,location,status,required_from,required_by)
    select gen_random_uuid(),business_id,id,'METAL',m,'KG',50,'B',10,20,'Delhi',st,date '${day}'+a,date '${day}'+b
    from users cross join (values ('Past','ACTIVE',-2,-1),('Future','ACTIVE',1,2),
    ('Draft','DRAFT',-2,-1),('Closed','CLOSED',-2,-1)) v(m,st,a,b) where name='buyer';`);
  async function categories(actor,path,expected) {
    const all=[];
    for(const [view,names] of Object.entries(expected)){
      const result=await call(actor,path+'?view='+view);
      assert.deepEqual(result.items.map(x=>x.material).sort(),names,view);
      all.push(...names);
    }
    assert.deepEqual((await call(actor,path)).items.map(x=>x.material).sort(),all.sort());
  }
  await categories('supplier','listings/mine',{active:[],history:['Closed','Past','Removed','Sold'],paused:['Held'],upcoming:['Future'],drafts:['Draft']});
  await categories('buyer','requirements',{active:[],expired:['Past'],closed:['Closed'],drafts:['Draft'],upcoming:['Future'],fulfilled:[]});
  const page=await browser.newPage();
  page.setDefaultTimeout(15000);
  await page.addInitScript(t=>localStorage.setItem('wastetrade_access_token',t),tokens.supplier);
  await page.goto(ui+'/listings?view=paused&minQuantity=50&unit=KG');
  await page.getByText('Unavailable for purchase').waitFor();
  await page.getByText(/Available \(unreserved\) 100/).waitFor();
  await page.getByText('Resume',{exact:true}).click();
  await page.getByText('No listings in this view').waitFor();
  await page.getByRole('button',{name:'Upcoming',exact:true}).click();
  await page.getByRole('heading',{name:'Held',exact:true}).waitFor();
  await page.close();
  console.log('PASS priority, legacy defaults, paused unreserved quantity and resume into upcoming');
  const l=await publish('supplier','listings',listing('Tin'));
  const r=await publish('buyer','requirements',{material:'Tin',unit:'KG',quantity:'100',category:'METAL',minimumQuality:'B',minPrice:'1',maxPrice:'20',location:'Pune'});
  const o=await call('buyer','offers',{listingId:l.id,requirementId:r.id,pricePerUnit:'12',quantity:'100'},201);
  const d=await call('supplier','offers/'+o.id+'/accept',{reviewToken:o.reviewToken},201);
  await call('supplier','deals/'+d.id+'/complete',{});
  sql("update requirements set required_from=null,required_by=date '"+day+"'-1 where id='"+r.id+"'");
  for(const view of ['completed','fulfilled','expired','awaiting']){
    const result=await call('buyer','requirements?view='+view+'&q=Tin');
    assert.equal(result.totalElements,['fulfilled','completed'].includes(view)?1:0);
  }
  console.log('PASS completed priority over expiry, no awaiting duplication');
}

export async function verify({browser,ui,call,listing,tokens,sql,publish,inventory}) {
  const day=sql("select (now() at time zone 'Asia/Kolkata')::date");
  const mine=(q='',actor='supplier')=>call(actor,'listings/mine?'+q);
  const demand=(q='',actor='buyer')=>call(actor,'requirements?'+q);
  const market=q=>call('buyer','marketplace?'+q);
  sql(`insert into listings(id,business_id,created_by,category,material,unit,remaining_quantity,price_per_unit,quality,description,location,status,available_until)
    select gen_random_uuid(),business_id,id,'METAL','Batch '||n,case when n>105 then 'PIECE' else 'KG' end,
    50,15,'A','Sorted','Delhi','ACTIVE',case when n%2=0 then date '${day}' end
    from users cross join generate_series(1,110) n where name='supplier';
    insert into requirements(id,business_id,created_by,category,material,unit,quantity,minimum_quality,min_price,max_price,location,status,required_by)
    select gen_random_uuid(),business_id,id,'METAL','Batch '||n,'KG',50,'A',10,20,'Delhi','ACTIVE',date '${day}'
    from users cross join generate_series(1,105) n where name='buyer';`);
  const dated=new Set(sql('select id from listings where available_until is not null').split(/\r?\n/));
  const common='view=active&q=batch&unit=KG&category=METAL&city=delhi&minQuality=B&quality=A&minPrice=15&maxPrice=15&minQuantity=50&maxQuantity=50&createdFrom='+day+'&createdTo='+day+'&windowFrom='+day+'&windowTo='+day;
  for(const read of [market,mine,demand]){
    const rows=[];
    for(let page=0;page<3;page++){
      const result=await read(common+'&sort=quantity_desc&size=50&page='+page);
      assert.equal(result.totalElements,105);
      rows.push(...result.items.map(x=>x.id));
    }
    assert.deepEqual(rows,[...new Set(rows)].sort());
    assert.equal(rows.length,105);
    assert.equal((await read(common+'&endsWithinDays=0')).totalElements,read===demand?105:52);
    for(const sort of ['oldest','newest','price_asc','price_desc','quantity_asc','start','deadline']){
      const result=await read(common+'&sort='+sort);
      assert.deepEqual(result.items.map(x=>x.id),sort==='deadline' && read!==demand
        ? rows.filter(id=>dated.has(id)).slice(0,12) : rows.slice(0,12));
    }
  }
  assert.equal((await mine('view=all','other')).totalElements,0);
  assert.equal((await demand('view=all','other')).totalElements,0);
  assert.equal((await market('unit=PIECE')).totalElements,5);
  assert.equal((await demand('unit=KG&minPrice=21')).totalElements,0);
  for(const q of ['unit=KG&maxQuantity=1&minQuantity=2','sort=price_desc','minPrice=5','createdFrom=2028-01-02&createdTo=2028-01-01','windowTo=2000-01-01&windowFrom=2020-01-01','endsWithinDays=-1','sort=unknown','view=history'])
    await call('buyer','marketplace?'+q,undefined,400);
  console.log('PASS 110 listings, 105 requirements, filters, all sorts, pagination, isolation and invalid ranges');

  const steel=listing('Steel');
  const l=await publish('supplier','listings',steel);
  const need={material:'Steel',unit:'TONNE',quantity:'0.100',category:'METAL',minimumQuality:'B',minPrice:'1',maxPrice:'20000',location:'Pune'};
  const r=await publish('buyer','requirements',need);
  async function reserve(quantity){
    const o=await call('buyer','offers',{listingId:l.id,requirementId:r.id,pricePerUnit:'12',quantity},201);
    return call('supplier','offers/'+o.id+'/accept',{reviewToken:o.reviewToken},201);
  }
  const check=async (read,view,total)=>assert.equal((await read('q=Steel&view='+view)).totalElements,total,view);
  const d=await reserve('100');
  await check(mine,'active',1);
  await check(market,'active',0);
  await check(demand,'awaiting',1);
  await check(demand,'fulfilled',1);
  assert.equal((await mine('scope=available&q=Steel')).totalElements,0);
  assert.equal((await mine('scope=published&q=Steel')).totalElements,1);
  const page=await browser.newPage({viewport:{width:390,height:820}});
  page.setDefaultTimeout(15000);
  await page.addInitScript(t=>localStorage.setItem('wastetrade_access_token',t),tokens.buyer);
  const button=name=>page.getByRole('button',{name,exact:true});
  await page.goto(ui+'/requirements?view=fulfilled&q=Steel');
  await page.getByText(/Demand fully covered/).waitFor();
  await call('buyer','deals/'+d.id+'/cancel',{});
  await page.getByText('No requirements in this view').waitFor();
  await button('Active').click();
  await page.getByText('Steel',{exact:true}).first().waitFor();
  const partial=await reserve('40');
  await call('supplier','deals/'+partial.id+'/complete',{});
  await inventory(l.id,60,0);
  assert.equal((await demand('q=Steel&unit=TONNE&minQuantity=0.06&maxQuantity=0.06')).totalElements,1);
  await call('buyer','requirements/'+r.id+'/close',{});
  await check(demand,'closed',1);
  await button('Closed').click();
  await page.getByText(/Unmet at present/).waitFor();
  assert.equal(await page.locator('a[href*="/matches?"]').count(),0);
  const o=await call('other','offers',{listingId:l.id,quantity:'60',pricePerUnit:'12'},201);
  const sold=await call('supplier','offers/'+o.id+'/accept',{reviewToken:o.reviewToken},201);
  await call('supplier','deals/'+sold.id+'/complete',{});
  await check(mine,'history',1);
  const exhausted=await call('supplier','listings/'+l.id);
  await call('supplier','listings/'+l.id,{...steel,revision:exhausted.revision},200,'PUT');
  await check(mine,'active',1);
  await check(market,'active',1);
  console.log('PASS reservations, matching units, cancellation, live reclassification, partial sale, unmet closure and restock');

  await page.goto(ui+'/marketplace');
  await page.getByLabel('Search materials').fill('Batch');
  await button('Search').click();
  await button('Filters').click();
  await page.locator('select[name=unit]').selectOption('KG');
  await page.locator('input[name=maxQuantity]').fill('50');
  await page.locator('select[name=sort]').selectOption('quantity_asc');
  await button('Apply filters').click();
  await page.waitForURL(/quantity_asc/);
  await button('Next').click();
  await page.waitForURL(/page=1/);
  const saved=page.url();
  await page.reload();
  await button('Remove Unit').click();
  await page.waitForURL(url=>!url.searchParams.has('page')&&!url.searchParams.has('sort'));
  await page.goBack();
  assert.equal(page.url(),saved);
  await button('Remove Unit').waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.goto(ui+'/marketplace?view=active&q=Steel&page=90');
  await page.waitForURL(url=>url.pathname==='/marketplace'&&!url.searchParams.has('page'));
  await page.getByText('Steel',{exact:true}).first().waitFor();
  await page.close();
  console.log('PASS mobile drawer, chips, Back, refresh, page reset and clamp');
}
