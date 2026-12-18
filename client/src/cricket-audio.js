// Browser audio starts only after the viewer presses Enable cricket sound.
export class CricketAudio {
 constructor(){this.ctx=null;this.buffers={};this.enabled=false;this.generation=0;this.nextAt=0}
 async enable(){const generation=++this.generation;const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)throw Error('Audio not supported by this browser');this.ctx ||= new Audio();await this.ctx.resume();if(generation!==this.generation)return;await Promise.all(['bid','sold'].map(async kind=>{if(this.buffers[kind])return;const r=await fetch(`/sounds/${kind}.wav`);if(!r.ok)throw Error('Sound unavailable');this.buffers[kind]=await this.ctx.decodeAudioData(await r.arrayBuffer())}));if(generation===this.generation)this.enabled=true}
 disable(){this.generation++;this.enabled=false;this.nextAt=0;this.ctx?.suspend().catch(()=>{})}
 play(kind){if(!this.enabled||this.ctx?.state!=='running'||!this.buffers[kind])return;const source=this.ctx.createBufferSource(),gain=this.ctx.createGain();source.buffer=this.buffers[kind];gain.gain.value=.65;source.connect(gain).connect(this.ctx.destination);const at=Math.max(this.ctx.currentTime,this.nextAt);if(at-this.ctx.currentTime>3)return;source.start(at);this.nextAt=at+source.buffer.duration+.08}
}
