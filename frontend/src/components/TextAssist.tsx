import { translate as ui, useLanguage } from '../i18n/locale';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { startRecording } from '../services/recording';
import { Languages, Mic, Square, Upload } from 'lucide-react';
import { useDecision } from '../context/DecisionDialog';
import { LanguageSelect, useReading } from '../context/ReadingContext';
import { dictateAudio, type Dictation, transcribeAudio, translateText } from '../services/aiService';
import { getStoredToken, extractErrorMessage } from '../services/api';
import { claimMedia, ownsMedia, releaseMedia } from '../services/mediaOwner';
import { translateNote } from '../services/readingService';
import { MAYURA_LANGUAGES } from '../types/ai';
import { Button } from './Button';
import { fieldInputClass } from './FormField';
import { NotePlayback, originalLanguage, translationTarget } from './ReadingControls';

export type TextPreview={kind:'transcript'|'translation';text:string;language:string};
export type PreviewProps={
  preview?:TextPreview;
  setPreview:(next?:TextPreview)=>void;
  onBusy:(busy:boolean)=>void;
};
const maxBytes=5*1024*1024;
const supported=(lang:string)=>MAYURA_LANGUAGES.some(l=>l.code===lang);

export function TextAssist({value,change,draft=false,disabled=false,preview,setPreview,onBusy}:PreviewProps & {
  value:string;change:(next:string)=>void;draft?:boolean;disabled?:boolean;
}) {
  useLanguage();
  const {language,descriptions,choose,dictate}=useReading();
  const [smart,setSmart]=useState(false);
  const [spelling,setSpelling]=useState('');
  const [heardAs,setHeardAs]=useState('');
  const [review,setReview]=useState<Dictation>();
  const [retry,setRetry]=useState<File>();
  const polish=smart && dictate;
  const ask=useDecision();
  const [seconds,setSeconds]=useState(0);
  const [correction,setCorrection]=useState(false);
  const [spoken,setSpoken]=useState('unknown');
  const [from,setFrom]=useState('');
  const [to,setTo]=useState('');
  const [originalTranscript,setOriginalTranscript]=useState<TextPreview>();

  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const transcript=preview?.kind==='transcript' ? preview : undefined;
  const inputText=transcript?.text ?? value;
  const source=transcript?.language || from || originalLanguage(value);
  const target=to || translationTarget(source,language);
  const ambiguous=!from && /\p{Script=Devanagari}/u.test(inputText);
  const applied=useRef('');
  const limit=draft?2000:4000;
  const transLimit=draft?1000:4000;
  const task=useRef<AbortController|null>(null);
  const recorder=useRef<(()=>File|undefined)|null>(null);
  const input=useRef<HTMLInputElement>(null);
  const timer=useRef<number|undefined>(undefined);
  const result=useRef<HTMLTextAreaElement>(null);
  const active=useRef(false);
  const snapshot=useRef(value);
  const interrupt=useRef(()=>{
    task.current?.abort();
    task.current=null;
    clearTimeout(timer.current);
    recorder.current=null;
    setBusy('');
  }).current;

  function cancel() {
    releaseMedia(interrupt);
    interrupt();
  }
  useLayoutEffect(()=>{
    active.current=true;
    return ()=>{active.current=false;cancel();};
  },[]);
  useLayoutEffect(()=>{
    if(value!==applied.current && snapshot.current!==value)setFrom('');
    snapshot.current=value;
    setRetry(undefined);setReview(undefined);
    setSpoken('unknown');setCorrection(false);
    setError('');
    cancel();
  },[value,disabled]);
  useEffect(()=>{onBusy(!!busy);return ()=>onBusy(false);},[busy,onBusy]);
  useEffect(()=>{if(preview)result.current?.focus({preventScroll:true});},[!!preview]);
  useEffect(()=>{if(!preview)setOriginalTranscript(undefined);},[preview]);

  async function request(file?:File) {
    if (disabled || task.current || (preview && (file || !transcript))) return;
    setError('');
    if(file && (!file.size || file.size>maxBytes || !/^(audio\/(wav|x-wav|wave|mpeg|mp3|mp4|m4a|x-m4a|flac|x-flac|ogg|webm|aac)|video\/webm|application\/ogg)(;|$)/i.test(file.type))){
      setError('Choose a non-empty WAV, MP3, WebM, OGG, M4A, AAC or FLAC file up to 5 MB.');
      return;
    }
    const controller=new AbortController();
    const token=getStoredToken();
    task.current=controller;
    setRetry(undefined);
    setBusy(file?(polish?'Cleaning dictation…':'Transcribing…'):'Translating…');
    const current=()=>active.current && !controller.signal.aborted && token===getStoredToken() && value===snapshot.current;
    try {
      if(file){
        const cleaned=polish ? await dictateAudio(file,spoken,controller.signal,spelling.trim(),heardAs.trim()) : undefined;
        const data=cleaned ?? await transcribeAudio(file,file.name,spoken,controller.signal);
        if(!current())return;
        if(!data.transcript?.trim()){setCorrection(true);return setError('No speech detected. Try again or type instead.');}
        setReview(cleaned);
        setSpelling('');setHeardAs('');
        setCorrection(false);setSpoken('unknown');
        setTo('');
        setPreview({kind:'transcript',text:data.transcript,language:supported(data.languageCode)?data.languageCode:originalLanguage(data.transcript)});
      } else {
        const payload={text:inputText.trim(),sourceLanguageCode:source,targetLanguageCode:target};
        const text=draft ? (await translateText(payload,controller.signal)).translatedText :
          await translateNote({...payload,viaEnglish:false},controller.signal);
        if(!current())return;
        if(!text?.trim())return setError('Translation was empty. Try again or keep your text.');
        setOriginalTranscript(transcript);
        setPreview({kind:'translation',text,language:target});

      }
    }catch(err){
      if(current()){
        if(file && polish)setRetry(file);
        const message=extractErrorMessage(err);
        if(file && /transcript|language/i.test(message))setCorrection(true);
        setError(message);
      }
    }finally{
      if(task.current===controller){task.current=null;setBusy('');}
    }
  }

  function finish(){
    if(!recorder.current)return;
    const file=recorder.current();
    cancel();
    if(file)void request(file);
    else setError('No audio captured. Speak for a moment, then stop recording.');
  }
  async function start(){
    if(task.current)return;
    setRetry(undefined);setError('');setSeconds(0);
    claimMedia(interrupt);
    const control=new AbortController();
    task.current=control;
    setBusy('Requesting microphone…');
    try{
      const result=await startRecording(control.signal,finish);
      if(control.signal.aborted || !ownsMedia(interrupt) || !active.current)return;
      recorder.current=result;
      setBusy('Recording…');
      const began=Date.now();
      timer.current=window.setInterval(()=>{
        const elapsed=Math.floor((Date.now()-began)/1000);
        if(elapsed>=30)finish();else setSeconds(elapsed);
      },250);
    }catch{
      if(!control.signal.aborted){
        cancel();setError('Microphone unavailable or permission denied. Upload audio or type instead.');
      }
    }
  }

  const joined=(value.trimEnd() ? value.trimEnd()+'\n':'')+(preview?.text??'');
  async function apply(append:boolean) {
    if(!preview || disabled)return;
    const next=append?joined:preview.text;
    if(!next.trim() || next.length>limit)return;
    if(!append && value.trim() && !await ask({title:'Replace existing text?',message:'This replaces only the text in this field. Review it before saving.',confirm:'Replace text',cancel:'Keep editing'}))return;
    if(!active.current || snapshot.current!==value)return;
    applied.current=next;
    change(next);
    setPreview(undefined);
    setFrom(append ? '' : preview.language);
    setTo('');
  }

  const translationControls=(draft || descriptions) && !!inputText.trim() && <div className="flex flex-wrap items-end gap-2">
    {(transcript || ambiguous || (!correction && error.includes('language'))) && <LanguageSelect label={ui("Check original language")} value={source}
      change={v=>{cancel();setError('');if(transcript)setPreview({...transcript,language:v});else setFrom(v);}}/>}
    <LanguageSelect label={ui("Translate to")} value={target} change={v=>{cancel();setTo(v);choose(v);setError('');}}/>
    <Button variant="secondary" icon={<Languages size={16}/>} disabled={disabled || !!busy || inputText.length>transLimit || source===target}
      onClick={()=>request()}>{ui("Translate")}</Button>
    {inputText.length>transLimit && <p role="alert">{ui("Shorten the text to")} {transLimit.toLocaleString()} {ui("characters to translate.")}</p>}
    {source===target && <p>{ui("Choose a different language for translation.")}</p>}
  </div>;

  return <div className="min-w-0 space-y-2 text-sm">
    <div className="flex flex-wrap items-center gap-2">
      {!busy && !preview && <>
        <Button variant="secondary" disabled={disabled} icon={<Mic size={16}/>} onClick={start}>{ui("Record voice")}</Button>
        <Button variant="secondary" disabled={disabled} icon={<Upload size={16}/>} onClick={()=>input.current?.click()}>{ui("Upload audio")}</Button>
        <input hidden ref={input} aria-label={ui("Audio file")} type="file" accept="audio/*,video/webm,application/ogg" onChange={e=>{
          const file=e.target.files?.[0];e.target.value='';if(file)void request(file);
        }}/>
      </>}
      {busy==='Recording…' && <Button variant="danger" icon={<Square size={16}/>} onClick={finish}>{ui("Stop recording")}</Button>}
      {busy && <Button variant="secondary" onClick={cancel}>{ui("Cancel")}</Button>}
      {!draft && !busy && !preview && <NotePlayback value={value} language={source} disabled={disabled}/>}
    </div>
    {dictate && !busy && !preview && <label className="flex items-start gap-2 text-secondary">
      <input type="checkbox" className="mt-1" checked={smart} disabled={disabled} onChange={e=>{
        setSmart(e.target.checked);setSpelling('');setHeardAs('');
      }}/>
      <span>{ui("Smart dictation · Clean up speech instead of transcribing verbatim. Up to 30 seconds.")}</span>
    </label>}
    {polish && !busy && !preview && <details className="space-y-2 text-secondary" open={!!spelling || !!heardAs || undefined}>
      <summary className="cursor-pointer font-medium text-forest">{ui("Help spell a place or material (optional)")}</summary>
      <p>{ui("Only enter a name you plan to say. These hints go to Sarvam with the next recording.")}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="min-w-0">{ui("Correct spelling")}
          <input className={fieldInputClass} autoComplete="off" maxLength={64} placeholder={ui("Pune")} value={spelling}
            disabled={disabled} onChange={e=>setSpelling(e.target.value)}/>
        </label>
        <label className="min-w-0">{ui("Previously heard as (optional)")}
          <input className={fieldInputClass} autoComplete="off" maxLength={64} placeholder={ui("Pun")} value={heardAs}
            disabled={disabled} onChange={e=>setHeardAs(e.target.value)}/>
        </label>
      </div>
    </details>}
    {retry && !preview && !busy && <div className="flex flex-wrap gap-2">
      <Button variant="secondary" disabled={disabled} onClick={()=>request(retry)}>{polish?ui('Retry dictation'):ui('Transcribe same audio')}</Button>
      <Button variant="ghost" onClick={()=>{setRetry(undefined);setError('');}}>{ui("Discard audio")}</Button>
    </div>}
    {correction && !preview && <label className="block">{ui("Correct language for next attempt")}<select className={fieldInputClass} value={spoken}
      disabled={!!busy || disabled} onChange={e=>{setSpoken(e.target.value);setError('');}}>
      <option value="unknown">{ui("Auto-detect")}</option>
      {MAYURA_LANGUAGES.map(l=><option key={l.code} value={l.code}>{ui(l.label)}</option>)}
    </select></label>}
    <p className="text-xs text-secondary">{ui("Sarvam processes your input. Audio up to 30 s · 5 MB.")}</p>
    <span role="status" className={busy==='Recording…'?'font-medium text-error':''}>{busy}</span>
    {busy==='Recording…' && <span className="ml-2 tabular-nums">● 0:{String(seconds).padStart(2,'0')} / 0:30</span>}
    {error && <p role="alert" className="text-error">{ui(error)}</p>}
    {!preview && translationControls}
    {preview && <div className="space-y-2 rounded-xl border border-border-subtle bg-canvas p-3">
      <label className="block font-medium">{preview.kind==='translation'?ui('Translation preview'):review && !review.degraded?ui('Dictation preview'):ui('Transcript preview')}
        <textarea ref={result} className={fieldInputClass+' mt-1'} rows={3} value={preview.text}
          onChange={e=>{cancel();setError('');setPreview({...preview,text:e.target.value});}}/>
      </label>
      {transcript && translationControls}
      {preview.kind==='translation' && originalTranscript && <Button variant="secondary"
        onClick={()=>{setError('');setPreview(originalTranscript);}}>{ui('Show original')}</Button>}
      {preview.kind==='transcript' && review && <div className="space-y-1 break-words">
        <p role="status">{review.degraded?ui('Cleanup unavailable. Showing the original transcript. '):''}{ui("Verify materials, quantities, prices, units and locations.")}</p>
        {!review.degraded && review.original!==preview.text && <details>
          <summary className="cursor-pointer font-medium">{ui("Compare original transcript")}</summary>
          <p className="whitespace-pre-wrap">{review.original}</p>
          <Button variant="ghost" onClick={()=>{cancel();setPreview({...preview,text:review.original});}}>{ui("Use unpolished text")}</Button>
        </details>}
      </div>}
      <p className="text-xs text-secondary">{preview.text.length} / {limit} {ui("· Review before applying. Your original text is unchanged.")}</p>
      {preview.kind==='transcript' && preview.text.length<=limit && joined.length>limit && <p>{ui("Shorten the text to append it within the")} {limit} {ui("character limit.")}</p>}
      {preview.text.length>limit && <p role="alert">{ui("Shorten this preview before applying it.")}</p>}
      {!busy && <div className="flex flex-wrap gap-2">
        {preview.kind==='transcript' && value.trim() && <Button disabled={disabled || !preview.text.trim() || joined.length>limit} onClick={()=>apply(true)}>{ui("Append")}</Button>}
        <Button disabled={disabled || !preview.text.trim() || preview.text.length>limit} onClick={()=>apply(false)}>
          {preview.kind==='translation'?ui('Use translation'):value.trim()?ui('Replace'):ui('Apply transcript')}
        </Button>
        <Button variant="secondary" onClick={()=>setPreview(undefined)}>{ui("Keep original")}</Button>
        {preview.kind==='transcript' && <Button variant="ghost" onClick={()=>{setCorrection(true);setPreview(undefined);}}>{ui("Wrong language?")}</Button>}
        {!draft && <NotePlayback value={preview.text} language={preview.language} disabled={disabled}/>}
      </div>}
    </div>}
  </div>;
}
