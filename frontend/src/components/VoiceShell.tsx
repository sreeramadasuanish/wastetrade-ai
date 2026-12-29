import { translate as ui, useLanguage } from '../i18n/locale';
import { aiLanguage } from '../i18n/locale';
import { useDecision } from '../context/DecisionDialog';
import {createContext,useContext,useEffect,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {useLocation,useNavigate} from 'react-router-dom';
import {startRecording} from '../services/recording';
import {transcribeAudio} from '../services/aiService';
import {MessageCircle,Minus,Mic,Send,X} from 'lucide-react';
import {useReading} from '../context/ReadingContext';
import {getStoredToken,extractErrorMessage} from '../services/api';
import {claimMedia,releaseMedia} from '../services/mediaOwner';
import {capture,connect,createSession,destination,revoke,type Answer} from '../services/voiceService';
import type {DraftResponse,DraftTargetType} from '../types/ai';
import {Button} from './Button';
import {fieldInputClass} from './FormField';

const Draft=createContext<{draft?:DraftResponse;clear:()=>void}>({clear:()=>{}});
const newPath=(target:DraftTargetType)=>target==='LISTING'?'/listings/new':'/requirements/new';

function Fields({draft}:{draft:DraftResponse}) {
  useLanguage();
  return <div className="space-y-1 break-words text-sm">
    <strong>{draft.targetType} {ui("· Unsaved preview")}</strong>
    {draft.suggestedFields.map(key=><p key={key}>{key} · {String(draft[key as keyof DraftResponse]??'')}</p>)}
    {draft.warnings.map((w,i)=><p key={i}>{ui(w)}</p>)}
  </div>;
}

export function VoiceDraftReview({target,apply}:{target:DraftTargetType;apply:(draft:DraftResponse)=>void}) {
  useLanguage();
  const ask=useDecision();
  const {draft,clear}=useContext(Draft);
  const {pathname}=useLocation();
  if(!draft || draft.targetType!==target || pathname!==newPath(target))return null;
  return <section aria-label={ui("Review voice draft")} className="space-y-2 rounded-xl bg-white p-3">
    <Fields draft={draft}/>
    <Button onClick={async ()=>{
      if(await ask({title:'Apply these suggestions?',message:'Matching fields will be replaced. Nothing will be saved.',confirm:'Apply suggestions'})){
        apply(draft);clear();
      }
    }}>{ui("Apply reviewed fields")}</Button>
    <Button variant="ghost" onClick={clear}>{ui("Discard preview")}</Button>
  </section>;
}

type Phase='Off'|'Connecting'|'Ready'|'Microphone access'|'Listening'|'Processing'|'Speaking'|'Paused';
type Turn={id:number;question:string;answer:Answer;at:string};

export function VoiceShell({children}:{children:ReactNode}) {
  const {chat,voice,speech}=useReading();
  const [draft,setDraft]=useState<DraftResponse>();
  return <Draft.Provider value={{draft:chat||voice?draft:undefined,clear:()=>setDraft(undefined)}}>
    {children}
    <Assistant speech={speech} transfer={setDraft}/>
  </Draft.Provider>;
}

function Assistant({speech,transfer}:{speech:boolean;transfer:(value?:DraftResponse)=>void}) {
  useLanguage();
  const ask=useDecision();
  const navigate=useNavigate();
  const dialog=useRef<HTMLDialogElement>(null);
  const {voice,chat,availability}=useReading();
  const [phase,setPhase]=useState<Phase>('Off');
  const recorded=useRef(false);
  const live=useRef(false);
  const [language,setLanguage]=useState(()=>aiLanguage()==='hi-IN'?'hi-IN':'en-IN');
  const sequence=useRef(0);
  const finish=useRef<(()=>File|undefined)|null>(null);
  const [seconds,setSeconds]=useState(0);
  const timer=useRef<number|undefined>(undefined);
  const [question,setQuestion]=useState('');
  const [turns,setTurns]=useState<Turn[]>([]);
  const [pending,setPending]=useState('');
  const [error,setError]=useState('');

  const muteRef=useRef(!speech || !voice);
  const socket=useRef<WebSocket|null>(null);
  const generation=useRef(0);
  const turn=useRef(0);
  const active=useRef(0);
  const session=useRef('');
  const expiry=useRef<number|undefined>(undefined);
  const deadline=useRef<number|undefined>(undefined);
  const recording=useRef<AbortController|null>(null);
  const player=useRef<HTMLAudioElement|null>(null);
  const last=useRef('');
  const launcher=useRef<HTMLButtonElement>(null);
  const scroll=useRef<HTMLDivElement>(null);
  const owner=useRef(getStoredToken());
  const audioExpected=useRef(false);
  const ready=phase==='Ready'||phase==='Off';
  const busy=!ready && phase!=='Paused';

  function stopMedia(){
    clearInterval(timer.current);finish.current=null;
    recording.current?.abort();recording.current=null;
    live.current=false;
    stopReply();
    releaseMedia(interrupt);
  }
  function stopReply(){
    audioExpected.current=false;
    const current=player.current;
    if(current){
      current.onended=current.onerror=null;
      current.pause();URL.revokeObjectURL(current.src);player.current=null;
    }
  }
  function cancel(){
    if(active.current && socket.current?.readyState===WebSocket.OPEN)
      socket.current.send(JSON.stringify({type:'cancel',id:active.current}));
    active.current=0;audioExpected.current=false;
    stopMedia();setPending('');
    setPhase(socket.current?.readyState===WebSocket.OPEN?'Ready':'Off');
  }
  const interrupt=useRef(cancel).current;
  function end(message=''){
    generation.current++;
    window.clearTimeout(expiry.current);
    window.clearTimeout(deadline.current);
    const ws=socket.current;
    socket.current=null;
    // Closing an established socket already revokes its session on the server.
    if(session.current && owner.current===getStoredToken() && (!ws || ws.readyState===WebSocket.CONNECTING))revoke(session.current);
    ws?.close();
    session.current='';turn.current=0;active.current=0;last.current='';audioExpected.current=false;
    stopMedia();recorded.current=false;transfer(undefined);
    setPhase('Off');setError(message);setTurns([]);setPending('');setQuestion('');
  }
  // Keep an already-open dialog and keyboard focus while capabilities resolve.
  useLayoutEffect(()=>{

    if(!chat && !voice)end();
  },[chat,voice,speech]);
  function pause(){
    // Invalidate a pending ticket too. Reopening the dialog must never resume capture.
    if(!socket.current){if(live.current)end();else if(recording.current)cancel();return;}
    if(socket.current.readyState!==WebSocket.OPEN){end();return;}
    cancel();setPhase('Paused');
  }
  useLayoutEffect(()=>{
    const background=()=>{if(document.hidden)pause();else if(dialog.current?.open)setPhase(p=>p==='Paused'?'Ready':p);};
    const changed=()=>{if(owner.current!==getStoredToken())end();};
    const away=()=>end();
    const offline=()=>end('Connection lost. Start a new session when online.');
    window.addEventListener('offline',offline);
    document.addEventListener('visibilitychange',background);
    window.addEventListener('storage',changed);
    window.addEventListener('pagehide',away);
    return ()=>{
      document.removeEventListener('visibilitychange',background);
      window.removeEventListener('storage',changed);
      window.removeEventListener('pagehide',away);
      window.removeEventListener('offline',offline);
      end();
    };
  },[]);
  // A silent socket can outlive server cleanup. Stop capture locally even without a close frame.
  useLayoutEffect(()=>{
    const ms=phase==='Connecting'?15000:phase==='Microphone access'?30000:phase==='Listening'?(live.current?25000:32000):
      phase==='Processing'?55000:phase==='Speaking'?45000:0;
    if(ms)deadline.current=window.setTimeout(()=>end('Session timed out. Start again or use the page directly.'),ms);
    return ()=>window.clearTimeout(deadline.current);
  },[phase]);
  useEffect(()=>{scroll.current?.scrollTo(0,scroll.current.scrollHeight);},[turns,pending,error,phase]);

  function play(data:ArrayBuffer){
    if(!audioExpected.current || muteRef.current || document.hidden || !dialog.current?.open)return;
    audioExpected.current=false;
    claimMedia(interrupt);
    const sound=new Audio(URL.createObjectURL(new Blob([data],{type:'audio/wav'})));
    player.current=sound;
    setPhase('Speaking');
    const resume=()=>{
      if(player.current!==sound)return;
      if(live.current){stopReply();setPhase('Listening');}
      else cancel();
    };
    sound.onended=resume;
    const failed=()=>{
      if(player.current===sound){resume();setError('Playback unavailable. Read the answer below.');}
    };
    sound.onerror=failed;
    void sound.play().catch(failed);
  }

  function submit(text?:string){
    if(!ready || text==='' || !dialog.current?.open)return;
    live.current=!text;
    muteRef.current=!speech || (!!text && !recorded.current);
    recorded.current=false;
    if(socket.current?.readyState===WebSocket.OPEN){if(text)send(text);else void listen();}
    else void start(text);
  }
  async function start(first?:string){
    const run=++generation.current;
    setError('');setPhase('Connecting');
    try {
      const ticket=await createSession(language);
      if(generation.current!==run || getStoredToken()!==owner.current || document.hidden || !dialog.current?.open){
        if(owner.current===getStoredToken())revoke(ticket.id);
        if(generation.current===run)end();
        return;
      }
      session.current=ticket.id;
      const remaining=Date.parse(ticket.expires)-Date.now();
      if(!(remaining>0)){end('Session expired. Start again.');return;}
      expiry.current=window.setTimeout(()=>end('Session expired. Start again.'),remaining);
      const ws=connect(ticket.ticket);
      socket.current=ws;
      ws.onerror=()=>{if(socket.current===ws)end('Connection failed. Start again or continue manually.');};
      ws.onclose=()=>{if(socket.current===ws)end('Session ended or disconnected. Start again when ready.');};
      ws.onmessage=e=>{
        if(ws!==socket.current || owner.current!==getStoredToken())return;
        if(e.data instanceof ArrayBuffer){play(e.data);return;}
        const data=JSON.parse(e.data);
        if(data.type==='ready'){
          if(!dialog.current?.open || document.hidden){end();return;}
          if(first)send(first);else void listen();
          return;
        }
        if(data.id!==active.current || !active.current)return;
        if(data.type==='listen'){setPhase('Listening');return;}
        if(data.type==='interrupt'){
          if(live.current && player.current){stopReply();setPhase('Listening');}
          return;
        }
        if(live.current)stopReply();else stopMedia();
        if(data.type==='processing'){
          setPhase('Processing');setPending(data.text);last.current=data.text;
        }else if(data.type==='answer'){
          const id=++sequence.current;
          const answered=last.current;
          setTurns(items=>[...items.slice(-9),{id,question:answered,answer:data.answer,at:data.at}]);
          // If the provider ends the conversation later, don't retry an answered question.
          if(live.current)last.current='';
          setPending('');
          if(live.current)setPhase('Listening');
          else {active.current=0;setPhase('Ready');}
          audioExpected.current=data.audio && !muteRef.current;
          if(!data.audio && !muteRef.current)setError('Speech unavailable. The text answer is below.');
        }else{
          const noTranscript=live.current && !last.current;
          cancel();setError(data.code==='AI_RATE_LIMITED'?'Please wait a moment before trying again.':
            data.code==='AI_UNAVAILABLE'?'Sarvam is unavailable right now. Try again later.':
            noTranscript?'Voice chat ended without a new question. Type or use Record question to continue.':
            'Could not verify an answer. Retry or use the page directly.');
          if(last.current)setQuestion(last.current);
        }
      };
    }catch(err){if(run===generation.current)end(extractErrorMessage(err));}
  }

  function send(text?:string){
    if(!socket.current || socket.current.readyState!==WebSocket.OPEN || active.current)return;
    setError('');audioExpected.current=false;
    active.current=++turn.current;
    last.current=text||'';
    socket.current.send(JSON.stringify({id:turn.current,type:text?'ask':'conversation',text,speak:!muteRef.current}));
    setPhase(text?'Processing':'Connecting');
    if(text){setPending(text);setQuestion('');}
  }
  const listening=useRef(false);
  useLayoutEffect(()=>{listening.current=live.current && ['Listening','Processing','Speaking'].includes(phase);},[phase]);
  async function listen(){
    if(!voice)return;
    claimMedia(interrupt);
    setPhase('Microphone access');setError('');
    const controller=new AbortController();
    recording.current=controller;
    try{
      await capture(controller.signal,bytes=>{
        const ws=socket.current;
        if(!controller.signal.aborted && ws?.readyState===WebSocket.OPEN && listening.current){
          if(ws.bufferedAmount>64000){cancel();setError('Connection too slow. Try typing.');}
          else ws.send(bytes);
        }
      });
      if(!controller.signal.aborted)send();
    }catch{
      if(!controller.signal.aborted){cancel();setError('Microphone unavailable or permission denied. Type a question or try again.');}
    }
  }

  async function recordQuestion(){
    const controller=new AbortController();
    claimMedia(interrupt);recording.current=controller;last.current='';
    setError('');setPhase('Microphone access');setSeconds(0);
    try{
      const clip=await startRecording(controller.signal,finishQuestion);
      if(controller.signal.aborted)return;
      finish.current=clip;
      setPhase('Listening');
      timer.current=window.setInterval(()=>setSeconds(n=>n+1),1000);
    }catch{
      if(!controller.signal.aborted){cancel();setError('Microphone unavailable or permission denied. You can type instead.');}
    }
  }
  async function finishQuestion(){
    if(!finish.current)return;
    const file=finish.current();
    stopMedia();
    if(!file){cancel();setError('No audio captured. Try recording again.');return;}
    const controller=new AbortController();
    recording.current=controller;
    setPhase('Processing');
    try{
      const transcript=await transcribeAudio(file,file.name,'unknown',controller.signal);
      if(controller.signal.aborted || owner.current!==getStoredToken())return;
      if(!transcript.transcript.trim() || transcript.transcript.length>600)setError('Record a clear, shorter question or type instead.');
      else{recorded.current=true;setQuestion(transcript.transcript.trim());}
    }catch(e){if(!controller.signal.aborted)setError(extractErrorMessage(e));}
    finally{if(!controller.signal.aborted)cancel();}
  }
  async function go(path:string,preview?:DraftResponse){
    if(!preview&&!destination(path))return;
    if(preview && !await ask({title:'Review in editor?',message:'Take this unsaved preview to the editor for review.',cancel:'Keep preview',confirm:'Open editor'}))return;
    if(preview)transfer(preview);
    dialog.current?.close();
    navigate(path);
  }
  const prompts=['My stock','Find copper','My matches','How do I sell?'];
  const busyLabel=phase==='Microphone access'?'Waiting for microphone…':phase==='Listening'?'Listening…':
    phase==='Speaking'?'Playing reply…':phase==='Connecting'?'Connecting…':!live.current && recording.current?'Transcribing…':'Thinking…';
  return <>
    <button type="button" ref={launcher} title={ui("AI Assistant")} aria-label={ui("AI Assistant")} aria-haspopup="dialog"
      onClick={()=>{dialog.current?.showModal();if(phase==='Paused')setPhase('Ready');}}
      className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 voice-launch z-30 inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-forest px-4 text-sm font-semibold text-white shadow-lg focus-visible:ring-2">
      <MessageCircle size={25} aria-hidden/>
    </button>
    <dialog ref={dialog} aria-labelledby="voice-title" onClose={()=>{pause();launcher.current?.focus();}}
      className="fixed inset-0 m-auto h-[min(92dvh,42rem)] max-h-[96dvh] w-[min(96vw,28rem)] max-w-[96vw] overflow-hidden rounded-2xl bg-white p-0 text-ink shadow-xl backdrop:bg-ink/30 sm:ml-auto sm:mr-6">
      <div className="flex h-full min-h-0 flex-col text-sm">
        <header className="flex shrink-0 items-center gap-1 bg-forest p-3 text-white">
          <div className="min-w-0 flex-1 pl-1">
            <h2 id="voice-title" className="font-semibold">{ui("WasteTrade Assistant")}</h2>
            <p className="text-xs text-mint">{ui("Powered by Sarvam AI")}</p>
          </div>
          <button type="button" className="grid size-11 place-items-center rounded-full hover:bg-white/10" aria-label={ui("Minimize assistant")} onClick={()=>dialog.current?.close()}><Minus size={18}/></button>
          <button type="button" className="grid size-11 place-items-center rounded-full hover:bg-white/10" aria-label={ui("Close assistant")} onClick={()=>{end();dialog.current?.close();}}><X size={18}/></button>
        </header>
        <div ref={scroll} role="log" aria-label={ui("Conversation")} className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain bg-canvas p-4 [overflow-wrap:anywhere]">
          <div className="mr-6 rounded-2xl rounded-bl-sm bg-white p-3 shadow-sm">{ui("Hi! I can help you find materials, check trades or prepare a draft. What do you need?")}</div>
          {!chat && !voice ? <p role="status">{availability==='loading'?ui('Checking chat availability…'):ui('Chat is currently unavailable. You can still browse and manage trades directly.')}</p> :
          !turns.length && !pending && <div className="flex flex-wrap gap-2" aria-label={ui("Suggested questions")}>
            {prompts.map(prompt=><button key={prompt} type="button" className="min-h-11 rounded-full border border-emerald/40 bg-mint/50 px-3 font-medium text-forest" disabled={!ready} onClick={()=>submit(prompt)}>{ui(prompt)}</button>)}
          </div>}
          {turns.map(t=><article key={t.id} className="space-y-2">
            <p className="ml-auto w-fit max-w-[88%] rounded-2xl rounded-br-sm bg-forest p-3 text-white">{t.question}</p>
            <div className="mr-4 space-y-2 rounded-2xl rounded-bl-sm bg-white p-3 shadow-sm">
              <p>{t.answer.message}</p>
              {t.answer.cards.map((card,i)=><div key={i} className="rounded-lg bg-mint/60 p-2">
                <p>{card.text}</p>
                {destination(card.path)&&<Button variant="ghost" disabled={busy} onClick={()=>go(card.path)}>{ui("Open")} {ui(card.path.split(/[/?]/)[1])}</Button>}
              </div>)}
              {t.answer.draft&&<><Fields draft={t.answer.draft}/>
                <Button variant="secondary" disabled={busy} onClick={()=>go(newPath(t.answer.draft!.targetType),t.answer.draft)}>{ui("Review in editor")}</Button></>}
              <small className="text-secondary">{ui("As of")} {new Date(t.at).toLocaleTimeString()}</small>
            </div>
          </article>)}
          {pending&&<p className="ml-auto w-fit max-w-[88%] rounded-2xl bg-forest p-3 text-white">{pending}</p>}
          {busy && !live.current && <p role="status" className="font-medium text-forest motion-safe:animate-pulse">{ui(busyLabel)} {phase==='Listening'&&!live.current&&seconds+' s'}</p>}
          {error&&<p role="alert" className="text-error">{ui(error)}</p>}
          {ready && error && last.current && <Button variant="secondary" onClick={()=>submit(last.current)}>{ui("Retry")}</Button>}
        </div>
        {(chat || voice) && <div className="shrink-0 border-t border-border-subtle p-3">
          {voice && ready && <div className="mb-2 flex flex-wrap items-center gap-2">
            <Button variant="secondary" disabled={!!question.trim()} onClick={()=>submit()}>{ui("Start voice chat")}</Button>
            <select className="rounded-lg border border-border-subtle p-2" aria-label={ui("Voice language")} value={language}
              disabled={!!session.current} onChange={e=>setLanguage(e.target.value)}>
              <option value="en-IN">{ui("English")}</option><option value="hi-IN">हिन्दी</option>
            </select>
          </div>}
          {live.current && busy ? <div className="flex flex-wrap items-center justify-between gap-2">
            <span role="status">{phase==='Microphone access'||phase==='Connecting'?'':ui('Mic on · ')}{ui(busyLabel)}</span>
            {phase==='Speaking' && <Button variant="secondary" onClick={()=>{stopReply();setPhase('Listening');}}>{ui("Skip reply")}</Button>}
            <Button variant="danger" onClick={()=>{if(phase==='Connecting'&&!active.current)end();else cancel();}}>{ui("End voice chat")}</Button>
          </div> : <form className="flex items-center gap-2" onSubmit={e=>{e.preventDefault();submit(question.trim());}}>
            <input className={fieldInputClass+' min-w-0 flex-1 rounded-full'} aria-label={ui("Ask a question")} maxLength={600} placeholder={ui("Ask a question…")} autoComplete="off"
              value={question} onChange={e=>{setQuestion(e.target.value);setError('');}} disabled={!ready}/>
            {ready?<><button type="button" aria-label={ui("Record question")} disabled={!!question.trim()}
              className="grid size-11 shrink-0 place-items-center rounded-full bg-mint text-forest disabled:opacity-40"
              onClick={recordQuestion}><Mic size={19}/></button>
              <button className="grid size-11 shrink-0 place-items-center rounded-full bg-forest text-white disabled:opacity-40" type="submit" aria-label={ui("Send")} disabled={!question.trim()}><Send size={18}/></button></>:
              <>{phase==='Listening'&&!live.current&&<Button onClick={finishQuestion}>{ui("Stop")}</Button>}
              <Button variant="secondary" onClick={()=>{if(phase==='Connecting'&&!active.current)end();else cancel();}}>{ui("Interrupt")}</Button></>}
          </form>}
          {ready && recorded.current && <p className="mt-1 text-xs text-secondary">{ui("Review your recording before sending.")}{speech?ui(' The reply will play aloud.'):''}</p>}
          <details className="mt-2 text-xs text-secondary">
            <summary className="cursor-pointer">{ui("Privacy and voice")}</summary>
            <p className="mt-1">{ui("Sarvam processes questions and audio. Avoid sensitive details.")} {voice?ui('Voice chat streams your mic until you end it, minimize, or time out. Close to switch languages. Use Record question for a single editable recording.'):ui('Record a short question to transcribe and edit before sending.')} {ui("Closing clears this conversation.")}</p>
          </details>
        </div>}
      </div>
    </dialog>
  </>;
}
