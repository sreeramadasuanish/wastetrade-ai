import assert from 'node:assert/strict';

export function seedV2(sql){
  assert.equal(sql("select max(version) from flyway_schema_history"),'2');
  sql(`insert into businesses(id,name,address,city,state,postal_code) values(gen_random_uuid(),'Old','Road','Pune','MH','411001');
    insert into users(id,business_id,name,email,credential_hash) select gen_random_uuid(),id,'old','old@example.org','unused' from businesses;
    insert into listings(id,business_id,created_by,category,material,unit,remaining_quantity,price_per_unit,quality,description,location)
      select gen_random_uuid(),business_id,id,'METAL','Copper','KG',10.125,12.34,'A','old','Pune' from users;
    insert into requirements(id,business_id,created_by,category,material,unit,quantity,minimum_quality,min_price,max_price,location)
      select gen_random_uuid(),business_id,id,'METAL','Copper','KG',10,'B',1,20,'Pune' from users`);
  const snapshot=()=>sql('select id,created_at,updated_at from listings union all select id,created_at,updated_at from requirements order by id');
  const before=snapshot();
  return ()=>{
    assert.equal(snapshot(),before);
    assert.equal(sql('select available_from is null and available_until is null and required_from is null and required_by is null from listings cross join requirements'),'t');
    console.log('PASS V2 populated upgrade preserves legacy windows and timestamps');
  };
}

export async function dates({browser,ui,call,listing,tokens,sql,upgrade}){
  const today=sql("select (now() at time zone 'Asia/Kolkata')::date");
  for(const supply of [true,false]){
    const actor=supply?'supplier':'buyer',kind=supply?'listings':'requirements';
    const [from,end]=supply?['availableFrom','availableUntil']:['requiredFrom','requiredBy'];
    const body=supply?listing('Copper'):{material:'Copper',category:'METAL',quantity:'10',unit:'KG',minimumQuality:'B',minPrice:'1',maxPrice:'20',location:'Pune'};
    const create=(fields,status=201)=>call(actor,kind,{...body,...fields},status);
    const row=await create({});
    assert.equal(row[from],today);
    assert.equal(row[end],null);
    const url=kind+'/'+row.id;
    const edit=(r,fields,status=200)=>call(actor,url,{...body,...(supply?{revision:r.revision}:{expectedUpdatedAt:r.updatedAt}),...fields},status,'PUT');
    const future='2036-02-29';
    const dated=await edit(row,{[from]:future,[end]:future});
    assert.equal(dated[end],future);
    await edit(row,{[end]:null},409);
    const legacy=await call(actor,url,{...body,...(supply?{revision:dated.revision}:{})},200,'PUT');
    assert.equal(legacy[from],future);
    assert.equal(legacy[end],future);
    const cleared=await edit(legacy,{[end]:null});
    assert.equal(cleared[end],null);
    assert.equal(cleared[from],future);
    await create({[from]:'2027-02-29'},400);
    await create({[from]:future,[end]:today},400);
    const expired=await create({[from]:'2000-01-01',[end]:'2000-01-01'});
    await call(actor,kind+'/'+expired.id+'/publish',{confirmed:true},409);
    await call(actor,url+'/publish',{confirmed:true});
    console.log('PASS',kind,'defaults, same-day, stale, omission, clear, invalid, expired');
    if(upgrade)continue;
    const p=await browser.newPage({timezoneId:supply?'Pacific/Honolulu':'Pacific/Kiritimati',viewport:{width:supply?390:1280,height:820}});
    p.setDefaultTimeout(9000);
    await p.addInitScript(t=>localStorage.setItem('wastetrade_access_token',t),tokens[actor]);
    await p.goto(ui+'/'+kind+'/new');
    assert.equal(await p.inputValue('#window-start'),today);
    await p.goto(ui+'/'+url+'/edit');
    await p.waitForFunction(d=>document.querySelector('#window-start')?.value===d,future);
    await p.fill('#window-end','2036-03-02');
    await p.focus('#window-end');
    await p.keyboard.press('Tab');
    await p.getByText('Clear end date').press('Enter');
    assert.equal(await p.inputValue('#window-end'),'');
    await p.fill('#window-end','2036-03-01');
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    const saved=p.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith(url));
    await p.locator('button[type=submit]').click();
    assert.equal((await (await saved).json())[end],'2036-03-01');
    await p.fill('#window-end','2036-03-05');
    await edit(await call(actor,url),{[end]:'2036-03-03'});
    await p.getByText(supply?'Listing changed since you opened it':'Requirement changed',{exact:true}).waitFor();
    assert.equal(await p.inputValue('#window-end'),'2036-03-05');
    await p.getByText('3 Mar 2036',{exact:false}).first().waitFor();
    await p.close();
    console.log('PASS editor',kind,'timezone, width, keyboard, save and remote preservation');
    if(!supply){
      const stale=await browser.newPage();
      stale.setDefaultTimeout(9000);
      await stale.addInitScript(t=>localStorage.setItem('wastetrade_access_token',t),tokens.buyer);
      await stale.route('**/api/v1/live',r=>r.abort());
      await stale.goto(ui+'/'+url+'/edit');
      await stale.waitForFunction(()=>document.querySelector('#window-end')?.value==='2036-03-03');
      await stale.fill('#window-end','2036-03-06');
      await edit(await call(actor,url),{[end]:'2036-03-04'});
      const response=stale.waitForResponse(r=>r.request().method()==='PUT');
      await stale.locator('button[type=submit]').click();
      assert.equal((await response).status(),409);
      await stale.getByText('4 Mar 2036',{exact:false}).first().waitFor();
      await stale.getByText('Review my entries against current demand').click();
      assert.equal(await stale.inputValue('#window-end'),'2036-03-06');
      await stale.close();
      console.log('PASS stale save recovery without SSE');
    }
  }
  const market=await call('buyer','marketplace');
  assert.equal(market.items[0].availableFrom,'2036-02-29');
  const req=(await call('buyer','requirements?status=ACTIVE')).items[0];
  const matches=await call('buyer','matches?requirementId='+req.id);
  assert.equal(matches.items[0].listing.availableFrom,'2036-02-29');
  assert.equal((await call('buyer','dashboard')).buyer.recentRequirements.find(r=>r.id===req.id).requiredFrom,'2036-02-29');
  console.log('PASS projections and unchanged eligibility');
}
