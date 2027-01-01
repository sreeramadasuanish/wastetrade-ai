import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';

const errors=[];
let mode='',checks=0;
export function consistencyMode(fault){mode=fault;}
export async function provider(req,res) {
  const respond=(v,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(v));};
  try {
    assert.equal(req.headers['api-subscription-key'],'test-only');
    assert.equal(req.headers.authorization,undefined);
    const parts=[];for await(const p of req)parts.push(p);
    const raw=Buffer.concat(parts).toString();
    const fault=mode;mode='';
    if(req.url==='/v2/systemone'){
      const {model,state,questions}=JSON.parse(raw);
      assert.equal(model,'sarvam-prism');
      assert.deepEqual(Object.keys(state).sort(),questions.description?['category','description','material']:['category','material']);
      checks++;
      if(fault==='providerOff')return respond({},403);
      if(fault==='delay')await wait(900);
      const answers={};
      for(const [k,v] of Object.entries(questions)){
        const expected={'Copper scrap':'METAL','Cotton fabric':'TEXTILE','Cardboard':'PAPER','Mixed waste':'INSUFFICIENT'};
        const choice=fault==='bad'?'UNKNOWN':fault==='unknown'?'INSUFFICIENT':k==='category'
          ?(['mismatch','delay'].includes(fault)?(state.category==='METAL'?'PLASTIC':'METAL'):expected[state.material]??state.category)
          :fault==='notes'?'INCONSISTENT':'CONSISTENT';
        const options=Object.keys(v.criteria);
        answers[k]={type:'choice',choice,confidence:0.8,probabilities:Object.fromEntries(options.map(x=>[x,x===choice?0.9:0.1/(options.length-1)]))};
      }
      return respond({model,answers});
    }
    throw Error('Unexpected provider route');
  }catch(e){errors.push(e.message);respond({},500);}
}

export async function verify({call,listing:stock,publish,sql}) {
  const check='ai/consistency';
  const caps=await call('buyer','ai/capabilities');
  for(const k of ['check','search','insights','descriptions','speech'])assert.equal(caps[k],true);
  assert.equal(sql("select count(*) from flyway_schema_history where version='4' and success"),'1');
  const draft={target:'LISTING',material:'Copper',category:'METAL',description:'Copper wire',fingerprint:randomUUID()};
  for(const [category,material,fault,code] of [['METAL','Copper','','CONSISTENT'],['PAPER','తామ్రం','mismatch','INCONSISTENT'],
    ['PLASTIC','प्लास्टिक','unknown','INSUFFICIENT'],['TEXTILE','துணி','','CONSISTENT']]){
    mode=fault;const r=await call('buyer',check,{...draft,category,material});
    assert.equal(r.fingerprint,draft.fingerprint);assert.equal(r.findings[0].code,code);
  }
  const absent=await call('buyer',check,{...draft,target:'REQUIREMENT',description:null});
  assert.equal(absent.findings[1].code,'INSUFFICIENT');
  const callsBefore=checks;
  const incomplete=await call('buyer',check,{...draft,material:'1?'});
  assert.ok(incomplete.findings.every(f=>f.code==='INSUFFICIENT'&&!f.suggestedCategory));
  assert.equal(callsBefore,checks);
  mode='providerOff';await call('buyer',check,draft,503);
  mode='bad';await call('buyer',check,draft,502);
  const foreign=await publish('supplier','listings',stock('Aluminium'));
  const prior=checks;
  await call('buyer',check,{...draft,recordId:foreign.id},403);assert.equal(checks,prior);
  assert.deepEqual(errors,[]);
}
