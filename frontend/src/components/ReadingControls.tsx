import { translate as ui, useLanguage } from '../i18n/locale';
import axios from 'axios';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { FileText, Volume2, X } from 'lucide-react';
import { Button } from './Button';
import { useReading, LanguageSelect } from '../context/ReadingContext';
import { fetchListing } from '../services/listingService';
import { readingError, synthesize, translateDescription, type Source, type Translation } from '../services/readingService';
import { getStoredToken } from '../services/api';
import {claimMedia,releaseMedia} from '../services/mediaOwner';

type DescriptionProps = {
  source: Source;
  text?: string | null;
  detail?: boolean;
  hasNotes?: boolean;
  material?: string;
  business?: string;
};

export function originalLanguage(text:string) {
  // A script hint only. The source selector allows corrections, including Hindi vs Marathi.
  const scripts: [RegExp,string][] = [
    [/\p{Script=Devanagari}/u,'hi'], [/\p{Script=Bengali}/u,'bn'], [/\p{Script=Tamil}/u,'ta'],
    [/\p{Script=Telugu}/u,'te'], [/\p{Script=Gujarati}/u,'gu'], [/\p{Script=Kannada}/u,'kn'],
    [/\p{Script=Malayalam}/u,'ml'], [/\p{Script=Gurmukhi}/u,'pa'], [/\p{Script=Oriya}/u,'od'],
  ];
  return (scripts.find(([pattern])=>pattern.test(text))?.[1] ?? 'en')+'-IN';
}

export function translationTarget(source:string, preferred:string) {
  return preferred && preferred!==source ? preferred : source==='en-IN'?'hi-IN':'en-IN';
}

const copyStyle='whitespace-pre-wrap break-words text-sm leading-relaxed text-ink [overflow-wrap:anywhere]';

export function Description(props:DescriptionProps) {
  if (props.detail) return <NotesContent {...props}/>;
  if (!(props.text === undefined ? props.hasNotes : props.text?.trim())) return null;
  return <NotesTrigger key={props.source.id} {...props}/>;
}

