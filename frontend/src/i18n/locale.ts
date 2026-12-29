import { useSyncExternalStore } from 'react';

export const languages = {
  en:'English', te:'తెలుగు', hi:'हिन्दी', ta:'தமிழ்', kn:'ಕನ್ನಡ', ml:'മലയാളം',
  mr:'मराठी', gu:'ગુજરાતી', bn:'বাংলা', pa:'ਪੰਜਾਬੀ', or:'ଓଡ଼ିଆ'
};
type Dictionary = Record<string,string>;
const resources = import.meta.glob<Dictionary>('./messages/*.json',{import:'default'});
const listeners = new Set<()=>void>();
const subscribe = (notify:()=>void) => {
  listeners.add(notify);
  return ()=>{ listeners.delete(notify); };
};
const preference = 'wt.interface.language';
let current = 'en';
let messages: Dictionary = {};
let revision=0;
export function languageCode() { return current; }
export function aiLanguage() { return (current==='or'?'od':current)+'-IN'; }
export async function selectLanguage(code:string) {
  if (!Object.hasOwn(languages,code)) return;
  const request=++revision;
  const next = code==='en' ? {} : await resources['./messages/'+code+'.json']();
  if (request!==revision) return;
  messages=next;
  current=code;
  document.documentElement.lang=code;
  try { localStorage.setItem(preference,code); } catch { /* Continue in this tab. */ }
  listeners.forEach(notify=>notify());
}

const units:Dictionary = {KG:'Kilogram',TONNE:'Tonne',PIECE:'Piece'};
export function translate(message?:string|null):string {
  if (!message) return '';
  if(current==='en') return message;
  if (/[↑↓]$/.test(message)) return translate(message.slice(0,-1)) + message.slice(-1);
  const key=message.trim().replace(/\s+/g,' ');
  const normalized = Object.hasOwn(units,key) ? units[key] :
    /^[A-Z_]+$/.test(key) ? key[0]+key.slice(1).toLowerCase().replaceAll('_',' ') :
    key.charAt(0).toUpperCase()+key.slice(1);
  const translated=Object.hasOwn(messages,key)?messages[key]:
    Object.hasOwn(messages,normalized)?messages[normalized]:undefined;
  return translated ? message.replace(message.trim(),()=>translated) : message;
}
export function useLanguage() { return useSyncExternalStore(subscribe,languageCode,languageCode); }
try {
  const saved=localStorage.getItem(preference);
  if (saved) void selectLanguage(saved).catch(()=>{}); // English stays usable offline.
} catch { /* Browser storage is optional. */ }
