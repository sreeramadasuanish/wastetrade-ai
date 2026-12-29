import { Languages } from 'lucide-react';
import { useState } from 'react';
import { languages, selectLanguage, useLanguage, translate } from './locale';

export function InterfaceLanguage(){
  const code=useLanguage();
  const [error,setError]=useState(false);
  return <label className="relative flex min-h-11 min-w-0 items-center gap-1 rounded-xl border border-border-subtle bg-white px-2 text-sm font-medium text-ink">
    <Languages className="hidden shrink-0 text-forest sm:block" size={18} aria-hidden/>
    <select aria-label={translate('Interface language')} className="min-h-10 min-w-0 bg-transparent" value={code}
      onChange={e=>{ setError(false); void selectLanguage(e.target.value).catch(()=>setError(true)); }}>
      {Object.entries(languages).map(([value,label])=><option key={value} value={value} lang={value}>{label}</option>)}
    </select>
    {error && <span role="alert" className="absolute right-0 top-full w-52 rounded-lg bg-white p-3 text-error shadow">{translate('Language unavailable. Try again.')}</span>}
  </label>;
}
