// Run from the project root after packaging the API and installing frontend dependencies.
// Requires JDK 21, PostgreSQL 18 tools on PATH, Chrome and target/stage1-browser/playwright-core.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, openSync, writeFileSync, unlinkSync, readdirSync } from 'node:fs';
import { resolve, delimiter } from 'node:path';
import { realpathSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { chromium } from '../target/stage1-browser/node_modules/playwright-core/index.mjs';

import {cleanEnvironment,privateRoot,requireFree,verifyListener,verifyTarget,beginLedger} from './isolation.mjs';
const local=cleanEnvironment(process.env);
const ai6=process.argv.includes('--ai6');
const s5=ai6 && process.argv.includes('--only=s5');
const pres6=ai6 && (process.argv.includes('--only=pres6') || process.argv.includes('--only=s6'));
const productionUI=pres6 && process.argv.includes('--production-ui');
const mode5=s5 && process.env.S5_CASES;
const allOff=ai6 && process.argv.includes('--upgrade');
const ai5=ai6 || process.argv.includes('--ai5');
const ai4=ai5 || process.argv.includes('--ai4');
const ai3=process.argv.includes('--ai3');
const ai2=process.argv.includes('--ai2');
const ai1=ai4 || ai3 || ai2 || process.argv.includes('--ai1');
const aiFixture=ai6 ? await import('./ai6.mjs') : ai5 ? await import('./ai5.mjs') : ai4 ? await import('./ai4.mjs') : ai3 ? await import('./ai3.mjs') : ai2 ? await import('./ai2.mjs') : ai1 ? await import('./ai1.mjs') : null;
const e1=process.argv.includes('--e1');
const e7=process.argv.includes('--e7');
const integrated=e7 && !process.argv.some(x=>x.startsWith('--load=') || ['--upgrade','--stage8'].includes(x));
const e6=process.argv.includes('--e6');
const e5=process.argv.includes('--e5');
const views=process.argv.includes('--e4-views');
const e4=views || process.argv.includes('--e4');
const boundary=ai4 || ai2 || integrated || e6 || process.argv.includes('--e3-clock');
const e3=boundary || process.argv.includes('--e3');
const e2=process.argv.includes('--e2');
const upgrade=(e2||e7) && process.argv.includes('--upgrade');
const loadMode=process.argv.find(x=>x.startsWith('--load='))?.slice(7);
const dir = mkdtempSync(resolve('target/stage1-'));
const offset = ai6 ? (allOff?117:process.argv.some(x=>['--only=failure','--only=recovery'].includes(x))?118:116) : ai5 ? (process.argv.includes('--only=browser') || process.argv.includes('--only=deadlines')?115:114) : ai4 ? (process.argv.includes('--only=browser')?113:112) : ai3 ? (process.argv.includes('--only=workflow') ? 111 : 110) : ai2 ? (process.argv.includes('--only=off') ? 109 : 108) : ai1 ? (process.argv.includes('--only=trade') ? 106 : process.argv.includes('--only=off') ? 107 : 105) : e7 && upgrade ? 101 : integrated ? (process.argv.includes('--races') ? 102 : process.argv.includes('--recovery') ? 103 : 100) : e6 ? 99 : e5 ? 98 : e4 ? 97 : e3 ? 96 : e2 ? (upgrade ? 95 : 94) : e1 ? 93 : loadMode ? (e7 && loadMode==='push' ? 104 : 1) : process.argv.includes('--stage8') ? Number(process.env.WT_STAGE8_PORT_OFFSET || 11) : process.argv.includes('--stage7') ? Number(process.env.WT_STAGE7_PORT_OFFSET || 2) : 0;
const host = '127.0.0.1', port = String(55487+offset), api = 'http://' + host + ':'+(18087+offset), ui = 'http://' + host + ':'+(5173+offset);
const db = 'wt_' + randomUUID().replaceAll('-', '');
const root=privateRoot(dir);
const run={db,dir,port};
const jdbc='jdbc:postgresql://'+host+':'+port+'/'+db+'?ApplicationName='+db;
let exportLedger;
const env = { ...local, PGHOST: host, PGPORT: port, PGUSER: 'wt_test',
  PGPASSWORD: randomUUID(), PGCONNECT_TIMEOUT: '4', PGDATABASE: db };
const pg = (cmd, ...args) => execFileSync(cmd, args, { env, encoding:'utf8', timeout:45000, windowsHide:true }).trim();
const sql = s => pg('psql','-XAtq','-v','ON_ERROR_STOP=1','-c',s);
const cluster = dir + '/data';
const processes = [];
function start(cmd, args, vars, cwd, name) {
  const log = openSync(dir + '/' + name + '.log','w');
  const child = spawn(cmd, args, { cwd, env:vars, windowsHide:true, stdio:['ignore',log,log] });
  processes.push(child);
  return child;
}
async function ready(child,url) {
  const attempts=boundary || e4 || e5?240:120;
  for(let n=0;n<attempts;n++){
    assert.equal(child.exitCode,null,'Server exited. Inspect logs in '+dir);
    try { if((await fetch(url,{redirect:'error',signal:AbortSignal.timeout(1500)})).status < 500) break; } catch {}
    if(n===attempts-1) throw Error('Startup timeout '+url);
    await wait(500);
  }
  verifyListener(url,child);
}
function verifyApi(){
  const actual=JSON.parse(sql(`select json_build_object('db',current_database(),'user',current_user,
    'host',host(inet_server_addr()),'port',inet_server_port(),'cluster',current_setting('data_directory'),
    'connected',exists(select from pg_stat_activity where datname=current_database() and application_name='${db}'))`));
  verifyTarget(run,{...actual,root});
}
const setTime=instant=>writeFileSync(dir+'/instant',instant);
let running=false, browser, provider, restart;
if(ai1 || e3 || process.argv.includes('--stage3')){
  const {createServer}=await import('node:http');
  provider=createServer((req,res)=>{
    if(ai1) return aiFixture.provider(req,res);
    req.resume();
    provider.calls++;
    if(provider.hold){provider.hold(res);return;}
    res.writeHead(provider.fail?503:200,{'content-type':'application/json'});
    res.end(JSON.stringify({choices:[{message:{content:'Fixture explanation'}}]}));
  });
  if(ai5)aiFixture.attach(provider);
  provider.calls=0;
  await new Promise(resolve=>provider.listen(0,host,resolve));
}
console.log('Isolated run',dir);
try {
  assert.ok(Number.isSafeInteger(offset)&&offset>=0);
  await Promise.all([Number(port),18087+offset,5173+offset].map(requireFree));
  writeFileSync(dir+'/pw',env.PGPASSWORD+'\n');
  try { pg('initdb','-D',cluster,'-U',env.PGUSER,'-A','scram-sha-256','--pwfile='+dir+'/pw','--locale=C','-E','UTF8'); }
  finally { unlinkSync(dir+'/pw'); }
  execFileSync('pg_ctl',['-D',cluster,'-l',dir+'/pg.log','-o','-h '+host+' -p '+port+' -c shared_preload_libraries=pg_stat_statements -c track_commit_timestamp=on -c shared_buffers=32MB -c max_connections=40','-w','start'],{env,stdio:'ignore',windowsHide:true});
  running=true;
  assert.equal(resolve(pg('psql','-XAtq','-d','postgres','-c','show data_directory')),resolve(cluster));
  pg('createdb',db);
  assert.equal(resolve(sql('show data_directory')),resolve(cluster));
  sql('create extension pg_stat_statements');
  const jar=readdirSync('target').find(x=>/^SARVAM_AI_HACK-.*\.jar$/.test(x));
  assert.ok(jar || process.env.WT_TEST_JAR);
  const live=allOff ? false : ai1 || e7 || e5 || e4 || e3 || e2 || process.argv.includes('--stage5') || process.argv.includes('--stage6') || process.argv.includes('--stage7') || process.argv.includes('--stage8') || Boolean(loadMode && loadMode!=='baseline');
  const secret=randomUUID();
  const override=process.env.WT_TEST_JAR || (process.argv.includes('--stage7') && process.env.WT_STAGE7_JAR);
  const artifact=override || (loadMode==='baseline'?'target/d8-baseline/target/'+jar:'target/'+jar);
  assert.ok(realpathSync.native(artifact).startsWith(resolve('target')+'\\') && artifact.endsWith('.jar'),
    'Use a packaged test artifact under target');
  console.log('API artifact',artifact);
  const commonServerArgs=['--calendar.evaluation='+(ai1||e3||e4||e5||e7),'--live.evaluation='+live,'--server.address='+host,'--server.port='+(18087+offset),
    '--spring.config.location=classpath:/application.properties','--spring.datasource.url='+jdbc,
    '--spring.datasource.username='+env.PGUSER,'--security.cors.allowed-origins='+ui,
    '--file.storage.local-root='+root,'--sarvam.api.base-url=http://127.0.0.1:'+(provider?.address().port??1)];
  if(ai1)commonServerArgs.push('--ai.speech.enabled=true','--ai.descriptions.enabled=true','--sarvam.api.read-timeout-ms='+(ai6?12000:2500));
  if(ai2)commonServerArgs.push('--ai.search.enabled=true','--ai.insights.enabled=true','--ai.discovery.calls-per-minute=100');
  if(ai5 && !process.argv.includes('--text-only'))commonServerArgs.push('--ai.voice.enabled=true','--sarvam.voice.org=org','--sarvam.voice.workspace=workspace',
    '--sarvam.voice.agent=agent','--sarvam.voice.key=fixture-voice-only','--sarvam.voice.runtime=http://127.0.0.1:'+provider.address().port+'/api/app-runtime');
  if(ai4)commonServerArgs.push('--ai.negotiation.enabled=true');
  if(ai3 || ai4)commonServerArgs.push('--ai.check.enabled=true','--ai.documents.enabled=true','--ai.search.enabled=true','--ai.insights.enabled=true');
  if(allOff)commonServerArgs.splice(0,commonServerArgs.length,...commonServerArgs.filter(a=>!a.startsWith('--ai.')));
  if(productionUI)commonServerArgs.splice(0,commonServerArgs.length,...commonServerArgs.filter(a=>!/^--(live|calendar)\.evaluation=/.test(a)));
  else if(pres6)commonServerArgs.splice(0,commonServerArgs.length,...commonServerArgs.filter(a=>!/^--(live\.evaluation|calendar\.evaluation|ai\.\w+\.enabled)=/.test(a)),'--spring.profiles.active=local');
  if (mode5==='off' || mode5==='mixed') {
    commonServerArgs[0]='--calendar.evaluation=false';
    if(mode5==='off'){
      commonServerArgs[1]='--live.evaluation=false';
      commonServerArgs.splice(0,commonServerArgs.length,...commonServerArgs.filter(a=>!a.startsWith('--ai.')));
    }
  }
  if(boundary)setTime('2028-02-28T18:29:59.999999999Z');
  const launchApi=(expiry=900000)=>{
    const serverArgs=[...commonServerArgs,'--security.jwt.access-token-expiration='+(loadMode?3600000:expiry)];
    const stageClasspath=process.argv.includes('--stage8')?process.env.WT_STAGE8_CLASSPATH:process.argv.includes('--stage7')?process.env.WT_STAGE7_CLASSPATH:null;
    if(stageClasspath) for(const entry of stageClasspath.split(delimiter)){
      assert.ok(/^[a-z]:[\\/].+\.jar$/i.test(entry),'Expected local dependency JAR');
    }
    return start('java',stageClasspath
      ? ['-cp','target/classes;'+stageClasspath,'com.example.SARVAM_AI_HACK.SarvamAiHackApplication',...serverArgs]
      : boundary ? ['-Xmx384m','-XX:TieredStopAtLevel=1','-Dloader.path='+resolve(ai4 || ai2 || e7 || process.env.WT_TEST_JAR?.includes('e7-build')?resolve(artifact,'../test-classes'):e6?'target/e6-build/target/test-classes':'target/e3-build/target/test-classes'),'-Dfixture.clock='+dir+'/instant',
          '-cp',artifact,'org.springframework.boot.loader.launch.PropertiesLauncher','--spring.profiles.active=e3-clock',...serverArgs]
      : [...(ai1?['-Xmx384m','-XX:TieredStopAtLevel=1']:[]),'-jar',artifact,...serverArgs],
    {...local,...(productionUI?{LIVE_EVALUATION:'true',CALENDAR_EVALUATION:'true'}:{}),DB_URL:jdbc,DB_USER:env.PGUSER,
      DB_PASSWORD:env.PGPASSWORD,SPRING_DATASOURCE_PASSWORD:env.PGPASSWORD,JWT_SECRET:secret,SARVAM_API_KEY:'test-only'},'.','api');
  };
  if((ai3 || ai6) && process.argv.includes('--upgrade'))commonServerArgs.push('--spring.flyway.target=3','--spring.jpa.hibernate.ddl-auto=none');
  if(upgrade) commonServerArgs.push('--spring.flyway.target=2','--spring.jpa.hibernate.ddl-auto=none');
  let backend=launchApi(mode5==='mixed'?18000:undefined);
  restart=async(expiry)=>{
    const stopped=new Promise(resolve=>backend.once('exit',resolve));
    backend.kill();
    await stopped;
    backend=launchApi(expiry);
    await ready(backend,api);
    verifyApi();
  };
  // Load trials need a stable development bundle without Vite's independent reload socket.
  // Keep evaluation local to the run directory. Never modify frontend/dist or release flags.
  const stableUI=productionUI || allOff || e7 && loadMode && process.argv.includes('--stable-ui');
  const frontend=start(process.execPath,stableUI?['--input-type=module','-e',
    `import {build,preview} from 'vite';
     const buildOptions={outDir:process.env.WT_UI_ROOT,minify:${productionUI}};
     await build({mode:process.env.NODE_ENV,build:buildOptions});
     await preview({build:buildOptions,preview:{host:'127.0.0.1',port:${5173+offset},strictPort:true}});`]:loadMode?['--input-type=module','-e',
    `import {createServer} from 'vite'; const s=await createServer({server:{host:'127.0.0.1',port:${5173+offset},strictPort:true,hmr:false,watch:null}}); await s.listen()`]:['node_modules/vite/bin/vite.js','--host',host,'--port',String(5173+offset),'--strictPort'],
    {...local,...(stableUI?{NODE_ENV:allOff||productionUI?'production':'development',WT_UI_ROOT:resolve(dir,'ui')}:{}),VITE_API_BASE_URL:api,...(pres6?{}:{VITE_CALENDAR_EVALUATION:String(ai1||e3||e4||e5||e7),VITE_LIVE_EVALUATION:String(live && mode5!=='client')})},'frontend','vite');
  await Promise.all([ready(backend,api),ready(frontend,ui)]);
  if(process.argv.includes('--stage7')){
    for(let i=0;i<60&&sql("select to_regclass('public.flyway_schema_history') is not null")!=='t';i++) await wait(250);
    assert.equal(sql("select to_regclass('public.flyway_schema_history') is not null"),'t','API migrations must finish before Stage 7 fixtures start');
  }
  assert.equal(sql("select count(*) from flyway_schema_history where version='1' and success"),'1');
  console.log('PASS Flyway V1 and application startup');
  verifyApi();
  exportLedger=beginLedger(sql,run);
  if(upgrade){
    const {seedV2}=await import('./e2.mjs');
    const check=seedV2(sql);
    if(e7) sql(`
      insert into businesses(id,name,address,city,state,postal_code) values(gen_random_uuid(),'Legacy buyer','Road','Pune','MH','411001');
      insert into users(id,business_id,name,email,credential_hash) select gen_random_uuid(),id,'legacy buyer','buyer@legacy.test','unused' from businesses where name='Legacy buyer';
      update requirements set created_by=u.id,business_id=u.business_id from users u where u.name='legacy buyer';
      insert into offers(id,listing_id,requirement_id,buyer_business_id,created_by,quantity,price_per_unit,status)
        select gen_random_uuid(),l.id,r.id,r.business_id,r.created_by,2,12,'ACCEPTED' from listings l cross join requirements r;
      insert into deals(id,offer_id,status) select gen_random_uuid(),id,'COMPLETED' from offers`);
    const history=()=>sql('select d.id,d.status,o.id,l.id,r.id,o.quantity,o.price_per_unit from deals d join offers o on d.offer_id=o.id join listings l on l.id=o.listing_id join requirements r on r.id=o.requirement_id');
    const prior=e7 && history();
    commonServerArgs.splice(-2);
    await restart();
    check();
    if(e7) {assert.ok(prior); assert.equal(history(),prior); console.log('PASS migrated historical deal and all trade references');}
  }
  if(e2) assert.equal(sql("select count(*) from flyway_schema_history where version='3' and success"),'1');
  if((ai3 || ai6) && process.argv.includes('--upgrade')){
    assert.equal(sql("select max(version) from flyway_schema_history"),'3');
    sql("insert into businesses(id,name,address,city,state,postal_code) values(gen_random_uuid(),'Previous','Road','Pune','MH','411001');"+
        "insert into users(id,business_id,name,email,credential_hash) select gen_random_uuid(),id,'previous','old@example.org','unused' from businesses;"+
        "insert into listings(id,business_id,created_by,category,material,unit,remaining_quantity,price_per_unit,quality,description,location) "+
        "select gen_random_uuid(),business_id,id,'METAL','Zinc','KG',10.125,12.34,'A','old','Pune' from users");
    const history=()=>sql("select row_to_json(l) from listings l");
    const before=history();
    commonServerArgs.splice(-2);
    await restart();
    assert.equal(history(),before);
    console.log('PASS populated V3 upgrade');
  }
  await baseline(commonServerArgs);
} finally {
  provider?.close();
  await browser?.close();
  for(const child of processes) if(child.exitCode===null) child.kill();
  if(running) {
    try { exportLedger?.(); }
    finally { pg('pg_ctl','-D',cluster,'-m','fast','-w','stop'); }
  }
}

async function baseline(commonServerArgs){
  const tokens={}, password=randomUUID();
  async function call(actor,path,body,status=200,method=body===undefined?'GET':'POST'){
    const res=await fetch(api+'/api/v1/'+path,{method,signal:AbortSignal.timeout(20000),
      headers:{'Content-Type':'application/json',...(tokens[actor]?{Authorization:'Bearer '+tokens[actor]}:{})},
      body:JSON.stringify(body)});
    const data=await res.json();
    assert.equal(res.status,status,method+' '+path+' '+res.status+' '+data.message);
    if(status>=400) console.log('Envelope',status,data.code,data.message,Object.keys(data));
    return data;
  }
  const actors=['supplier','member','buyer','other','admin'];
  for(const name of actors) await call(name,'auth/register',{name,email:name+'@example.org',password,
    businessName:'Fixture '+name,address:'1 Test Road',city:'Pune',state:'MH',postalCode:'411001'},201);
  sql("update users set role='ADMIN' where name='admin'; update users set business_id=(select business_id from users where name='supplier') where name='member'");
  for(const name of actors) tokens[name]=(await call(name,'auth/login',{email:name+'@example.org',password})).accessToken;
  console.log('PASS five actors');
  const listing=(material,quantity='100')=>({material,quantity,unit:'KG',category:'METAL',quality:'A',pricePerUnit:'12',description:'Stage one fixture',location:'Pune'});
  async function publish(actor,kind,input){
    const {id}=await call(actor,kind,input,201);
    return call(actor,kind+'/'+id+'/publish',{confirmed:true});
  }
  const supply=name=>publish('supplier','listings',listing(name));
  const offer=(actor,id,q)=>call(actor,'offers',{listingId:id,quantity:String(q),pricePerUnit:'12'},201);
  const accept=(id,code=201)=>call('supplier','offers/'+id+'/accept',{},code);
  async function inventory(id,remaining,reserved,owner='supplier'){
    const row=await call(owner,'listings/'+id);
    assert.deepEqual([+row.remainingQuantity,+row.reservedQuantity,+row.availableQuantity],[remaining,reserved,remaining-reserved]);
    assert.equal(sql("select remaining_quantity::int from listings where id='"+id+"'"),String(remaining));
    assert.equal(sql("select coalesce(sum(o.quantity),0)::int from offers o join deals d on d.offer_id=o.id where d.status='CONFIRMED' and o.listing_id='"+id+"'"),String(reserved));
  }
  if(ai1){
    browser=await chromium.launch({channel:'chrome',headless:true,...(ai5?{args:['--use-fake-device-for-media-stream','--autoplay-policy=no-user-gesture-required']}: {})});
    if (pres6) {
      const {verify}=await import(process.argv.includes('--only=s6')?'./s6.mjs':'./pres6.mjs');
      return verify({browser,ui,api,call,listing,tokens,publish,sql,password,inventory,offer,setTime});
    }
    if (s5) {
      const {verify}=await import('./s5.mjs');
      return verify({browser,ui,api,call,listing,tokens,publish,sql,password,inventory,offer,setTime,mode:mode5});
    }
    if (ai6 && process.argv.includes('--only=s4')) {
      const {verify} = await import('./s4.mjs');
      return verify({browser,ui,api,call,listing,tokens,publish,sql,password,inventory});
    }
    if (ai6 && process.argv.includes('--only=s3')) {
      const {verify} = await import('./s3.mjs');
      return verify({browser,ui,call,listing,tokens,publish});
    }
    if (ai6 && process.argv.includes('--only=s2')) {
      const {verify} = await import('./s2.mjs');
      return verify({browser,ui,call,listing,tokens,publish,sql});
    }
    if (ai6 && process.argv.includes('--only=s1')) {
      const {verify} = await import('./s1.mjs');
      return verify({browser,ui,call,tokens,publish,listing,inventory});
    }
    return aiFixture.verify({setTime,browser,ui,api,call,listing,tokens,publish,offer,inventory,sql,restart,password,commonServerArgs});
  }
  if(e7 && upgrade) {
    assert.equal(sql("select count(*) from flyway_schema_history where version='3' and success"),'1');
    console.log('PASS upgraded candidate startup and API registration');
    return;
  }
  if(integrated){
    browser=await chromium.launch({channel:'chrome',headless:true});
    const {verify}=await import('./e7.mjs');
    return verify({browser,ui,api,call,listing,tokens,password,sql,publish,inventory,offer,supply,setTime,compete,provider,restart});
  }
  if(e6){
    browser=await chromium.launch({channel:'chrome',headless:true});
    const {verify}=await import('./e6.mjs');
    return verify({browser,ui,api,call,listing,tokens,sql,publish,inventory,offer,supply,setTime});
  }
  if(e5){
    browser=await chromium.launch({channel:'chrome',headless:true});
    const {verify}=await import('./e5.mjs');
    return verify({browser,ui,call,listing,tokens,sql,publish,inventory,offer,supply});
  }
  if(e4){
    browser=await chromium.launch({channel:'chrome',headless:true});
    const {verify,verifyViews}=await import('./e4.mjs');
    if(views)return verifyViews({browser,ui,call,tokens,sql,publish,listing});
    return verify({browser,ui,call,listing,tokens,sql,publish,inventory});
  }
  if(e3){
    browser=await chromium.launch({channel:'chrome',headless:true});
    const {verify,boundaries}=await import('./e3.mjs');
    if(boundary)return boundaries({browser,ui,call,listing,tokens,sql,publish,compete,inventory,setTime});
    return verify({browser,ui,call,listing,tokens,sql,publish,compete,inventory,provider});
  }
  if(e2){
    browser=await chromium.launch({channel:'chrome',headless:true});
    const {dates}=await import('./e2.mjs');
    return dates({browser,ui,call,listing,tokens,sql,upgrade});
  }
  if(e1) {
    const {dryRun}=await import('./e1.mjs');
    return dryRun({call,listing,sql,supply,compete,accept,inventory,api,tokens,root});
  }
  if (provider) {
    browser=await chromium.launch({channel:'chrome',headless:true});
    const {verifyMatching}=await import('./stage3.mjs');
    return verifyMatching({browser,ui,password,call,listing,supply,publish,offer,accept,inventory,sql,provider,compete});
  }
  if(loadMode){
    const {measureLoad}=await import('./load5.mjs');
    if(['push','fallback'].includes(loadMode)) browser=await chromium.launch({channel:'chrome',headless:true});
    return measureLoad({browser,ui,api,tokens,call,supply,publish,sql,loadMode,dir,pid:processes[0].pid});
  }
  if (process.argv.includes('--stage6')) {
    browser=await chromium.launch({channel:'chrome',headless:true});
    const {verifyRendering}=await import('./stage6.mjs');
    return verifyRendering({browser,ui,api,tokens,call,listing,supply,publish,offer,accept,inventory});
  }
  if (process.argv.includes('--stage7')) {
    browser=await chromium.launch({channel:'chrome',headless:true});
    const {verifyDashboard}=await import('./stage7.mjs');
    return verifyDashboard({browser,ui,api,tokens,call,supply,publish,offer,accept,sql});
  }
  if (process.argv.includes('--stage8')) {
    const {verifyImages}=await import('./stage8.mjs');
    return verifyImages({api,call,listing,sql,tokens,restart,storageRoot:dir+'/images'});
  }
  if (process.argv.includes('--stage5')) {
    browser=await chromium.launch({channel:'chrome',headless:true});
    if(process.argv.includes('--matrix')){
      const {matrix}=await import('./matrix5.mjs');
      return matrix({browser,ui,api,tokens,password,call,listing,supply,publish,offer,accept,inventory,sql,restart});
    }
    const {verifyLive}=await import('./stage5.mjs');
    return verifyLive({browser,ui,api,tokens,call,listing,supply,publish,offer,accept,inventory,sql});
  }
  if (process.argv.includes('--stage4')) {
    browser=await chromium.launch({channel:'chrome',headless:true});
    const {verifyTrades}=await import('./stage4.mjs');
    return verifyTrades({browser,ui,password,call,listing,supply,publish,offer,accept,inventory,sql,compete});
  }
  if (process.argv.includes('--stage2')) {
    assert.equal(sql("select count(*) from flyway_schema_history where version='2' and success"),'1');
    browser=await chromium.launch({channel:'chrome',headless:true});
    const {verifyAvailability}=await import('./stage2.mjs');
    return verifyAvailability({browser,ui,api,password,call,listing,supply,publish,offer,accept,inventory,compete});
  }
  const {id}=await supply('Aluminium');
  const first=await offer('buyer',id,40);
  const d=await accept(first.id);
  console.log('POST accept 201',d.status,d.remainingQuantity,d.reservedQuantity,d.availableQuantity);
  await inventory(id,100,40);
  await accept(first.id,409);
  await call('buyer','deals/'+d.id+'/complete',{});
  await inventory(id,60,0);
  await call('supplier','deals/'+d.id+'/complete',{},409);
  const next=await accept((await offer('other',id,60)).id);
  await inventory(id,60,60);
  const market=await call('buyer','marketplace');
  console.log('GET marketplace',Object.keys(market),'WT-01 zero stock visible',market.items.some(x=>x.id===id && +x.availableQuantity===0));
  await call('supplier','deals/'+next.id+'/cancel',{});
  await inventory(id,60,0);
  console.log('PASS reservation, completion, cancellation and repeat conflicts');
  const stale=await call('member','listings/'+id,{...listing('Aluminium'),status:'PAUSED'},200,'PUT');
  console.log('WT-11/12 pause after sale, expected 60, observed',stale.remainingQuantity);
  await call('supplier','listings/'+id+'/close',{});
  await call('buyer','listings/'+id,undefined,403);
  const race=(await supply('Copper')).id;
  const proposals=await Promise.all(['buyer','other'].map(a=>offer(a,race,80)));
  // Hold the listing row until both API transactions are demonstrably waiting on locks.
  async function compete(listingId,paths,table='listings',whileBlocked){
    assert.ok(['listings','requirements'].includes(table));
    const holder=spawn('psql',['-XAtq','-v','ON_ERROR_STOP=1'],{env,windowsHide:true});
    holder.stdin.write("begin; select id from "+table+" where id='"+listingId+"' for update;\n");
    const waiting=async condition=>{
      for(let i=0;i<30;i++){
        if(+sql("select count(*) from pg_stat_activity where datname=current_database() and "+condition)>=1) return;
        await wait(50);
      }
      throw Error('Database barrier timed out');
    };
    try {
      await waiting("state='idle in transaction' and application_name='psql'");
      const calls=Promise.all(paths.map(input=>{
        const {path,actor='supplier',method='POST',body}=typeof input==='string'?{path:input}:input;
        return fetch(api+'/api/v1/'+path,{signal:AbortSignal.timeout(25000),method,
          headers:{Authorization:'Bearer '+tokens[actor],'Content-Type':'application/json'},
          body:JSON.stringify(body)}).then(r=>r.status);
      }));
      await waiting("wait_event_type='Lock' group by datname having count(distinct pid)>=2");
      whileBlocked?.(holder.stdin);
      holder.stdin.end('commit;\n');
      return await calls;
    } finally { if(!holder.stdin.writableEnded) holder.stdin.end('rollback;\n'); }
  }
  const statuses=await compete(race,proposals.map(o=>'offers/'+o.id+'/accept'));
  console.log('Competing acceptances',statuses);
  assert.deepEqual(statuses.sort(),[201,409]);
  await inventory(race,100,80);
  const parallel=(await supply('Iron')).id;
  const once=await offer('buyer',parallel,30);
  const duplicate='offers/'+once.id+'/accept';
  const duplicateCodes=await compete(parallel,[duplicate,duplicate]);
  await inventory(parallel,100,30);
  const dealId=sql("select id from deals where offer_id='"+once.id+"'");
  const terminal=await compete(parallel,['complete','cancel'].map(action=>'deals/'+dealId+'/'+action));
  const finalState=sql("select status from deals where id='"+dealId+"'");
  const actual=sql("select remaining_quantity from listings where id='"+parallel+"'");
  console.log('WT-13 duplicate accept codes, completion vs cancellation codes, final status, stock',duplicateCodes,terminal,finalState,actual);
  assert.equal(duplicateCodes.filter(code=>code===201).length,1);
  assert.ok(['COMPLETED','CANCELLED'].includes(finalState));
  // Keep any registered race visible without losing later evidence.
  if(+actual!==(finalState==='COMPLETED'?70:100)||terminal.slice().sort().join()!=='200,409'
      ||duplicateCodes.slice().sort().join()!=='201,409'){
    console.log('BLOCKED WT-13 conflicting transitions require review');
    // Preserve remaining observations. Exit 2 distinguishes this gate failure from runner errors.
    process.exitCode=2;
  }
  const pending=await offer('buyer',race,10);
  // Force a failed commit after the deal and accepted status are written, only in this disposable DB.
  sql("create function reject_fixture() returns trigger language plpgsql as $$begin raise exception 'stage1 rollback'; end$$; create constraint trigger fail_commit after insert on deals deferrable initially deferred for each row execute function reject_fixture()");
  try {
    const failed=await fetch(api+'/api/v1/offers/'+pending.id+'/accept',{method:'POST',headers:{Authorization:'Bearer '+tokens.supplier}});
    assert.ok(failed.status>=400);
    assert.equal(sql("select status from offers where id='"+pending.id+"'"),'PENDING');
    await inventory(race,100,80);
    console.log('PASS failed commit rollback',failed.status);
  } finally { sql('drop trigger fail_commit on deals'); }
  assert.throws(()=>sql("update listings set remaining_quantity=-1 where id='"+race+"'"),/check constraint/);
  await inventory(race,100,80);
  console.log('PASS negative stock constraint');
  for(const op of ['update','delete']){
    const draft=await call('supplier','listings',listing('Photo'),201);
    const url=api+'/api/v1/listings/'+draft.id;
    const headers={Authorization:'Bearer '+tokens.supplier};
    const image=async()=>{
      const form=new FormData();
      const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
      form.append('file',new Blob([bytes],{type:'image/png'}),'fixture.png');
      return fetch(url+'/image',{method:'POST',headers,body:form});
    };
    assert.equal((await image()).status,200);
    assert.equal((await fetch(url+'/image',{headers})).status,200);
    const key=()=>sql("select image_key from listings where id='"+draft.id+"'");
    const before=key();
    sql('create constraint trigger photo_failure after '+op+' on listings deferrable initially deferred for each row execute function reject_fixture()');
    try {
      const failed=op==='update'?await image():await fetch(url,{method:'DELETE',headers});
      assert.equal(failed.status,500);
      assert.equal(key(),before);
      console.log('WT-10/22',op,'image GET after rollback, expected 200, observed',(await fetch(url+'/image',{headers})).status);
    } finally { sql('drop trigger photo_failure on listings'); }
  }
  const requirement={material:'Brass',unit:'KG',quantity:'10',category:'METAL',minimumQuality:'B',
    minPrice:'1',maxPrice:'20',location:'Pune'};
  const req=await publish('buyer','requirements',requirement);
  async function measure(n){
    const matches=await call('buyer','matches?requirementId='+req.id+'&size=50');
    assert.equal(matches.totalElements,n);
    sql('select pg_stat_statements_reset()');
    const start=performance.now();
    const dash=await call('buyer','dashboard');
    const ms=Math.round(performance.now()-start);
    const queries=sql("select sum(calls) from pg_stat_statements where dbid=(select oid from pg_database where datname=current_database()) and query ilike 'select%' and query not ilike '%pg_stat_statements%'");
    console.log('WT-06/26 eligible, requirements, reported, ms, SELECTs',n,dash.buyer.activeRequirements,dash.buyer.distinctEligibleMatches,ms,queries);
  }
  sql('drop function reject_fixture()');
  await measure(0);
  function seed(count){
    sql("insert into listings(id,business_id,created_by,category,material,unit,remaining_quantity,price_per_unit,quality,description,location,status) select gen_random_uuid(),business_id,id,'METAL','Brass','KG',100,12,'A','Baseline','Pune','ACTIVE' from users cross join generate_series(1,"+count+") where name='supplier'");
  }
  seed(51);
  await measure(51);
  const rank51=(await call('buyer','matches?requirementId='+req.id+'&page=1&size=50')).items[0].listing.id;
  await call('buyer','ai/explain',{requirementId:req.id,listingId:rank51},404);
  seed(50);
  await publish('buyer','requirements',requirement);
  await measure(101);
  sql("insert into requirements(id,business_id,created_by,category,material,unit,quantity,minimum_quality,min_price,max_price,location,status) select gen_random_uuid(),business_id,id,'METAL','Brass','KG',10,'B',1,20,'Pune','DRAFT' from users cross join generate_series(1,51) where name='buyer'");
  await call('buyer','requirements/'+req.id+'/close',{});
  console.log('WT-07 closed requirement matches',(await call('buyer','matches?requirementId='+req.id)).totalElements);
  browser=await chromium.launch({channel:'chrome',headless:true});
  const pages={}, requests={}, documents={};
  for(const name of actors){
    const page=await browser.newPage();
    page.setDefaultTimeout(10000);
    pages[name]=page;
    requests[name]=[];
    documents[name]=0;
    page.on('request',r=>{
      if(r.isNavigationRequest()) documents[name]++;
      if(r.url().startsWith(api+'/api/')) requests[name].push(r.method()+' '+new URL(r.url()).pathname);
    });
    await page.goto(ui+'/login');
    await page.fill('#login-email',name+'@example.org');
    await page.fill('#login-password',password);
    await page.click('button[type=submit]');
    await page.waitForURL(ui+'/');
  }
  console.log('PASS five browser profiles');
  const {buyer,supplier,other,admin,member}=pages;
  const open=async(page,path)=>page.goto(ui+'/'+path,{waitUntil:'networkidle'});
  const click=(page,name)=>page.getByRole('button',{name,exact:true}).click();
  const demand=await publish('other','requirements',{...requirement,material:'Lead'});
  const lead=await supply('Lead');
  const linked=await call('other','offers',{listingId:lead.id,requirementId:demand.id,quantity:'10',pricePerUnit:'12'},201);
  const paired=async()=> (await call('other','matches?requirementId='+demand.id)).totalElements;
  const negotiating=await paired();
  const covered=await accept(linked.id);
  const confirmed=await paired();
  await call('other','deals/'+covered.id+'/cancel',{});
  await inventory(lead.id,100,0);
  console.log('WT-14/15/16 matches pending, confirmed, cancelled',negotiating,confirmed,await paired());
  const sheet=await supply('Nickel');
  await open(buyer,'listings/'+sheet.id);
  const docs=documents.buyer;
  await click(buyer,'Express interest');
  await buyer.fill('#offer-quantity','25');
  await buyer.fill('#offer-price','12');
  await click(buyer,'Send offer');
  await buyer.waitForURL('**/offers/*');
  assert.equal(documents.buyer,docs);
  await open(supplier,'offers');
  await open(supplier,new URL(buyer.url()).pathname.slice(1));
  await click(supplier,'Accept offer');
  await click(supplier,'Accept & reserve');
  await supplier.waitForURL('**/deals/*');
  await inventory(sheet.id,100,25);
  console.log('WT-02 open buyer offer still pending',await buyer.getByText('PENDING',{exact:true}).count());
  await open(buyer,new URL(supplier.url()).pathname.slice(1));
  await buyer.getByText('Cancel deal',{exact:true}).first().waitFor();
  console.log('PASS UI detail -> offer -> accept -> deal, no document navigation on offer submission');
  const closed=await supply('Zinc');
  const removed=await supply('Tin');
  await open(admin,'admin');
  // Delay only the first page-zero response. The development StrictMode remount may issue a second.
  await member.route('**/api/v1/listings/mine*',async route=>{
    const response=await route.fetch();
    await wait(2500);
    await route.fulfill({response});
  },{times:1});
  await member.goto(ui+'/listings');
  await click(member,'Next');
  await member.locator('nav[aria-label="Pagination"]').getByText('2',{exact:true}).waitFor();
  await wait(2800);
  console.log('WT-05 after Next and delayed first response',await member.locator('nav[aria-label="Pagination"]').innerText());
  await open(other,'listings/'+closed.id);
  await open(buyer,'marketplace');
  await buyer.getByText('Zinc',{exact:true}).first().waitFor();
  await buyer.getByText('Tin',{exact:true}).first().waitFor();
  const before=requests.buyer.length, nav=documents.buyer;
  await call('supplier','listings/'+closed.id+'/close',{});
  await call('admin','admin/listings/'+removed.id+'/remove',{reason:'Baseline'});
  await wait(5000);
  const fresh=await call('buyer','marketplace');
  assert.ok(!fresh.items.some(x=>[closed.id,removed.id].includes(x.id)));
  console.log('WT-02/23 after 5s, marketplace rows, stale detail action, new requests, document navigations',
    await buyer.getByText(/^(Zinc|Tin)$/).count(),await other.getByText('Express interest',{exact:true}).count(),
    requests.buyer.length-before,documents.buyer-nav);
  await open(buyer,'marketplace');
  assert.equal(await buyer.getByText(/^(Zinc|Tin)$/).count(),0);
  await buyer.route('**/api/v1/marketplace*',route=>route.abort('connectionreset'),{times:1});
  await open(buyer,'marketplace');
  await buyer.getByText('Unable to load listings',{exact:true}).waitFor();
  console.log('PASS interrupted marketplace error feedback');
  await buyer.unroute('**/api/v1/marketplace*');
  await click(buyer,'Retry');
  await buyer.getByText('Nickel',{exact:true}).first().waitFor();
  console.log('PASS retry after network interruption');
  const active=sql("select id from requirements where status='ACTIVE' limit 1");
  await open(buyer,'matches?requirementId='+active);
  console.log('WT-18 old active selection changed',!buyer.url().includes(active));
  console.log('API requests including development remounts',Object.fromEntries(actors.map(n=>[n,requests[n].length])));
}
