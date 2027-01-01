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
