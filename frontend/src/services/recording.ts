async function capture(signal:AbortSignal,send:(data:ArrayBuffer)=>void) {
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

// Wrap 16 kHz mono samples in a WAV for recorded questions, dictation and notes.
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
