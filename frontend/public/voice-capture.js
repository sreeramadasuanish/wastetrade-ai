// The context resamples to 16 kHz. Send 32 ms of mono little-endian PCM per frame.
class VoiceCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame=new Int16Array(512);
    this.i=0;
  }
  process(inputs) {
    for (const sample of inputs[0]?.[0] ?? []) {
      this.frame[this.i++]=Math.round(Math.max(-1,Math.min(1,sample))*32767);
      if(this.i===this.frame.length) {
        this.port.postMessage(this.frame.buffer);
        this.i=0;
      }
    }
    return true;
  }
}
registerProcessor('voice-capture',VoiceCapture);
