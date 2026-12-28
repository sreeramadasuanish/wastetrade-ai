import type { TextPreview } from './TextAssist';
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { apiClient, extractErrorMessage, getStoredToken, uncertainMutation } from '../services/api';
import { useCurrentView } from '../services/viewLifecycle';
import { InlineAlert } from './InlineAlert';
import { Button } from './Button';

type Previews = {notePreview?:TextPreview;draftPreview?:TextPreview};
type Content = Previews & {fields:Record<string,string>;notes:string};
type Copy = {version:string;baseline:string;content:Content;expiresAt:string;stale:boolean};
type Write = {previous?:string;version:string;baseline:string;content:Content};
type Slot = {
  version?:string; saved?:string; pending?:Write; queue:Promise<unknown>;
  ready:boolean; writing:boolean; stopped:boolean;
};

export type SaveOptions = {recoveryVersion:string;leaving:boolean};

export function useEditorRecovery<T extends object>(kind:'listing'|'requirement', id:string|undefined,
  baseline:string|undefined, fields:T, notes:string, dirty:boolean, previews:Previews,
  restore:(values:Partial<T>,text:string,previews:Previews)=>void) {
  const url = '/api/v1/editor-recovery/'+kind+'/'+(id ?? 'new');
  const token = getStoredToken();
  const current = useCurrentView(url);
  const slot = useMemo<Slot>(()=>({ready:false,writing:false,stopped:false,queue:Promise.resolve()}),[url,token]);
  const [copy,setCopy] = useState<Copy>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [status,setStatus] = useState('');
  const [retry,setRetry] = useState(0);
  const snapshot = JSON.stringify({baseline,content:{fields,notes,...previews}});
  const ready = slot.ready;

  function checkSession() {
    if (!token || !current()) throw new Error('Your session changed. Sign in again.');
  }
  async function read() {
    checkSession();
    const response = await apiClient.get<{copy:Copy|null}>(url);
    checkSession();
    return response.data.copy;
  }

  useLayoutEffect(()=>{
    setCopy(undefined);
    setError('');
    setStatus('');
    setBusy(false);
  },[slot]);

  useEffect(()=>{
    if (slot.ready || !baseline) return;
    let cancelled=false;
    setBusy(true);
    setError('');
    void read().then(value=>{
      if (cancelled) return;
      if (value) setCopy(value);
      else slot.ready=true;
    }).catch(err=>{
      if (!cancelled && current()) setError(extractErrorMessage(err));
    }).finally(()=>{ if (!cancelled) setBusy(false); });
    return ()=>{cancelled=true;};
  },[slot,!!baseline,retry]);

  useEffect(()=>{
    if (!copy) return;
    const timer=window.setTimeout(()=>{
      setCopy(undefined);
      setError('The private recovery window ended. Check for newer edits before starting fresh.');
    },Math.min(86400000,Math.max(0,Date.parse(copy.expiresAt)-Date.now())));
    return ()=>window.clearTimeout(timer);
  },[copy]);

  async function decide(resume:boolean) {
    if (!copy || busy) return;
    setBusy(true);
    setError('');
    try {
      if (resume) {
        const fresh = await read();
        if (!fresh || fresh.version!==copy.version || fresh.stale || fresh.baseline!==baseline) {
          setCopy(fresh ?? undefined);
          if (!fresh) slot.ready=true;
          setError('This copy changed or expired. Review the latest version.');
          return;
        }
        slot.version=fresh.version;
        // Reading a copy in a second tab must not claim it or extend its lifetime.
        slot.saved=JSON.stringify({baseline,content:{fields:{...fields,...fresh.content.fields},notes:fresh.content.notes,notePreview:fresh.content.notePreview ?? undefined,draftPreview:fresh.content.draftPreview ?? undefined}});
        restore(fresh.content.fields as Partial<T>,fresh.content.notes,fresh.content);
        setStatus('Private draft resumed. Review your changes before saving.');
      } else {
        checkSession();
        await apiClient.delete(url+'/'+copy.version);
        const remaining=await read();
        if (remaining) {
          setCopy(remaining);
          setError('Another tab changed this copy. Review it before starting fresh.');
          return;
        }
      }
      setCopy(undefined);
      slot.ready=true;
    } catch(err) {
      if (current()) setError(extractErrorMessage(err));
    } finally { if(current())setBusy(false); }
  }

  // One serialized writer per mounted editor. Retain the operation ID until
  // PostgreSQL confirms its version, including when a response is lost.
  function enqueue<R>(work:()=>Promise<R>) {
    const result=slot.queue.then(work);
    slot.queue=result.catch(()=>{});
    return result;
  }
  async function write(data:Write) {
    checkSession();
    slot.pending=data;
    try {
      const {data:result}=await apiClient.put<Copy>(url,data);
      slot.version=result.version;
      slot.saved=JSON.stringify({baseline:data.baseline,content:data.content});
      slot.pending=undefined;
    } catch(err) {
      if (!uncertainMutation(err)) slot.pending=undefined;
      throw err;
    }
  }
  async function flush() {
    checkSession();
    if (!baseline || !slot.ready || slot.stopped) throw new Error('Review recovery before saving.');
    if (slot.pending) await write(slot.pending);
    if (!slot.version || snapshot!==slot.saved) {
      await write({previous:slot.version,version:crypto.randomUUID(),baseline,
        content:{fields:fields as Record<string,string>,notes,...previews}});
    }
    checkSession();
    return slot.version!;
  }
  async function remove() {
    checkSession();
    if (slot.pending) await write(slot.pending);
    if (slot.version) await apiClient.delete(url+'/'+slot.version);
    slot.version=slot.saved=undefined;
  }

  useEffect(()=>{
    if (!ready || !baseline || slot.writing || slot.stopped) return;
    let cancelled=false;
    if (dirty && slot.version && snapshot===slot.saved) return;
    setStatus('');
    if (!dirty && !slot.version && !slot.pending) return;
    const save = () => {
      window.clearTimeout(timer);
      void enqueue(async ()=>{
        if (cancelled || slot.writing || slot.stopped) return;
        if (dirty) await flush(); else await remove();
        if (!cancelled) {
          setError('');
          setStatus(dirty?'Private recovery copy saved for 24 hours.':'');
        }
      }).catch(err=>{ if (!cancelled && current()) setError(extractErrorMessage(err)); });
    };
    const timer=window.setTimeout(save,dirty?450:0);
    const hide=()=>{if(document.hidden)save();};
    document.addEventListener('visibilitychange',hide);
    return ()=>{cancelled=true; window.clearTimeout(timer);document.removeEventListener('visibilitychange',hide);};
  },[slot,ready,snapshot,dirty,retry]);

  async function commit<R>(leaving:boolean,submit:(options:SaveOptions)=>Promise<R>) {
    if (slot.writing) throw new Error('A save is in progress.');
    slot.writing=true;
    try {
      const options={recoveryVersion:await enqueue(flush),leaving};
      const run=()=>{checkSession();return submit(options);};
      const result=await run().catch(err=>{
        if (!uncertainMutation(err)) throw err;
        // The same version is a receipt if the first request committed.
        return run();
      });
      slot.saved=slot.version=undefined;
      slot.stopped=leaving || !id;
      setError('');
      setStatus('');
      return result;
    } finally {slot.writing=false;}
  }

  async function leave(keep:boolean) {
    if (slot.writing) throw new Error('Wait for the current save to finish.');
    slot.writing=true;
    try {
      await enqueue(async()=>{
        if (!keep) return remove();
        const unchanged=slot.version && slot.saved===snapshot;
        const version=await flush();
        if (unchanged) {
          const latest=await read();
          if (!latest || latest.version!==version || latest.stale)
            throw new Error('This private copy changed or expired. Review your other tab before leaving.');
        }
      });
      slot.stopped=true;
    } finally {slot.writing=false;}
  }

  const stale=copy && (copy.stale || copy.baseline!==baseline);
  const banner=<>
    {copy && <InlineAlert title="Resume a private draft?">
      <p>Only you can recover these edits until {new Date(copy.expiresAt).toLocaleString()}. Starting fresh discards this copy and keeps saved records.</p>
      {stale && <p role="alert">The saved record has changed. These older values cannot replace it.</p>}
      <details className="my-2">
        <summary className="cursor-pointer">Review private edits</summary>
        {Object.entries({...copy.content.fields,'AI drafting text':copy.content.notes,'Notes preview':copy.content.notePreview?.text,'AI input preview':copy.content.draftPreview?.text}).map(([key,value])=>
          value && <p key={key} className="whitespace-pre-wrap break-all"><strong>{key}</strong> {value}</p>)}
      </details>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy || stale} onClick={()=>decide(true)}>Resume draft</Button>
        <Button variant="secondary" disabled={busy} onClick={()=>decide(false)}>Start fresh</Button>
      </div>
    </InlineAlert>}
    {error && <InlineAlert tone="warning" title="Check recovery">
      {error} {ready && 'Keep this page open until your edits are saved.'}
      {!copy && <Button variant="secondary" disabled={busy} onClick={()=>setRetry(n=>n+1)}>Retry recovery</Button>}
    </InlineAlert>}
    <p role="status" className="min-h-10 text-sm text-secondary sm:min-h-5">
      {busy ? 'Checking private drafts…' : !error && status}
    </p>
  </>;
  return {banner,ready,commit,leave};
}
