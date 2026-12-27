import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdirSync,realpathSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createServer} from 'node:net';

export const loopback='127.0.0.1';
export function cleanEnvironment(source){
  return Object.fromEntries(Object.entries(source).filter(([key])=>
    /^(path|systemroot|windir|comspec|pathext|temp|tmp|userprofile|appdata|localappdata|java_home|programfiles|programdata|systemdrive|number_of_processors)$/i.test(key)));
}

export async function requireFree(port){
  assert.ok(Number.isInteger(port)&&port>=1024&&port<=65535);
  const server=createServer();
  await new Promise((ok,fail)=>server.once('error',fail).listen(port,loopback,()=>server.close(ok)));
}

export function verifyListener(url,child){
  assert.ok(child.pid && child.exitCode===null && child.signalCode===null);
  const address=new URL(url);
  assert.equal(address.origin,url);
  assert.equal(address.hostname,loopback);
  assert.equal(address.protocol,'http:');
  const rows=execFileSync('netstat.exe',['-ano','-p','tcp'],{encoding:'utf8',windowsHide:true}).split(/\r?\n/);
  assert.ok(rows.some(row=>{
    const [protocol,local,remote,,pid]=row.trim().split(/\s+/);
    return protocol==='TCP'&&local===address.host&&remote==='0.0.0.0:0'&&Number(pid)===child.pid;
  }),'Listener is not owned by this run: '+url);
}

export function verifyTarget(run,actual){
  assert.match(run.db,/^wt_[a-f0-9]{32}$/);
  assert.equal(actual.host,loopback);
  assert.equal(actual.port,Number(run.port));
  assert.equal(actual.db,run.db);
  assert.equal(actual.user,'wt_test');
  assert.equal(realpathSync.native(actual.cluster),resolve(run.dir,'data'));
  assert.equal(realpathSync.native(actual.root),resolve(run.dir,'images'));
  assert.equal(actual.connected,true,'No run-specific JDBC connection');
}

const tables=['businesses','users','listings','requirements','offers','deals'];
export function beginLedger(sql,run){
  // Isolated cluster only. Capture committed identifiers even for subsequently deleted drafts.
  sql(`create schema fixture;
    create table fixture.ids(kind text, id uuid, image_key text, recorded timestamptz default clock_timestamp());
    create function fixture.record_id() returns trigger language plpgsql as $$
    begin
      insert into fixture.ids(kind,id,image_key) values(TG_TABLE_NAME,new.id,
        case when TG_TABLE_NAME='listings' then to_jsonb(new)->>'image_key' else null end);
      return new;
    end $$;
    ${tables.map(t=>'create trigger record_fixture after insert'+(t==='listings'?' or update of image_key':'')+
      ' on '+t+' for each row execute function fixture.record_id();').join('\n')}`);
  return ()=>{
    const records=JSON.parse(sql("select coalesce(json_agg(i),'[]') from fixture.ids i"));
    writeFileSync(resolve(run.dir,'fixtures.json'),JSON.stringify({runId:run.db,records},null,2),{flag:'wx'});
    console.log('Fixture ledger',run.db,records.length);
  };
}

export function privateRoot(dir){
  const root=resolve(dir,'images');
  mkdirSync(root,{mode:0o700});
  assert.equal(realpathSync.native(root),root);
  return root;
}
