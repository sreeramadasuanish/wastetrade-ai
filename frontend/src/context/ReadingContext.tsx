import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { capabilities, capabilityLabels, type Capabilities } from '../services/readingService';
import { getStoredToken } from '../services/api';
import { MAYURA_LANGUAGES } from '../types/ai';
import { useAuth } from './AuthContext';

const disabled: Capabilities = { descriptions:false, speech:false };
type Availability = 'loading' | 'ready' | 'failed' | 'expired';
const Reading = createContext({
  ...disabled, language:'', choose: (_language:string) => {}, availability:'loading' as Availability,
});
export const useReading = () => useContext(Reading);

function initialLanguage(owner:string) {
  try {
    const preference = JSON.parse(sessionStorage.getItem('wt.reading.language') || 'null');
    const saved = preference?.owner===owner ? preference.language : '';
    return MAYURA_LANGUAGES.find(l=>l.code===saved)?.code ?? '';
  } catch { return ''; }
}

export function ReadingProvider({children}: {children:ReactNode}) {
  const {user} = useAuth();
  const [enabled,setEnabled] = useState<Capabilities>(disabled);
  const owner = user?.businessId+'/'+user?.id;
  const [language,setLanguage] = useState<string>(()=>initialLanguage(owner));
  const [availability,setAvailability] = useState<Availability>('loading');
  const [attempt,setAttempt] = useState(0);
  useEffect(()=>{
    const token = getStoredToken();
    if (!user || !token) return;
    const controller = new AbortController();
    const valid = () => !controller.signal.aborted && token===getStoredToken();
    const timer = setTimeout(async ()=>{
      try {
        const value = await capabilities(controller.signal);
        if (valid()) {
          setEnabled(value);
          setAvailability('ready');
        }
      } catch { if (valid()) setAvailability('failed'); }
    },0);
    let expiry: number | undefined;
    try {
      // Stop private local playback even with live evaluation disabled.
      const seconds = JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).exp;
      if (Number.isFinite(seconds)) expiry = window.setTimeout(()=>{
        controller.abort();
        setEnabled(disabled);
        setAvailability('expired');
      }, Math.max(0,seconds*1000-Date.now()));
    } catch { /* The server authenticates every request. */ }
    return ()=>{ controller.abort(); clearTimeout(timer); clearTimeout(expiry); };
  },[user?.id,user?.businessId,attempt]);

  function choose(value:string) {
    setLanguage(value);
    try { sessionStorage.setItem('wt.reading.language',JSON.stringify({owner,language:value})); } catch { /* use memory */ }
  }
  return <Reading.Provider value={{...enabled,language,choose,availability}}>
    {availability==='failed' && <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 px-4 py-2 text-sm text-ink">
      Could not check optional AI features. You can keep working manually.
      <button type="button" className="min-h-11 font-medium text-forest underline" onClick={()=>{
        setAvailability('loading');
        setAttempt(n=>n+1);
      }}>Retry AI availability</button>
    </div>}
    <span role="status" className="sr-only">{attempt>0 && (availability==='loading'
      ? 'Checking AI availability' : availability==='ready' ? 'AI availability updated.' : '')}</span>
    {children}
  </Reading.Provider>;
}

export function LanguageSelect({label,value,change,original=false}: {
  label:string; value:string; change:(code:string)=>void; original?:boolean;
}) {
  return <label className="flex min-w-0 grow basis-[7.5rem] flex-col gap-1 text-xs font-medium text-secondary">
    {label}
    <select className="min-h-11 w-full min-w-0 rounded-lg border border-border-subtle bg-white px-2 text-sm text-ink"
      value={value} onChange={e=>change(e.target.value)}>
      {original && <option value="">Original language</option>}
      {MAYURA_LANGUAGES.map(l=><option key={l.code} value={l.code}>{l.label}</option>)}
    </select>
  </label>;
}

export function ReadingPreference() {
  const settings = useReading();
  return <>
    {import.meta.env.DEV && location.search==='?diagnostics' && <section className="rounded-xl border border-border-subtle bg-white p-5">
      <h2 className="mb-1 font-semibold">Optional AI features</h2>
      {settings.availability==='ready' ? <>
        <p className="text-sm text-secondary">Enabled features appear on relevant pages. Provider access is checked only when used.</p>
        <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm md:grid-cols-2">
          {(Object.keys(capabilityLabels) as (keyof Capabilities)[]).map(key=>
            <div key={key} className="flex justify-between gap-2">
              <dt>{capabilityLabels[key]}</dt>
              <dd className={settings[key]?'font-medium text-forest':'text-secondary'}>{settings[key]?'Enabled':'Disabled'}</dd>
            </div>)}
        </dl>
      </> : <p role="status">{settings.availability==='failed'?'Availability unknown. Retry above.':
        settings.availability==='expired'?'Session expired. Sign in again.':'Checking availability…'}</p>}
    </section>}
    <section className="rounded-xl border border-border-subtle bg-white p-5">
    <h2 className="mb-1 font-semibold">Reading and listening</h2>
    <p className="mb-3 text-sm text-secondary">For this session only. You can change the language on each item.</p>
    <div className="max-w-xs"><LanguageSelect label="Preferred language" value={settings.language} change={settings.choose} original /></div>
    </section>
  </>;
}
