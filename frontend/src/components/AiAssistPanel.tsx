import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, Sparkles } from 'lucide-react';
import { useDecision } from '../context/DecisionDialog';
import { extractDraft } from '../services/aiService';
import { extractErrorMessage, getStoredToken } from '../services/api';
import type { DraftResponse, DraftTargetType } from '../types/ai';
import { Button } from './Button';
import { fieldInputClass } from './FormField';
import { notesLimit } from './NotesField';
import { TextAssist, type PreviewProps } from './TextAssist';
import { VoiceDraftReview } from './VoiceShell';

export interface AiAssistPanelProps extends PreviewProps {
  targetType: DraftTargetType;
  notes: string;
  setNotes: (text:string)=>void;
  fields: {description:string};
  onUseNotes: (text:string) => void;
  disabled: boolean;
  onApplyDraft: (draft: DraftResponse) => void;
}

export function AiAssistPanel({targetType,onApplyDraft,notes,setNotes,fields,disabled,onUseNotes,...tools}: AiAssistPanelProps) {
  const ask=useDecision();
  const [expanded,setExpanded]=useState(true);
  const [excluded,setExcluded]=useState<string[]>([]);
  const [draft,setDraft]=useState<DraftResponse>();
  const [inputBusy,setInputBusy]=useState(false);
  const onBusy=useCallback((pending:boolean)=>{setInputBusy(pending);tools.onBusy(pending);},[tools.onBusy]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [status,setStatus]=useState('');
  const task=useRef<AbortController|null>(null);
  const copy=notes.trim();
  const id='ai-notes-'+targetType;
  function cancel(){
    task.current?.abort();
    task.current=null;
    setBusy(false);
  }
  useLayoutEffect(()=>{
    setDraft(undefined);
    setStatus('');
    setError('');
    cancel();
    return ()=>task.current?.abort();
  },[fields,notes,disabled,tools.preview]);
  async function generate(){
    if(!copy || disabled || task.current)return;
    const token=getStoredToken();
    const controller=new AbortController();
    task.current=controller;
    setBusy(true);
    setError('');
    setDraft(undefined);
    setStatus('');
    try{
      const result=await extractDraft({targetType,text:copy},controller.signal);
      if(controller.signal.aborted || token!==getStoredToken())return;
      if(!result.suggestedFields.length)setStatus('No fields found. Add details or fill in the form below.');
      else {setExcluded([]);setDraft(result);}
    }catch(err){
      if(!controller.signal.aborted)setError(extractErrorMessage(err));
    }finally{if(task.current===controller)cancel();}
  }
  return <fieldset disabled={disabled} aria-label="Create with AI"
    className="min-w-0 rounded-xl border border-emerald/30 bg-mint/45 px-4 py-2">
    <VoiceDraftReview target={targetType} apply={onApplyDraft}/>
    <button type="button" aria-expanded={expanded} aria-controls={id+'-tools'}
      className="flex min-h-11 w-full items-center gap-2 text-left font-semibold text-forest"
      onClick={()=>{cancel();setExpanded(v=>!v);}}>
      <Sparkles size={18} aria-hidden/>Create with AI <span className="text-xs font-normal text-secondary">Optional</span>
      <ChevronDown size={18} aria-hidden className={'ml-auto '+(expanded?'rotate-180':'')}/>
    </button>
    <div hidden={!expanded} id={id+'-tools'} className="space-y-2 pb-2 text-sm">
      <label htmlFor={id} className="sr-only">Material description</label>
      <textarea id={id} rows={3} value={notes} className={fieldInputClass}
        placeholder="Describe your material in your preferred language"
        onChange={e=>setNotes(e.target.value)}/>
      <p className="text-right text-xs text-secondary">{notes.length} / 2,000{notes.length>2000?' · Shorten to generate a draft':''}</p>
      <TextAssist {...tools} onBusy={onBusy} draft value={notes} change={setNotes} disabled={disabled || !expanded || busy}/>
      <div className="flex flex-wrap gap-2">
        <Button isLoading={busy} disabled={inputBusy || !copy || notes.length>2000 || !!tools.preview}
          onClick={generate} icon={<Sparkles size={16}/>}>{error?'Retry draft':'Generate draft'}</Button>
        {busy && <Button variant="secondary" onClick={cancel}>Cancel</Button>}
        {copy && copy!==fields.description.trim() && <Button variant="secondary" disabled={busy || inputBusy || !!tools.preview || copy.length>notesLimit}
          onClick={async()=>{
            if(fields.description.trim() && !await ask({title:'Replace existing notes?',message:'Your description will become the saved notes when you save the form.',confirm:'Replace notes'}))return;
            onUseNotes(copy);
          }}>Use text as notes</Button>}
      </div>
      {error && <p role="alert" className="text-error">{error}</p>}
      <p role="status">{busy?'Generating suggestions…':status}</p>
      {draft && <div className="space-y-2 rounded-lg bg-white p-3">
        <strong>Review suggested fields</strong>
        {draft.suggestedFields.map(key=>{
          const field=key==='quality' && targetType==='REQUIREMENT'?'minimumQuality':key;
          const previous=Reflect.get(fields,field);
          const next=String(draft[key as keyof DraftResponse] ?? '');
          const label=field==='description'?'Notes':field.replace(/([A-Z])/g,' $1').toLowerCase();
          const choices:Record<string,string[]>={category:['METAL','PLASTIC','PAPER','TEXTILE'],quality:['A','B','C'],unit:['KG','TONNE','PIECE']};
          const props={'aria-label':'Suggested '+label,className:fieldInputClass,value:next,
            disabled:excluded.includes(key),onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>)=>setDraft({...draft,[key]:e.target.value})};
          return <div key={key} className="min-w-0 [overflow-wrap:anywhere]">
            <label className="inline-flex min-h-11 items-center gap-2"><input type="checkbox" checked={!excluded.includes(key)}
              onChange={e=>setExcluded(old=>e.target.checked?old.filter(k=>k!==key):[...old,key])}/>
            <strong>{label}</strong></label>
            {previous && previous!==next && <small className="ml-2 text-secondary">Current · {previous}</small>}
            {choices[key]?<select {...props}>{choices[key].map(value=><option key={value}>{value}</option>)}</select>
              :key==='description'?<textarea {...props} rows={3} maxLength={notesLimit}/>
              :<input {...props} inputMode={/quantity|price/i.test(key)?'decimal':'text'}/>}
          </div>;
        })}
        {draft.warnings.map(w=><p key={w}>{w}</p>)}
        <p>Only checked fields will be replaced.</p>
        <div className="flex flex-wrap gap-2">
          <Button disabled={excluded.length===draft.suggestedFields.length || inputBusy || !!tools.preview ||
            draft.suggestedFields.some(k=>!excluded.includes(k) && !String(Reflect.get(draft,k)??'').trim())} onClick={()=>{
            const selected={...draft,suggestedFields:draft.suggestedFields.filter(k=>!excluded.includes(k))};
            for(const key of excluded)Reflect.set(selected,key,null);
            onApplyDraft(selected);setDraft(undefined);
          }}>Apply suggestions</Button>
          <Button variant="secondary" onClick={()=>setDraft(undefined)}>Keep my entries</Button>
        </div>
      </div>}
    </div>
  </fieldset>;
}
