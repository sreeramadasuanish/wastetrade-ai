import {capture} from './voiceService';

// The same 16 kHz mono PCM frames as Voice Agents, wrapped in a standard WAV for Saaras.
export async function startRecording(signal:AbortSignal, onLimit:()=>void) {
  const frames:ArrayBuffer[]=[];
  let bytes=0, audible=false;
  await capture(signal,frame=>{
    if(signal.aborted)return;
    if(bytes+frame.byteLength>30*32000){onLimit();return;}
    frames.push(frame);
    bytes+=frame.byteLength;
    if(!audible)audible=new Int16Array(frame).some(sample=>Math.abs(sample)>32);
  });
  return ()=>{
    if(!audible || bytes<8000)return;
    const header=new DataView(new ArrayBuffer(44));
    function label(at:number,value:string){
      for(let i=0;i<value.length;i++)header.setUint8(at+i,value.charCodeAt(i));
    }
    label(0,'RIFF');header.setUint32(4,bytes+36,true);label(8,'WAVEfmt ');
    header.setUint32(16,16,true);header.setUint16(20,1,true);header.setUint16(22,1,true);
    header.setUint32(24,16000,true);header.setUint32(28,32000,true);
    header.setUint16(32,2,true);header.setUint16(34,16,true);
    label(36,'data');header.setUint32(40,bytes,true);
    return new File([header,...frames],'recording.wav',{type:'audio/wav'});
  };
}
