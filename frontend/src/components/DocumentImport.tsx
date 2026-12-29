import { translate as ui, useLanguage } from '../i18n/locale';
import { categories, categoryName } from '../utils/categories';
import { useToast } from '../context/ToastContext';
import { useDecision } from '../context/DecisionDialog';
import axios from 'axios';
import {useEffect, useRef, useState} from 'react';
import {Link, useSearchParams} from 'react-router-dom';
import {Button} from './Button';
import {ConfirmDialog} from './ConfirmDialog';
import {ConsistencyHint,useConsistency} from './ConsistencyCheck';
import {notesLimit} from './NotesField';
import {fieldInputClass} from './FormField';
import {useReading} from '../context/ReadingContext';
import {useAuth} from '../context/AuthContext';
import {useCurrentView} from '../services/viewLifecycle';
import {extractErrorMessage} from '../services/api';
import {abandon, getLimits, readJob, saveRows, submitPdf,
  type Job, type Limits, type Receipt, type ReviewRow, type Target} from '../services/editorAi';

const route=(target:Target)=>target==='LISTING'?'/listings':'/requirements';
export function DocumentLink({target}:{target:Target}) {
  useLanguage();
  return <Link to={route(target)+'/new?document=1'}
    className="inline-flex min-h-11 items-center rounded-xl border border-border-subtle bg-white px-4 text-sm font-medium text-forest">
    {ui("Import from PDF")}
  </Link>;
}

const labels:Record<string,string>={
  material:'Material', category:'Category',quantity:'Quantity',unit:'Unit',location:'Location',
  pricePerUnit:'Price per unit (INR)',minPrice:'Minimum price (INR)',maxPrice:'Maximum price (INR)',
  quality:'Grade',minimumQuality:'Minimum grade',description:'Notes',
  availableFrom:'Available from',availableUntil:'Available until',requiredFrom:'Required from',requiredBy:'Required by'
};
const options:Record<string,string[]>={category:categories,unit:['KG','TONNE','PIECE'],
  quality:['A','B','C'],minimumQuality:['A','B','C']};

function ReviewEntry({row,target,update,busy}:{row:Entry;target:Target;update:(key:number,partial:Partial<Entry>)=>void;busy:boolean}) {
  useLanguage();
  const checked=useRef(false);
  const review=useConsistency(target);
  return <fieldset disabled={!!busy} className="min-w-0 space-y-3 rounded-xl border border-border-subtle p-3">
        <legend className="max-w-full break-words font-semibold">{ui("Row")} {row.key} · {row.fields.material || ui('Unknown material')}</legend>
        {row.receipt?.draftId ? <Link className="font-medium text-forest underline" to={route(target)+'/'+row.receipt.draftId+'/edit'}>
          {ui("Open saved draft")} {row.key}</Link> : <>
          <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={row.selected}
            onChange={e=>{
              if(e.target.checked && !checked.current){checked.current=true;void review.inspect(row.fields);}
              update(row.key,{selected:e.target.checked});
            }}/>{ui("Select row")} {row.key}</label>
          {row.warnings.length>0 && <p className="text-amber-800">{ui("Extraction notes ·")} {row.warnings.join(' ')}</p>}
          {row.receipt?.error && <p role="alert" className="text-error">{row.receipt.error}</p>}
          {row.selected && <RowEditor row={row} target={target} review={review}
            change={next=>update(row.key,{fields:next.fields,receipt:undefined})}/>}
        </>}
      </fieldset>;
}

