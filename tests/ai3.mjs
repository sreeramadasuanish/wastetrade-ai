import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';

// A real static PDF with one page and a conventional cross-reference table.
export function pdf(lines=['Copper 12 KG INR 12 Pune']) {
  const content='BT /F1 12 Tf 20 700 Td '+lines.map(l=>'('+l+') Tj 0 -20 Td').join(' ')+' ET';
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    '<< /Length '+content.length+' >>\nstream\n'+content+'\nendstream','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let body='%PDF-1.4\n',table='xref\n0 6\n0000000000 65535 f \n';
  objects.forEach((v,i)=>{table+=String(body.length).padStart(10,'0')+' 00000 n \n';body+=(i+1)+' 0 obj\n'+v+'\nendobj\n';});
  return Buffer.from(body+table+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+body.length+'\n%%EOF\n');
}
const jobs=new Map(),errors=[];
let mode='',checks=0,uploads=0;
export function consistencyMode(fault){mode=fault;}
const source={material:'Copper',category:'METAL',quantity:'12',unit:'KG',description:'Sorted copper',location:'Pune'};
const listing={...source,quality:'A',pricePerUnit:'INR 12',availableFrom:'2025-01-01'};
const need={...source,minimumQuality:'B',minPrice:'INR 10',maxPrice:'INR 20',requiredFrom:'2025-01-01'};
const missing={material:'Wire',unit:'bags',pricePerUnit:'USD 12',availableFrom:'3/4/27'};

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
    if(req.url==='/doc-ai/v1/job/extract'){
      assert.ok(raw.includes('name="schema"')&&raw.includes('filename="materials.pdf"')&&raw.includes('%PDF-'));
      assert.ok(!raw.includes('private-original')&&!raw.includes('budgetSecret'));
      assert.ok(raw.includes('"rows"')&&raw.includes('sarvam-vision-v1'));
      uploads++;
      const id='fixture_'+randomUUID();
      jobs.set(id,{rows:raw.includes('minimumQuality')?(raw.includes('Second line')?[need,{material:'Wire',unit:'bags',maxPrice:'USD 12',requiredFrom:'3/4/27'}]:[need]):raw.includes('Second line')?[listing,missing]:[listing],reads:0});
      if(fault==='slowUpload')await wait(1000);
      if(fault==='timeout')await wait(3500);
      return respond({job_id:id,status:'pending'});
    }
    const [,id,op]=req.url.match(/^\/doc-ai\/v1\/job\/([\w-]+)\/(status|results)$/);
    const job=jobs.get(id);assert.ok(job);
    if(op==='status')return respond({job_id:id,status:job.reads++?'completed':'running'});
    return respond({job_id:id,type:'extract',status:'completed',
      result:{rows:fault==='malformed'?[{status:'ACTIVE'}]:job.rows},
      annotations:{rows:[{material:{confidence:0.91,sources:[{page_num:1}]}}]}});
  }catch(e){errors.push(e.message);respond({},500);}
}

