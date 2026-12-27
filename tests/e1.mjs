import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';

// Read-only shortlist for human review. A name or run suffix never establishes provenance.
function review(sql,id,proven){
  const row=JSON.parse(sql(`begin read only;
    select json_build_object('id',l.id,'owner',l.business_id,'creator',l.created_by,
      'revision',l.revision,'status',l.status,'image',l.image_key,
      'shared',exists(select from listings s where s.image_key=l.image_key and s.id<>l.id),
      'offers',(select count(*) from offers o where o.listing_id=l.id),
      'deals',(select count(*) from offers o join deals d on d.offer_id=o.id where o.listing_id=l.id),
      'siblings',(select count(*) from listings s where s.business_id=l.business_id and s.id<>l.id),
      'members',(select count(*) from users u where u.business_id=l.business_id),
      'requirements',(select count(*) from requirements r where r.business_id=l.business_id))
    from listings l where l.id='${id}'; commit;`));
  return {...row,unusedDraft:proven.has(id)&&row.status==='DRAFT'&&!row.offers&&!row.deals&&!row.shared};
}

export async function dryRun({call,listing,sql,supply,compete,accept,inventory,api,tokens,root}){
  const draft=()=>call('supplier','listings',listing('DashMetal b715de60'),201);
  const genuine=await draft(), fixture=await draft(), unused=await draft();
  const active=await supply('Copper');
  const proven=new Set([fixture.id,unused.id,active.id]);
  const data=new FormData();
  data.append('file',new Blob([Buffer.from('89504e470d0a1a0a0000000d','hex')],{type:'image/png'}),'test.png');
  const response=await fetch(api+'/api/v1/listings/'+fixture.id+'/image',{method:'POST',
    headers:{Authorization:'Bearer '+tokens.supplier},body:data});
  assert.equal(response.status,200);
  sql(`update listings set image_key=(select image_key from listings where id='${fixture.id}') where id='${genuine.id}'`);
  await call('supplier','requirements',{material:'Paper',category:'PAPER',unit:'KG',quantity:'12',minimumQuality:'B',minPrice:'1',maxPrice:'20',location:'Pune'},201);
  const shared=review(sql,fixture.id,proven);
  assert.ok(shared.shared && !shared.unusedDraft && shared.members===2 && shared.requirements===1 && shared.siblings===3);
  assert.ok(existsSync(resolve(root,shared.image)));
  assert.equal(review(sql,genuine.id,proven).unusedDraft,false);
  assert.equal(review(sql,unused.id,proven).unusedDraft,true);
  let before;
  const results=await compete(active.id,['buyer','other'].map(actor=>({
    actor,path:'offers',body:{listingId:active.id,quantity:'20',pricePerUnit:'12'}
  })),'listings',()=>{before=review(sql,active.id,proven)});
  assert.deepEqual(results,[201,201]);
  assert.equal(before.offers,0);
  const changed=review(sql,active.id,proven);
  assert.equal(changed.offers,2);
  assert.notDeepEqual(changed,before,'stale manifest must be discarded');
  await accept(sql("select id from offers where listing_id='"+active.id+"' order by id limit 1"));
  const protectedRow=review(sql,active.id,proven);
  assert.equal(protectedRow.deals,1);
  assert.equal(protectedRow.unusedDraft,false);
  await inventory(active.id,100,20);
  assert.deepEqual(review(sql,fixture.id,proven),shared);
  assert.equal(sql('select count(*) from listings'),'4');
  console.log('PASS mixed business, shared image, unused draft, intervening offer, protected reservation');
}
