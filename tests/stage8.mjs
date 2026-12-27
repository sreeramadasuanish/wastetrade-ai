import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const pngA=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
const pngB=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR42mP8z8BQDwAFgAI/ScLttAAAAABJRU5ErkJggg==','base64');

export async function verifyImages({api,call,listing,sql,tokens,restart,storageRoot}) {
  const headers={Authorization:'Bearer '+tokens.supplier};
  const create=()=>call('supplier','listings',listing('Stage 8 image'),201);
  const upload=async(id,bytes)=>{
    const form=new FormData();
    form.append('file',new Blob([bytes],{type:'image/png'}),'image.png');
    return fetch(api+'/api/v1/listings/'+id+'/image',{method:'POST',headers,body:form});
  };
  const get=async(id)=>fetch(api+'/api/v1/listings/'+id+'/image',{headers});
  const key=id=>sql("select image_key from listings where id='"+id+"'");
  const onDisk=k=>existsSync(join(storageRoot,...k.split('/')));
  const row=await create(), id=row.id;
  assert.equal((await upload(id,pngA)).status,200);
  const original=key(id);
  assert.ok(onDisk(original));

  assert.equal((await upload(id,pngB)).status,200);
  const replaced=key(id);
  assert.notEqual(replaced,original);
  assert.equal(onDisk(original),false,'old image deleted only after replacement commit');
  assert.deepEqual(Buffer.from(await (await get(id)).arrayBuffer()),pngB);
  console.log('PASS committed replacement and obsolete-file cleanup');

  sql("create function reject_photo_stage8() returns trigger language plpgsql as $$begin raise exception 'stage8 rollback fixture'; end$$; create constraint trigger photo_failure after update on listings deferrable initially deferred for each row execute function reject_photo_stage8()");
  const beforeFiles=new Set(readdirSync(join(storageRoot,'listings')));
  try {
    const failed=await upload(id,pngA);
    assert.equal(failed.status,500);
    assert.equal(key(id),replaced);
    assert.deepEqual(Buffer.from(await (await get(id)).arrayBuffer()),pngB);
    const afterFiles=readdirSync(join(storageRoot,'listings'));
    assert.deepEqual(afterFiles.filter(f=>!beforeFiles.has(f)),[],'rolled-back upload is removed');
  } finally {
    sql('drop trigger photo_failure on listings; drop function reject_photo_stage8()');
  }
  console.log('PASS failed replacement preserves old image and cleans new file');

  const concurrent=await Promise.all([upload(id,pngA),upload(id,pngB),get(id),get(id),get(id)]);
  assert.deepEqual(concurrent.slice(0,2).map(r=>r.status).sort(),[200,200]);
  for (const response of concurrent.slice(2)) {
    assert.equal(response.status,200,'concurrent image reads remain available during replacement');
    const bytes=Buffer.from(await response.arrayBuffer());
    assert.ok(bytes.equals(pngA)||bytes.equals(pngB));
  }
  const current=key(id), currentBytes=Buffer.from(await (await get(id)).arrayBuffer());
  assert.ok(currentBytes.equals(pngA)||currentBytes.equals(pngB));
  assert.ok(onDisk(current),'committed concurrent winner remains readable');
  assert.equal(onDisk(replaced),false);
  console.log('PASS serialized concurrent replacement; winner is readable');

  const deleted=await create();
  assert.equal((await upload(deleted.id,pngA)).status,200);
  const deleteKey=key(deleted.id);
  sql("create function reject_photo_stage8() returns trigger language plpgsql as $$begin raise exception 'stage8 rollback fixture'; end$$; create constraint trigger photo_failure after delete on listings deferrable initially deferred for each row execute function reject_photo_stage8()");
  try {
    const failed=await fetch(api+'/api/v1/listings/'+deleted.id,{method:'DELETE',headers});
    assert.equal(failed.status,500);
    assert.equal(key(deleted.id),deleteKey);
    assert.deepEqual(Buffer.from(await (await get(deleted.id)).arrayBuffer()),pngA);
  } finally {
    sql('drop trigger photo_failure on listings; drop function reject_photo_stage8()');
  }
  console.log('PASS failed draft deletion retains listing image');

  const race=await create();
  assert.equal((await upload(race.id,pngA)).status,200);
  const racedKey=key(race.id);
  const results=await Promise.all([
    upload(race.id,pngB),
    fetch(api+'/api/v1/listings/'+race.id,{method:'DELETE',headers}),
  ]);
  assert.ok([200,404,409].includes(results[0].status));
  assert.ok([204,200,404,409].includes(results[1].status));
  assert.equal(sql("select count(*) from listings where id='"+race.id+"'"),'0');
  assert.equal(onDisk(racedKey),false,'draft deletion cleans image after commit');
  console.log('PASS replacement versus draft deletion race leaves no orphaned row reference');

  const persisted=await create();
  assert.equal((await upload(persisted.id,pngB)).status,200);
  const persistedKey=key(persisted.id);
  await restart();
  assert.deepEqual(Buffer.from(await (await get(persisted.id)).arrayBuffer()),pngB);
  assert.ok(onDisk(persistedKey));
  console.log('PASS image survives API restart with same local storage root');
}
