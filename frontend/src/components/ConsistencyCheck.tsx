import {useLayoutEffect, useRef, useState} from 'react';
import {checkFields, type CheckFields, type Target} from '../services/editorAi';
import {extractErrorMessage,getStoredToken} from '../services/api';
import {useReading} from '../context/ReadingContext';
import {Button} from './Button';

export function ConsistencyCheck({target,fields,id,revision,disabled=false}:{
  target:Target;fields:CheckFields;id?:string;revision?:string|number;disabled?:boolean;
}) {
  const {check}=useReading();
  const [findings,setFindings]=useState<Awaited<ReturnType<typeof checkFields>>>();
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const request=useRef<AbortController|null>(null);
  function clear() {
    request.current?.abort();
    request.current=null;
    setBusy(false);
    setFindings(undefined);
    setError('');
  }
  useLayoutEffect(()=>{
    clear();
    return ()=>request.current?.abort();
  },[target,fields.material,fields.category,fields.description,id,revision,disabled,check]);
  if(!check || disabled)return null;
  async function run() {
    if(request.current)return;
    const controller=new AbortController();
    const token=getStoredToken();
    request.current=controller;
    const current=()=>!controller.signal.aborted && token===getStoredToken();
    setBusy(true);
    setError('');
    try {
      const result=await checkFields(target,fields,id,controller.signal);
      if(current())setFindings(result);
    } catch(err) {
      if(current())setError(extractErrorMessage(err));
    } finally {
      if(current()){request.current=null;setBusy(false);}
    }
  }
  return <div className="space-y-2 rounded-xl border border-border-subtle p-3 text-sm">
    <p className="text-secondary">Check the material, category and notes with AI. Your entries stay unchanged.</p>
    {!findings && <Button variant="secondary" disabled={!fields.material.trim()||!fields.category} isLoading={busy}
      onClick={run}>{busy?'Checking…':error?'Retry check':'Check consistency'}</Button>}
    {busy && <Button variant="ghost" onClick={clear}>Cancel check</Button>}
    <div role="status" className="space-y-2">
      {busy && <p>Checking details. Cancelling may leave the provider request running.</p>}
      {error && <p className="text-error">{error} You can still edit and save manually.</p>}
      {findings && <>
        {findings.filter(f=>f.field!=='description'||fields.description?.trim()).map(f=><p key={f.field}>
          <strong>Material and {f.field==='description'?'notes':f.field} · {f.code==='CONSISTENT'?'Consistent':f.code==='INCONSISTENT'?'Possible mismatch':'Insufficient evidence'}</strong>
          {f.confidence!=null && ' ('+Math.round(f.confidence*100)+'% confidence)'}<br/>{f.reason} {f.suggestion}
        </p>)}
        <p className="text-xs text-secondary">Confidence is a model judgment. Verify physical quality independently.</p>
        <Button variant="ghost" onClick={clear}>Dismiss check</Button>
      </>}
    </div>
  </div>;
}
