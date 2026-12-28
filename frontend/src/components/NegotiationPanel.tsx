import {useLayoutEffect, useRef, useState} from 'react';
import {isAxiosError} from 'axios';
import {Sparkles} from 'lucide-react';
import {Button} from './Button';
import {ConfirmDialog} from './ConfirmDialog';
import {useReading} from '../context/ReadingContext';
import {extractErrorMessage,getStoredToken} from '../services/api';
import {observe} from '../services/live';
import {previewNegotiation,verifyPreview,type AssistantRequest,type NegotiationPreview,type NegotiationSource} from '../services/offerService';

export interface AssistantContext {
  source:NegotiationSource;
  version:string;
  canCheckBudget?:boolean;
  refresh:()=>unknown;
}
export interface AppliedTerms {
  request:AssistantRequest;
  snapshot:string;
  version:string;
}
type Draft={quantity:string;pricePerUnit:string};
type Props={context:AssistantContext; draft?:Draft; apply?:(terms:Draft,applied:AppliedTerms)=>void};

export function NegotiationPanel(props:Props) {
  const {negotiation,language}=useReading();
  if (!negotiation) return null;
  return <Panel key={JSON.stringify([props.context.version,props.draft,language])} {...props} locale={language||'en-IN'} />;
}

function Panel({context,draft,apply,locale}:Props & {locale:string}) {
  const [budget,setBudget]=useState(false);
  const [result,setResult]=useState<NegotiationPreview>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [confirm,setConfirm]=useState(false);
  const active=useRef<AbortController|null>(null);
  const summary=!apply;
  const label=summary?'Summarize':'Suggest terms';
  const request:AssistantRequest={...context.source,locale,respectBudget:budget,
    draft:draft?{quantity:draft.quantity.trim()||undefined,pricePerUnit:draft.pricePerUnit.trim()||undefined}:undefined};

  function reset() {
    active.current?.abort();
    active.current=null;
    setBusy(false);
    setConfirm(false);
    setResult(undefined);
    setError('');
  }
  useLayoutEffect(()=>{
    const off=observe(h=>{if(h?.type==='MARKET_DAY')reset();});
    return ()=>{off();active.current?.abort();};
  },[]);

  async function run(useTerms=false) {
    if(active.current)return;
    const controller=new AbortController();
    active.current=controller;
    const token=getStoredToken();
    const current=()=>!controller.signal.aborted && token===getStoredToken();
    setBusy(true);
    setError('');
    try {
      if(useTerms && apply && result?.terms) {
        await verifyPreview(request,result.snapshot,false,controller.signal);
        if(!current())return;
        apply({quantity:result.terms.quantity,pricePerUnit:result.terms.pricePerUnit},
          {request,snapshot:result.snapshot,version:context.version});
        reset();
      } else {
        const value=await previewNegotiation(request,summary,controller.signal);
        if(current())setResult(value);
      }
    } catch(e) {
      if(!current())return;
      setResult(undefined);
      setError(extractErrorMessage(e));
      if(isAxiosError(e) && [403,404,409].includes(e.response?.status||0)) void context.refresh();
    } finally {
      if(current()){active.current=null;setBusy(false);setConfirm(false);}
    }
  }

  return <section aria-label={summary?'Negotiation summary':'Optional AI suggestion'}
    className="min-w-0 space-y-3 rounded-xl border border-border-subtle bg-white p-4 text-sm">
    <div className="flex flex-wrap items-center gap-2">
      {!result && <Button variant="secondary" icon={<Sparkles size={16}/>} isLoading={busy} onClick={()=>run()}>
        {busy?'Preparing…':error?'Retry '+label.toLowerCase():label}
      </Button>}
      {busy && <Button variant="ghost" onClick={reset}>Cancel request</Button>}
      {result && !busy && <Button variant="ghost" onClick={reset}>Dismiss</Button>}
      <span className="text-xs text-secondary">{summary?'AI highlights from this thread':'Optional AI help · Review before sending'}</span>
    </div>
    {!summary && context.canCheckBudget && <label className="flex min-h-10 items-center gap-2">
      <input type="checkbox" checked={budget} disabled={busy} onChange={e=>{reset();setBudget(e.target.checked);}}/>
      Check against my linked budget privately
    </label>}
    <div role="status" className="space-y-2 break-words">
      {busy && <p>{confirm?'Checking current terms…':'Working on your request. Cancelling may leave the provider request running.'}</p>}
      {error && <p role="alert" className="text-error">{error} You can continue manually.</p>}
      {result && <>
        {result.terms && <div className="space-y-1 rounded-xl bg-mint p-3 text-forest">
          <p className="font-semibold">{result.terms.quantity} {result.unit} at INR {result.terms.pricePerUnit} / {result.unit}</p>
          <p>Estimated total INR {result.terms.total}</p>
          <p>Listed INR {result.listingPrice} · Available {result.available} {result.unit} · Limit {result.maximum} {result.unit}</p>
        </div>}
        {summary && <div className="space-y-1">
          <p className="font-semibold">{result.earlierRevisions?'Most recent revisions':'Revision summary'}</p>
          <ol className="space-y-1">
            {result.revisions.map((rev,i)=><li key={rev.id}>
              {i===result.revisions.length-1?'Latest · ':''}{rev.party} · {rev.quantity} {result.unit} at INR {rev.pricePerUnit} · {rev.status}
            </li>)}
          </ol>
          <p className="font-medium">{result.nextAction}</p>
        </div>}
        <p>{result.explanation}</p>
      </>}
    </div>
    {result?.terms && apply && <Button disabled={busy} onClick={()=>{
      if(draft?.quantity.trim() || draft?.pricePerUnit.trim())setConfirm(true);
      else void run(true);
    }}>Apply suggestion</Button>}
    {confirm && <ConfirmDialog open title="Replace draft terms?"
      description="Replace the quantity and price in this form? You can edit them again before sending."
      confirmLabel="Replace terms" onConfirm={()=>run(true)} onCancel={()=>setConfirm(false)} isLoading={busy}/>}
  </section>;
}
