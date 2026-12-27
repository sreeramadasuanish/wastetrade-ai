import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:net';
import {mkdtempSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {cleanEnvironment,loopback,privateRoot,requireFree,verifyListener,verifyTarget} from './isolation.mjs';

test('ambient database, storage, API and launcher overrides are excluded',()=>{
  assert.deepEqual(cleanEnvironment({PGHOSTADDR:'shared',PGSERVICE:'shared',DB_URL:'shared',
    SPRING_APPLICATION_JSON:'override',FILE_STORAGE_LOCAL_ROOT:'shared',VITE_API_BASE_URL:'shared',
    JAVA_TOOL_OPTIONS:'override',NODE_OPTIONS:'override',PATH:'local'}),{PATH:'local'});
});
test('mismatched target is rejected before fixture writes',()=>{
  const dir=mkdtempSync(resolve('target/e1-'));
  const run={db:'wt_'+'a'.repeat(32),dir,port:'55487'};
  const cluster=resolve(dir,'data');
  mkdirSync(cluster);
  const actual={db:run.db,host:loopback,user:'wt_test',port:55487,connected:true,cluster,root:privateRoot(dir)};
  verifyTarget(run,actual);
  for(const mismatch of [{host:'localhost'},{db:'shared'},{port:5432},{user:'shared'},
    {cluster:dir},{root:dir},{connected:false}]){
    assert.throws(()=>verifyTarget(run,{...actual,...mismatch}),assert.AssertionError);
  }
});
test('stale local listener is rejected and left running',async()=>{
  const server=createServer();
  await new Promise(ok=>server.listen(0,loopback,ok));
  try{
    const port=server.address().port;
    await assert.rejects(requireFree(port),{code:'EADDRINUSE'});
    assert.throws(()=>verifyListener('http://'+loopback+':'+port,{pid:process.pid+1,exitCode:null,signalCode:null}),/not owned/);
    assert.ok(server.listening);
  }finally{server.close()}
});
