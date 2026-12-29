import { translate as ui, useLanguage, aiLanguage } from '../i18n/locale';
import { useEffect, useRef, useState } from 'react';
import { useReading, LanguageSelect } from '../context/ReadingContext';
import { originalLanguage } from './ReadingControls';
import { translateText } from '../services/aiService';
import { getStoredToken } from '../services/api';
import { Button } from './Button';

export function MaterialTranslation({name,explanation=false}:{name:string;explanation?:boolean}) {
  const {descriptions}=useReading();
  return descriptions && name.trim() && name.length<=1000 ?
    <Translation key={name} name={name} explanation={explanation}/> : null;
}

function Translation({name,explanation}:{name:string;explanation:boolean}) {
  useLanguage();
  const from=originalLanguage(name);
  const [target,setTarget]=useState(()=>aiLanguage()!==from?aiLanguage():from==='en-IN'?'hi-IN':'en-IN');
  const [results,save]=useState<Record<string,string>>({});
  const [pending,busy]=useState(false);
  const [error,fail]=useState(false);
  const active=useRef<AbortController|null>(null);
  function cancel(){ active.current?.abort(); active.current=null; busy(false); fail(false); }
  useEffect(()=>()=>active.current?.abort(),[]);
  async function request(){
    if(active.current || results[target] || from===target) return;
    const ctl=new AbortController(), token=getStoredToken();
    active.current=ctl;
    busy(true); fail(false);
    try {
      const data=await translateText({text:name,sourceLanguageCode:from,targetLanguageCode:target},ctl.signal);
      if(!ctl.signal.aborted && token===getStoredToken()) save(old=>({...old,[target]:data.translatedText}));
    } catch { if(!ctl.signal.aborted) fail(true); }
    finally { if(active.current===ctl){active.current=null; busy(false);} }
  }
  return <details className="text-sm" onToggle={e=>{if(!e.currentTarget.open)cancel();}}>
    <summary className="py-2 font-medium">{explanation?ui("Translate"):ui("Translate material name")}</summary>
    <div className="flex flex-wrap items-end gap-2">
      <LanguageSelect label={ui("Target language")} value={target} change={v=>{cancel();setTarget(v);}}/>
      {pending ? <Button variant="secondary" onClick={cancel}>{ui("Cancel")}</Button> :
        !results[target] && <Button disabled={target===from} onClick={request}>{error?ui('Retry'):explanation?ui('Translate'):ui('Translate name')}</Button>}
    </div>
    <p role="status">{pending?ui('Translating…'):error?ui('Translation unavailable.'):results[target]}</p>
  </details>;
}