function NotesTrigger(props:DescriptionProps) {
  useLanguage();
  const [open,setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return <>
    <button type="button" ref={trigger} aria-haspopup="dialog" onClick={()=>setOpen(true)}
      className="inline-flex min-h-11 items-center gap-2 self-start rounded-lg text-sm font-medium text-forest underline underline-offset-4 hover:text-ink">
      <FileText size={16} aria-hidden/>{ui("View notes")}
    </button>
    {open && <NotesDialog material={props.material} close={()=>setOpen(false)} opener={trigger.current}>
      <p className="mb-2 font-semibold text-forest [overflow-wrap:anywhere]">{props.business}</p>
      <NotesContent key={props.source.id+'|'+props.source.version} {...props}/>
    </NotesDialog>}
  </>;
}

function NotesDialog({material,close,opener,children}:{
  material?:string;
  close:()=>void; opener:HTMLButtonElement|null; children:React.ReactNode;
}) {
  useLanguage();
  const ref=useRef<HTMLDialogElement>(null);
  const title=useId();
  useLayoutEffect(()=>{
    const dialog=ref.current!;
    const overflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    dialog.showModal();
    return ()=>{
      dialog.close();
      document.body.style.overflow=overflow;
      if (opener?.isConnected) opener.focus({preventScroll:true});
    };
  },[opener]);
  return <dialog ref={ref} aria-labelledby={title}
    onKeyDown={event=>{
      if (event.key!=='Tab') return;
      // Translation, retry and playback can change the last available control.
      const controls=event.currentTarget.querySelectorAll<HTMLElement>(
        'button:enabled,select:enabled,input:enabled,[tabindex="0"]'
      );
      const first=controls[0], last=controls[controls.length-1];
      if (first && last && document.activeElement===(event.shiftKey?first:last)) {
        event.preventDefault();
        (event.shiftKey?last:first).focus();
      }
    }}
    onCancel={event=>{event.preventDefault();close();}}
    onClick={event=>{if(event.target===event.currentTarget)close();}}
    className="m-auto w-[min(94vw,36rem)] overflow-hidden rounded-2xl bg-white text-ink shadow-xl backdrop:bg-ink/50">
    <div className="flex max-h-[88dvh] flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-border-subtle px-4 py-3">
        <h2 id={title} className="max-h-[25dvh] min-w-0 overflow-y-auto text-lg font-semibold [overflow-wrap:anywhere]">{ui("View Notes ·")} {material}</h2>
        <Button variant="ghost" onClick={close} aria-label={ui("Close notes")} icon={<X size={18}/>}>{ui("Close")}</Button>
      </div>
      <div tabIndex={0} role="region" aria-label={ui("Saved notes")} className="min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6">
        {children}
      </div>
    </div>
  </dialog>;
}

function NotesContent({source,text}:DescriptionProps) {
  useLanguage();
  const {descriptions,speech} = useReading();
  const [loaded,setLoaded] = useState<string>();
  const [failure,setFailure] = useState('');
  const [retry,setRetry] = useState(0);
  const body = text===undefined ? loaded : text;
  useEffect(()=>{
    if (body!==undefined || source.kind!=='LISTING') return;
    const controller = new AbortController();
    const token = getStoredToken();
    const current=()=>!controller.signal.aborted && token===getStoredToken();
    const timer = setTimeout(async ()=>{
      try {
        const listing = await fetchListing(source.id,controller.signal);
        if (!current()) return;
        if (listing.updatedAt!==source.version) setFailure('Listing changed. Check the latest listing.');
        else setLoaded(listing.description);
      } catch (err) { if (current()) setFailure(readingError(err)); }
    },0);
    return ()=>{ clearTimeout(timer); controller.abort(); };
  },[body,source.kind,source.id,source.version,retry]);
  if (failure) return <div role="alert" className="text-sm">{ui(failure)}{' '}
    <Button variant="secondary" onClick={()=>{setFailure('');setRetry(n=>n+1);}}>{ui("Retry")}</Button>
  </div>;
  if (body===undefined && source.kind==='LISTING') return <p role="status">{ui("Loading notes…")}</p>;
  if (!body?.trim()) return <p className="text-sm text-secondary">{ui("No notes provided.")}</p>;
  if (!descriptions && !speech) return <p className={copyStyle}>{body}</p>;
  return <ReadingControls source={source} text={body}/>;
}

export function ReadingControls({source,text}: {source:Source; text?:string}) {
  const {speech} = useReading();
  const location = useLocation();
  if (!text && !speech) return null;
  return <Reader key={JSON.stringify([source,text,location.key])} source={source} text={text} />;
}

type Playback = 'idle'|'loading'|'playing'|'paused'|'ended';

export function NotePlayback({value,language,disabled}:{value:string;language:string;disabled?:boolean}) {
  const {speech}=useReading();
  if (!speech) return null;
  return <Reader key={JSON.stringify([value,language,disabled])} editor={{value,language,disabled}}/>;
}

function Reader({source,text,editor}: {source?:Source; text?:string; editor?:{value:string;language:string;disabled?:boolean}}) {
  useLanguage();
  const {descriptions,speech,language,choose} = useReading();
  const [from,setFrom] = useState(()=>editor?.language || (text ? originalLanguage(text) : 'en-IN'));

  const [to,setTo] = useState(()=>editor ? from : text && descriptions
    ? translationTarget(from,language) : language || 'en-IN');
  const [translation,setTranslation] = useState<Translation>();
  const [translated,setTranslated] = useState(false);
  const [working,setWorking] = useState(false);
  const [state,setState] = useState<Playback>('idle');
  const [error,setError] = useState('');
  const [retry,setRetry] = useState<'speech'|'translate'>();
  const task = useRef<AbortController | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const params = {...source!,sourceLanguageCode:from,targetLanguageCode:to,viaEnglish:false};

  function stop() {
    task.current?.abort();
    task.current = null;
    const player = audio.current;
    if (player) {
      audio.current = null;
      player.onended = player.onerror = null;
      player.pause();
      URL.revokeObjectURL(player.src);
      player.removeAttribute('src');
      player.load();
    }
    setWorking(false);
    setState('idle');
  }

  const halt = useRef(stop).current;
  useLayoutEffect(()=>()=> {
    releaseMedia(halt);
    halt();
  },[halt]);

  function reset() {
    stop();
    setTranslation(undefined);
    setTranslated(false);
    setError('');
    setRetry(undefined);

  }

  async function translate() {
    stop();
    setError('');
    setRetry(undefined);
    if (translated || translation) { setTranslated(!translated); return; }
    const request = new AbortController();
    const token = getStoredToken();
    task.current=request;
    setWorking(true);
    try {
      const next=await translateDescription(params,request.signal);
      if (request.signal.aborted || token!==getStoredToken()) return;
      setTranslation(next);
      setTranslated(true);
    } catch (err) {
      if (!request.signal.aborted) {setError(readingError(err));setRetry('translate');}
    } finally {
      if (task.current===request) { task.current=null; setWorking(false); }
    }
  }

  function failed() {
    stop();
    setRetry('speech');
    setError('Audio could not play. You can retry or read the text.');
  }

  async function play(player: HTMLAudioElement) {
    try {
      await player.play();
      if (audio.current===player) setState('playing');
    } catch (err) {
      if (audio.current!==player) return;
      if (err instanceof DOMException && err.name==='NotAllowedError') {
        setState('paused');
        setError('Audio is ready. Press Resume to play.');
      } else failed();
    }
  }

  async function listen() {
    setRetry(undefined);
    setError('');
    if (audio.current) {
      if (state==='playing') { audio.current.pause(); setState('paused'); }
      else await play(audio.current);
      return;
    }
    claimMedia(halt);
    const request=new AbortController();
    const token=getStoredToken();
    task.current=request;
    setState('loading');
    try {
      const blob=await synthesize(editor
        ? {text:editor.value,sourceLanguageCode:from,targetLanguageCode:from,viaEnglish:false}
        : {...params,targetLanguageCode:text && !translated ? from : to,translationId:translated?translation?.translationId:undefined},request.signal);
      if (request.signal.aborted || token!==getStoredToken()) return;
      const player=new Audio(URL.createObjectURL(blob));
      audio.current=player;
      player.onended=()=>setState('ended');
      player.onerror=failed;
      await play(player);
    } catch (err) {
      if (!request.signal.aborted) {
        stop();
        setError(readingError(err));
        if (axios.isAxiosError(err) && err.response?.status===409 && translated) {
          setTranslated(false);
          setTranslation(undefined);
        } else setRetry('speech');
      }
    }
  }

  const loading=working || state==='loading';
  const canTranslate=Boolean(text && descriptions && from!==to);
  const canListen=speech;
  return <div className="min-w-0 space-y-2 text-sm">
    {text && !translated && <p className={copyStyle} lang={from}>{text}</p>}
    <div className={editor?'':'mt-2 space-y-2 rounded-lg border border-border-subtle bg-white p-2'}>
      <div className="flex flex-wrap items-end gap-2">
        {text && !translated && (/\p{Script=Devanagari}/u.test(text) || error.includes('language')) &&
          <LanguageSelect label={ui("Check original language")} value={from} change={v=>{reset();setFrom(v);}}/>}
        {!editor && (!text || descriptions) && <LanguageSelect label={text?ui('Translate to'):ui('Listen in')} value={to}
          change={value=>{reset();setTo(value);if(text)choose(value);}}/>}
        {canTranslate && !translated && !working && <Button type="button" variant="secondary" onClick={translate}>
          {retry==='translate'?ui('Retry translation'):translation?ui('Show translation'):ui('Translate')}
        </Button>}
        {translated && <Button type="button" variant="secondary" onClick={translate}>{ui("Show original")}</Button>}
        {canListen && !loading && <Button type="button" variant={editor?'secondary':'ghost'} disabled={!!editor && (editor.disabled || !editor.value.trim() || editor.value.length>4000)} onClick={listen}
          icon={<Volume2 size={16} aria-hidden />}>
          {state==='playing'?ui('Pause audio'):state==='paused'?ui('Resume'):state==='ended'?ui('Replay'):retry==='speech'?ui('Retry speech'):ui('Listen')}
        </Button>}
        {(loading || state!=='idle') && <Button type="button" variant="secondary"
          onClick={()=>{stop();setError('');}}>{loading?ui('Cancel'):ui('Stop')}</Button>}
      </div>
      {text && descriptions && from===to && <p>{ui("Choose another language to translate these notes.")}</p>}
      <span className={loading?'text-secondary':'sr-only'} role="status">
        {working?ui('Translating…'):state==='loading'?ui('Preparing speech…'):state!=='idle'?ui(state):translated?ui('Translation ready'):ui('Original text')}
      </span>
      {error && <p role="alert" className="text-error">{ui(error)}</p>}
    </div>
    {translated && <div className="rounded-lg bg-mint/50 p-3"><h3 className="mb-1 font-medium text-forest">{ui("Translation")}</h3>
      <p className={copyStyle} lang={to}>{translation?.translatedText}</p></div>}
  </div>;
}
