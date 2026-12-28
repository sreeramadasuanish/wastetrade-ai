import {apiClient, API_BASE_URL} from './api';
import type {DraftResponse} from '../types/ai';

export interface Answer {
  message:string;
  cards:{text:string;path:string}[];
  draft?:DraftResponse;
}

const sessions='/api/v1/ai/voice/sessions';
export async function createSession(language:string) {
  const {data}=await apiClient.post<{id:string;ticket:string;expires:string}>(sessions,{language},{timeout:10000});
  return data;
}
export function connect(ticket:string) {
  const url=new URL(API_BASE_URL+'/api/v1/ai/voice/stream',location.origin);
  if(url.protocol==='http:' && !['localhost','127.0.0.1'].includes(url.hostname)) throw Error();
  url.protocol=url.protocol==='https:'?'wss:':'ws:';
  const socket=new WebSocket(url,['wt.voice',ticket]);
  socket.binaryType='arraybuffer';
  return socket;
}
export function revoke(id:string) {
  void apiClient.delete(sessions+'/'+id).catch(()=>{ /* Closed sockets also revoke sessions. */ });
}
export function destination(path:string) {
  return /^\/(marketplace|listings|requirements|matches|offers|deals|profile|dashboard)(\/[0-9a-f-]{36})?(\?[a-zA-Z0-9_=&.-]+)?$/.test(path);
}
export async function capture(signal:AbortSignal,send:(data:ArrayBuffer)=>void) {
  const audio=new AudioContext({sampleRate:16000});
  let stream:MediaStream|undefined;
  const stop=()=>{
    stream?.getTracks().forEach(t=>t.stop());
    if(audio.state!=='closed')void audio.close();
  };
  signal.addEventListener('abort',stop,{once:true});
  try {
    await audio.resume();
    if(signal.aborted)return;
    stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true}});
    if(signal.aborted){stop();return;}
    await audio.audioWorklet.addModule('/voice-capture.js');
    if(signal.aborted)return;
    const processor=new AudioWorkletNode(audio,'voice-capture');
    processor.port.onmessage=e=>{if(!signal.aborted)send(e.data);};
    audio.createMediaStreamSource(stream).connect(processor);
    processor.connect(audio.destination);
  } catch(error){stop();throw error;}
}