function RowEditor({row,target,review,change}:{row:ReviewRow;target:Target;review:ReturnType<typeof useConsistency>;change:(value:ReviewRow)=>void}) {
  useLanguage();
  const listing=target==='LISTING';
  const fields=['material','category','quantity','unit',...(listing?['quality','pricePerUnit','availableFrom','availableUntil']
    :['minimumQuality','minPrice','maxPrice','requiredFrom','requiredBy']),'location','description'];
  return <>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{fields.map(k=>{
      const edit=(value:string)=>{review.clear(k);change({...row,fields:{...row.fields,[k]:value}});};
      const props={className:fieldInputClass+' w-full min-w-0',name:k,value:row.fields[k]||'',
        onChange:(e:React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>)=>
          edit(e.target.value)};
      const ev=row.evidence[k];
      const optional=k==='availableUntil'||k==='requiredBy'||k==='description';
      return <div key={k} className={k==='description'?'sm:col-span-2':''}><label className="grid min-w-0 content-start gap-1 text-sm">
        <span>{ui(labels[k])}{optional?ui(' (optional)'):' *'}</span>
        {options[k]?<select {...props}><option value="">{ui("Choose…")}</option>
          {options[k].map(v=><option key={v} value={v}>{k==='category'?ui(categoryName(v)):v}</option>)}</select>
          : k==='description'?<><textarea {...props} rows={3} maxLength={notesLimit}/>
            <span className="text-xs text-secondary">{props.value.length} / {notesLimit} {ui("characters")}</span></>
          : <input {...props} type={/From$|Until$|By$/.test(k)?'date':'text'}
            inputMode={/price|quantity/i.test(k)?'decimal':undefined} />}
        {ev && <span className="text-xs text-secondary">{ui("Source")} {ev.page?ui('page ')+ev.page:''}
          {ev.confidence!=null?' · '+Math.round(ev.confidence*100)+ui('% confidence'):''}</span>}
      </label><ConsistencyHint field={k} material={row.fields.material} review={review} change={edit}/></div>;
    })}</div>
  </>;
}

export function DocumentImport({target,onDirty,onBusy}:{target:Target;onDirty:(d:boolean)=>void;onBusy:(b:boolean)=>void}) {
  useLanguage();
  const {documents,availability}=useReading();
  const [params]=useSearchParams();
  const [open,setOpen]=useState(params.get('document')==='1');
  return <section className="min-w-0 space-y-3 rounded-2xl border border-border-subtle bg-white p-4" aria-label={ui("Document import")}>
    <button type="button" className="min-h-11 text-left font-semibold text-forest underline" aria-expanded={open}
      onClick={()=>setOpen(!open)}>{ui("Import from PDF")}</button>
    {open && !documents && <p role="status">{availability==='loading'?ui('Checking PDF import…'):ui('PDF import is unavailable for this session. You can enter the details manually or ask your administrator to enable document extraction.')}</p>}
    {documents && <div hidden={!open}><ImportPanel target={target} visible={open} onDirty={onDirty} onBusy={onBusy}/></div>}
  </section>;
}