export async function verify({browser,ui,api,call,listing:stock,tokens,publish,inventory,sql,restart,commonServerArgs}) {
  const phase=process.argv.find(x=>x.startsWith('--only='))?.slice(7) || (process.argv.includes('--upgrade')?'api':'workflow');
  assert.ok(['workflow','api'].includes(phase));
  const docs='ai/documents', check='ai/consistency';
  const path=id=>docs+'/'+id;
  const caps=await call('buyer','ai/capabilities');
  for(const k of ['check','documents','search','insights','descriptions','speech'])assert.equal(caps[k],true);
  assert.equal(sql("select count(*) from flyway_schema_history where version='4' and success"),'1');
  const upload=async(actor,data=pdf(),id=randomUUID(),status=202,target='LISTING')=>{
    const form=new FormData();
    form.append('file',new Blob([data],{type:'application/pdf'}),'private-original.pdf');
    form.append('target',target);form.append('requestId',id);
    const res=await fetch(api+'/api/v1/'+docs,{method:'POST',headers:{Authorization:'Bearer '+tokens[actor]},body:form});
    const value=await res.json();
    assert.equal(res.status,status,JSON.stringify(value).slice(0,200));
    assert.ok(!JSON.stringify(value).includes('fixture_'));
    return value;
  };
  const remove=async(actor,id)=>{
    const res=await fetch(api+'/api/v1/'+path(id),{method:'DELETE',headers:{Authorization:'Bearer '+tokens[actor]}});
    assert.equal(res.status,204);
  };
  const draft={target:'LISTING',material:'Copper',category:'METAL',description:'Copper wire',fingerprint:randomUUID()};
  if(phase==='api'){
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
    await upload('other',Buffer.from('%PDF-1.4 invalid file'),randomUUID(),400);
    await upload('other',Buffer.alloc(5242881),randomUUID(),400);
    await upload('member',Buffer.alloc(6291457),randomUUID(),413);
    await call('buyer',docs,undefined,400);
    assert.equal(uploads,0);
    console.log('PASS Prism decisions, missing evidence, denial, provider failures, invalid PDFs');
    const id=randomUUID(),multi=pdf(['Copper','Second line']);
    const job=await upload('supplier',multi,id);
    assert.equal(job.state,'PROCESSING');
    assert.equal((await upload('supplier',multi,id)).id,job.id);
    assert.equal(uploads,1);
    await upload('supplier',pdf(),id,409);
    await call('member',path(job.id),undefined,404);
    await call('buyer',docs+'?requestId='+id,undefined,404);
    await remove('other',job.id);
    assert.equal((await call('supplier',path(job.id))).state,'PROCESSING');
    await restart();

    const result=await call('supplier',docs+'?requestId='+id);
    assert.equal(result.rows.length,2);
    mode='malformed';await call('supplier',path(job.id),undefined,502);
    assert.equal(result.rows[0].evidence.material.page,1);
    assert.equal(result.rows[1].fields.unit,undefined);assert.equal(result.rows[1].fields.availableFrom,undefined);
    const save=path(job.id)+'/drafts';
    const body={requestId:randomUUID(),confirmed:true,rows:result.rows.map(({key,fields})=>({key,fields}))};
    await call('other',save,body,404);
    await call('supplier',save,{...body,confirmed:false},400);
    const [a,b]=await Promise.all([call('supplier',save,body),call('supplier',save,body)]);
    assert.ok(a[0].draftId && a[1].error);assert.deepEqual(a,b);
    assert.equal(sql('select count(*) from ai_document_receipts'),'1');
    body.rows[1].fields={...body.rows[0].fields,material:'Wire'};
    const retry=await call('supplier',save,{...body,requestId:randomUUID()});
    assert.equal(retry[0].draftId,a[0].draftId);assert.ok(retry[1].draftId);
    assert.equal(sql("select count(*) from listings l join ai_document_receipts r on l.id=r.draft_id where l.status='DRAFT'"),'2');
    assert.equal(sql("select count(*) from listings l join ai_document_receipts r on l.id=r.draft_id where l.status='ACTIVE'"),'0');
    await inventory(foreign.id,100,0);
    await remove('supplier',job.id);await call('supplier',path(job.id),undefined,410);
    assert.equal(sql("select count(*) from ai_document_jobs where provider_ref is not null"),'0');
    mode='timeout';const unknown=await upload('buyer');
    assert.equal(unknown.state,'REVIEW');
    sql("update ai_document_jobs set expires_at=now()-interval '1 minute'");
    await call('buyer',path(unknown.id),undefined,410);
    commonServerArgs.splice(commonServerArgs.indexOf('--ai.check.enabled=true'),2);
    await restart();
    await call('supplier',check,draft,503);
    await call('buyer',docs+'/limits',undefined,503);
    assert.equal(sql('select count(*) from ai_document_jobs'),'0');
    assert.equal(sql('select count(*) from ai_document_receipts'),'0');
    assert.equal(sql("select count(*) from listings where id in ('"+a[0].draftId+"','"+retry[1].draftId+"')"),'2');
    console.log('PASS restart, scoped recovery, malformed output, partial and simultaneous replay, cancellation, timeout, expiry, cleanup and disabled paths');
  }
  if(phase==='workflow'){
    const open=async(actor,path,width=390)=>{
      const page=await browser.newPage({viewport:{width,height:850}});
      page.setDefaultTimeout(15500);
      page.on('pageerror',e=>errors.push(e.message));
      await page.addInitScript(token=>localStorage.setItem('wastetrade_access_token',token),tokens[actor]);
      await page.goto(ui+path);
      await page.locator('main').waitFor();
      return page;
    };
    const btn=(p,name)=>p.getByRole('button',{name,exact:true}).first();
    const unrelated=await publish('supplier','listings',stock('Aluminium'));
    const market=await open('buyer','/marketplace?q=Copper',1280);
    const links=[];
    for(const supply of [true,false]){
      const actor=supply?'supplier':'buyer',kind=supply?'listings':'requirements',prefix=supply?'lst':'req';
      const page=await open(actor,'/'+kind,supply?390:1280);
      await page.getByRole('link',{name:'Import from PDF'}).click();
      const panel=page.getByRole('region',{name:'Document import'});
      const file=panel.getByLabel('Material PDF');
      await file.setInputFiles({name:'private-original.pdf',mimeType:'application/pdf',buffer:supply?pdf(['Copper','Second line']):pdf()});
      const prior=uploads;
      if(supply)mode='slowUpload';
      await btn(panel,'Extract materials').click();
      if(supply){
        for(let i=0;i<150&&uploads===prior;i++)await wait(15);
        assert.equal(uploads,prior+1);
        await btn(panel,'Cancel import').click();
        await btn(page,'Discard review').click();
        await btn(panel,'Resume review').waitFor();
        await wait(1200);
        await btn(panel,'Resume review').click();
      }
      await panel.getByLabel('Select row 1').waitFor();
      mode='mismatch';
      const rowChecks=checks;
      const checked=page.waitForResponse(r=>r.url().endsWith('/ai/consistency')&&r.request().method()==='POST');
      await panel.getByLabel('Select row 1').check();
      const result=await checked;
      assert.equal(result.status(),200);
      assert.equal((await result.json()).findings[0].suggestedCategory,'PLASTIC');
      assert.equal(uploads,prior+1);
      const first=panel.locator('fieldset').first();
      await first.getByText(/Source page 1/).waitFor();
      const material=first.locator('input[name=material]');
      await btn(first,'Change to Plastic').waitFor();
      assert.equal(checks,rowChecks+1);
      await material.fill('Copper wire');
      assert.equal(await btn(first,'Change to Plastic').count(),0);
      await material.fill('Copper');
      if(supply){
        await panel.getByLabel('Select row 2').check();
        const second=panel.locator('fieldset').nth(1);
        await second.locator('input[name=material]').fill('Corrected wire');
        await second.locator('input[name=availableFrom]').fill('2025-01-01');
        for(const [key,value] of Object.entries({material:'Manual',qty:'2',price:'12',location:'Pune',description:'Manual copper'}))
          await page.locator('#lst-'+key).fill(value);
        await btn(page,'Save draft').click();
        await page.getByRole('dialog',{name:/manual draft/}).waitFor();
        await btn(page,'Continue editing').click();
        assert.equal(await second.locator('input[name=material]').inputValue(),'Corrected wire');
        for(const k of ['material','qty','price','location','description'])await page.locator('#lst-'+k).fill('');
      }
      await btn(panel,'Review selected drafts ('+(supply?2:1)+')').click();
      assert.equal(sql('select count(*) from '+kind+' x join ai_document_receipts r on r.draft_id=x.id'),'0');
      await btn(page,'Confirm and save drafts').click();
      const link=panel.getByRole('link',{name:'Open saved draft 1'});
      await link.waitFor();
      await page.getByRole('region',{name:'Notifications'}).getByText(supply?'Some PDF drafts saved. Review the remaining rows.':'Selected PDF drafts saved.',{exact:true}).waitFor();
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      const id=(await link.getAttribute('href')).split('/')[2];
      links.push(id);
      assert.equal(sql("select status from "+kind+" where id='"+id+"'"),'DRAFT');
      assert.equal(sql("select count(*) from "+kind+" x join ai_document_receipts r on r.draft_id=x.id where x.status='ACTIVE'"),'0');
      if(supply){
        assert.equal(await panel.locator('fieldset').nth(1).locator('input[name=material]').inputValue(),'Corrected wire');
      }
      await link.click();
      if(supply)await btn(page,'Discard & leave').click();
      await page.waitForURL('**/'+id+'/edit');
      const field=page.locator('#'+prefix+'-material');
      await btn(page,supply?'Publish listing':'Publish requirement').waitFor();
      await field.waitFor();
      assert.equal(await field.inputValue(),'Copper');
      const before=checks;
      assert.equal(await btn(page,'Check consistency').count(),0);
      await field.fill('Temporary');
      await field.fill('Copper');
      assert.equal(checks,before);
      const publishButton=btn(page,supply?'Publish listing':'Publish requirement');
      await publishButton.click();
      const response=page.waitForResponse(r=>r.url().endsWith('/'+id+'/publish'));
      await btn(page,'Publish').click();
      assert.equal((await response).status(),200);
      assert.equal(sql("select status from "+kind+" where id='"+id+"'"),'ACTIVE');
      if(supply)await market.getByText('Copper',{exact:true}).first().waitFor();
      await page.close();
      console.log('PASS '+kind+' browser import, check, correction, review, draft, editor and publication');
    }
    assert.equal((await call('buyer','matches?requirementId='+links[1])).totalElements,1);
    assert.equal((await call('buyer','dashboard')).buyer.distinctEligibleMatches,1);
    assert.equal((await call('supplier','dashboard')).supplier.ownerActiveListings,2);
    await inventory(unrelated.id,100,0);
    assert.equal(sql('select count(*) from deals'),'0');
    await market.close();
    console.log('PASS eligibility, live market, dashboard, matching and unrelated inventory');
  }
  assert.deepEqual(errors,[]);
}
