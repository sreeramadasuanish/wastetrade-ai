// Match the Sarvam browser SDK's 30 ms mono LINEAR16 input at 16 kHz.
class VoiceCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame=new DataView(new ArrayBuffer(960));
    this.i=0;
  }
  process(inputs) {
    for (const sample of inputs[0]?.[0] ?? []) {
      const s=Math.max(-1,Math.min(1,sample));
      this.frame.setInt16(this.i,Math.round(s<0?s*32768:s*32767),true);
      this.i+=2;
      if(this.i===this.frame.byteLength) {
        this.port.postMessage(this.frame.buffer);
        this.i=0;
      }
    }
    return true;
  }
}
registerProcessor('voice-capture',VoiceCapture);