type Entry=ReviewRow & {selected:boolean;receipt?:Receipt};
function ImportPanel({target,visible,onDirty,onBusy}:{target:Target;visible:boolean;onDirty:(d:boolean)=>void;onBusy:(b:boolean)=>void}) {
  useLanguage();
  const notify = useToast();
  const ask=useDecision();
  const {user}=useAuth();
  const current=useCurrentView(target);
  const storage='wt.document.'+user?.businessId+'.'+user?.id+'.'+target;
  const [request,setRequest]=useState(()=>{try{return sessionStorage.getItem(storage)||'';}catch{return '';}});
  const [job,setJob]=useState<Job>();
  const [limits,setLimits]=useState<Limits>();
  const [file,setFile]=useState<File>();
  const [entries,setEntries]=useState<Entry[]>([]);
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [confirm,setConfirm]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const task=useRef<AbortController|null>(null);
  const picker=useRef<HTMLInputElement>(null);
  const selected=entries.filter(row=>row.selected && !row.receipt?.draftId);
  const dirty=selected.length>0 || !!busy || entries.some(entry=>{
    const original=job?.rows.find(row=>row.key===entry.key)?.fields;
    return !entry.receipt?.draftId && Object.entries(entry.fields).some(
      ([key,value])=>(value ?? '') !== (original?.[key] ?? ''));
  });
  useEffect(()=>{onBusy(!!busy);return ()=>onBusy(false);},[busy,onBusy]);
  useEffect(()=>{onDirty(dirty);return ()=>onDirty(false);},[dirty,onDirty]);
  useEffect(()=>()=>task.current?.abort(),[]);
  useEffect(()=>{
    if(!visible || limits)return;
    const controller=new AbortController();
    const t=setTimeout(()=>getLimits(controller.signal).then(v=>{if(!controller.signal.aborted)setLimits(v);})
      .catch(e=>{if(!controller.signal.aborted)setError(extractErrorMessage(e));}),0);
    return ()=>{clearTimeout(t);controller.abort();};
  },[visible,attempt,limits]);

  function remember(id:string) {
    setRequest(id);
    try { if(id)sessionStorage.setItem(storage,id); else sessionStorage.removeItem(storage); } catch { /* tab memory only */ }
  }
  function receive(value:Job) {
    if(value.target!==target)throw Error('Unexpected review');
    setJob(value);
    if(value.state==='READY' && value.rows.length) {
      setEntries(value.rows.map(row=>({...row,selected:false,receipt:value.receipts.find(r=>r.key===row.key)})));
    }
  }
  const waiting=job && (job.state==='SUBMITTING'||job.state==='PROCESSING'||(job.state==='READY'&&!entries.length));
  useEffect(()=>{
    if(!visible || !waiting || !job || error || busy)return;
    const controller=new AbortController();
    let timer:number, count=0, polling=false;
    const poll=async()=>{
      if(polling || document.hidden || controller.signal.aborted)return;
      if(count++>=24){setError('Still processing. Resume the same review to check again.');return;}
      try {
        polling=true;
        const result=await readJob(request,controller.signal,job.id);
        if(controller.signal.aborted || !current())return;
        if(result.state==='PROCESSING' || result.state==='SUBMITTING') {
          setJob(prev=>prev?{...prev,state:result.state}:prev);
          timer=window.setTimeout(poll,Math.min(8000,1000*2**count));
        } else receive(result);
      } catch(e) {if(!controller.signal.aborted && current())setError(extractErrorMessage(e));}
      finally {polling=false;}
    };
    const resume=()=>{clearTimeout(timer);if(!document.hidden)timer=window.setTimeout(poll,500);};
    document.addEventListener('visibilitychange',resume);
    resume();
    return ()=>{controller.abort();clearTimeout(timer);document.removeEventListener('visibilitychange',resume);};
  },[visible,waiting,job?.id,busy,error,request,current]);

  async function start(upload:boolean) {
    if(busy || task.current || !limits)return;
    const id=request||crypto.randomUUID();
    const controller=new AbortController();
    task.current=controller;
    setError('');
    setBusy(upload?'Uploading PDF…':'Resuming review…');
    try {
      if(upload && (!file || !file.size || file.size>limits.bytes || !file.name.toLowerCase().endsWith('.pdf'))) {
        setError('Select a PDF within the file size limit.');return;
      }
      remember(id);
      const value=upload?await submitPdf(file!,target,id,controller.signal):await readJob(id,controller.signal);
      if(controller.signal.aborted)return;
      if(current())receive(value);
    } catch(e) {
      if(current() && !controller.signal.aborted){
        if(upload && axios.isAxiosError(e) && [400,413,429].includes(e.response?.status||0))remember('');
        setError(extractErrorMessage(e));
      }
    } finally {
      if(current() && task.current===controller){task.current=null;setBusy('');}
    }
  }
  async function clear() {
    if(!job && !task.current && request && !await ask({title:'End recovery for this upload?',message:'Provider processing may continue. Check before submitting it again.',confirm:'End recovery',danger:true}))return;
    if(dirty && !await ask({title:'Discard the review and unsaved corrections?',message:'Saved drafts will remain.',confirm:'Discard review',danger:true}))return;
    if(task.current && !job){
      task.current.abort();
      task.current=null;
      setBusy('');
      setError('Stopped waiting. The upload may still finish. Resume this review to check before uploading again.');
      return;
    }
    task.current?.abort();
    task.current=null;
    setBusy('Ending review…');
    try {
      if(job)await abandon(job.id);
      else if(request) {
        try {
          const existing=await readJob(request,new AbortController().signal);
          await abandon(existing.id);
        } catch(e) {
          if(!axios.isAxiosError(e) || ![404,410].includes(e.response?.status||0))throw e;
        }
      }
      if(!current())return;
      setJob(undefined);setEntries([]);setFile(undefined);setError('');remember('');
      if(picker.current)picker.current.value='';
    } catch(e) { if(current())setError(extractErrorMessage(e)); }
    finally { if(current())setBusy(''); }
  }
  function update(key:number,partial:Partial<Entry>) {
    setEntries(prev=>prev.map(e=>e.key===key?{...e,...partial}:e));
  }
  async function save() {
    if(!job || busy || !selected.length)return;
    setBusy('Saving drafts…');
    setError('');
    try {
      const receipts=await saveRows(job.id,crypto.randomUUID(),selected);
      if(current()){
        for(const receipt of receipts)update(receipt.key,{receipt,selected:!receipt.draftId});
        const saved=receipts.filter(row=>row.draftId);
        if(saved.length)notify(saved.length===selected.length?'pdfSaved':'pdfPartial',saved.map(row=>row.draftId).join(','));
      }
    } catch(e) {
      if(current())setError(extractErrorMessage(e)+' Retry the same rows to recover saved draft IDs.');
    } finally { if(current()){setBusy('');setConfirm(false);} }
  }

  return <div className="min-w-0 space-y-4 text-sm">
    <p className="text-xs text-secondary">{ui("Share only authorized PDFs with Sarvam. Files may be retained for eight days.")}</p>
    {!limits && !error && <p role="status">{ui("Loading upload limits…")}</p>}
    {!limits && error && <Button variant="secondary" onClick={()=>{setError('');setAttempt(n=>n+1);}}>{ui("Retry limits")}</Button>}
    {limits && <details className="text-xs text-secondary">
      <summary className="cursor-pointer py-1">{ui("File limits and privacy")}</summary>
      <p>{ui("One static PDF ·")} {limits.bytes/1048576} {ui("MB ·")} {limits.pages} {ui("pages ·")} {limits.rows} {ui("rows. Review within")} {limits.minutes} {ui("minutes. WasteTrade keeps temporary job details and saved draft references. Cancelling here may not stop Sarvam processing or delete its copy.")}</p>
    </details>}
    {!request && limits && <div className="grid gap-3">
      <label className="cursor-pointer rounded-xl border-2 border-dashed border-emerald/50 bg-mint/40 p-4 text-center focus-within:ring-2"
        onDragOver={e=>e.preventDefault()} onDrop={e=>{
          e.preventDefault();
          if(busy)return;
          if(e.dataTransfer.files.length!==1){setError('Choose one PDF.');return;}
          setFile(e.dataTransfer.files[0]);setError('');
        }}>
        <input type="file" ref={picker} className="sr-only" aria-label={ui("Material PDF")} accept="application/pdf,.pdf"
          disabled={!!busy} onChange={e=>{setFile(e.target.files?.[0]);setError('');e.target.value='';}} />
        <strong className="text-forest">{ui("Choose PDF")}</strong> {ui("or drop it here")}
        <span className="mt-1 block text-xs text-secondary">{ui("Up to")} {limits.bytes/1048576} {ui("MB ·")} {limits.pages} {ui("pages")}</span>
      </label>
      {file && <p className="break-all">{file.name} · {Math.ceil(file.size/1024)} {ui("KB")}</p>}
      <Button disabled={!file || !!busy} onClick={()=>start(true)}>{ui("Extract materials")}</Button>
    </div>}
    <div role="status" className="space-y-2">
      {error && <p className="text-error">{ui(error)}</p>}
      {(busy || (waiting && !error)) && <progress aria-label={ui("Import progress")} className="h-1.5 w-full accent-forest"/>}
      {busy && <p>{ui(busy)}</p>}
      {!busy && waiting && !error && <p>{ui("Extracting material rows… You can continue with the manual form.")}</p>}
      {job?.state==='REVIEW' && <p>{ui("Submission could not be confirmed. Check with the provider before uploading again to avoid a duplicate charge.")}</p>}
      {job?.state==='FAILED' && <p>{ui("Extraction failed. End this review and try a different PDF or continue manually.")}</p>}
      {request && !busy && !job && <p>{ui("Resume the previous upload without submitting it again. Unsaved edits are only kept on this page.")}</p>}
    </div>
    {request && <div className="flex flex-wrap gap-2">
      {!busy && limits && (!job || (error && waiting)) &&
        <Button variant="secondary" onClick={()=>start(false)}>{ui("Resume review")}</Button>}
      <Button variant="ghost" disabled={!!busy && !task.current} onClick={clear}>
        {waiting || busy?ui('Cancel import'):ui('End review')}
      </Button>
    </div>}
    {!!entries.length && <>
      <p className="font-medium">{entries.length} {ui("materials found · Sarvam checks selected rows. Review")} {target==='LISTING'?ui('listing'):ui('requirement')} {ui("drafts. Prices in INR. * Required")}</p>
      {entries.map(row=><ReviewEntry key={row.key} row={row} target={target} busy={!!busy} update={update}/>)}
      {entries.some(e=>!e.receipt?.draftId) &&
        <Button disabled={!!busy || !selected.length} onClick={()=>setConfirm(true)}>{ui("Review selected drafts (")}{selected.length})</Button>}
      <ConfirmDialog open={confirm} title={ui("Save reviewed drafts?")}
        description={ui('Confirm the values and dates for rows ')+selected.map(e=>e.key).join(', ')+ui('. Only these rows will be saved. Each draft requires separate publication.')}
        confirmLabel={ui("Confirm and save drafts")} isLoading={!!busy} onCancel={()=>setConfirm(false)} onConfirm={save}/>
    </>}
  </div>;
}
