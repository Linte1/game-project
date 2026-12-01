// 全部音效由 WebAudio 现场合成，不依赖任何音频素材文件
export class SFX {
  constructor(){
    this.ctx=null;
    this.master=null;
    this.ok=true;
    this.ambientGain=null;
    this._lastStep=0;
  }

  // 必须在用户手势（点击开始游戏等）里调用，浏览器才允许出声
  init(){
    if(!this.ok) return;
    if(this.ctx){
      if(this.ctx.state==='suspended') this.ctx.resume();
      return;
    }
    const AC=window.AudioContext||window.webkitAudioContext;
    if(!AC){ this.ok=false; return; }
    try{
      this.ctx=new AC();
      this.master=this.ctx.createGain();
      this.master.gain.value=0.3;
      this.master.connect(this.ctx.destination);
      this._buildAmbient();
    }catch(e){ this.ok=false; }
  }
  get t(){ return this.ctx?this.ctx.currentTime:0; }

  // ---- 基础发声器 ----
  _tone(freq,dur,{type='sine',gain=0.2,slide=null,attack=0.005}={}){
    if(!this.ok||!this.ctx) return;
    const t=this.t;
    const o=this.ctx.createOscillator(), g=this.ctx.createGain();
    o.type=type;
    o.frequency.setValueAtTime(freq,t);
    if(slide) o.frequency.exponentialRampToValueAtTime(Math.max(25,slide), t+dur);
    g.gain.setValueAtTime(0.0001,t);
    g.gain.exponentialRampToValueAtTime(gain,t+attack);
    g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t+dur+0.02);
  }
  _noise(dur,{freq=1200,gain=0.2,type='lowpass'}={}){
    if(!this.ok||!this.ctx) return;
    const sr=this.ctx.sampleRate;
    const n=Math.max(1,Math.floor(sr*dur));
    const buf=this.ctx.createBuffer(1,n,sr);
    const d=buf.getChannelData(0);
    for(let i=0;i<n;i++) d[i]=Math.random()*2-1;
    const src=this.ctx.createBufferSource(); src.buffer=buf;
    const f=this.ctx.createBiquadFilter(); f.type=type; f.frequency.value=freq;
    const g=this.ctx.createGain();
    const t=this.t;
    g.gain.setValueAtTime(gain,t);
    g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t); src.stop(t+dur+0.02);
  }

  // ---- 具体音效 ----
  step(){ // 脚步（限频，避免每帧刷爆）
    const now=performance.now();
    if(now-this._lastStep<190) return;
    this._lastStep=now;
    this._noise(0.07,{freq:700,gain:0.07});
  }
  chop(){ this._noise(0.15,{freq:450,gain:0.28}); this._tone(130,0.13,{type:'triangle',gain:0.18,slide:60}); }
  mine(){ this._noise(0.1,{freq:2600,gain:0.2,type:'bandpass'}); this._tone(210,0.1,{type:'square',gain:0.1,slide:90}); }
  gather(){ this._noise(0.12,{freq:1800,gain:0.14,type:'highpass'}); }
  pickup(){ this._tone(660,0.08,{type:'sine',gain:0.16}); setTimeout(()=>this._tone(990,0.12,{type:'sine',gain:0.16}),55); }
  drop(){ this._tone(420,0.13,{type:'sine',gain:0.14,slide:150}); }
  hit(){ this._noise(0.09,{freq:1500,gain:0.28}); this._tone(170,0.13,{type:'sawtooth',gain:0.13,slide:70}); }
  hurt(){ this._tone(230,0.3,{type:'sawtooth',gain:0.2,slide:75}); }
  eat(){ this._noise(0.09,{freq:600,gain:0.16}); }
  ui(){ this._tone(880,0.045,{type:'sine',gain:0.09}); }
  animal(){ const f=560+Math.random()*420; this._tone(f,0.14,{type:'sine',gain:0.1,slide:f*0.7}); }
  craft(){ [523,659,784].forEach((f,i)=>setTimeout(()=>this._tone(f,0.16,{type:'triangle',gain:0.15}),i*90)); }
  quest(){ [784,988,1175].forEach((f,i)=>setTimeout(()=>this._tone(f,0.2,{type:'sine',gain:0.13}),i*110)); }
  sleep(){ this._tone(520,0.5,{type:'sine',gain:0.1,slide:260}); }

  // ---- 环境音（风声底噪 + 夜间虫鸣），音量由 setAmbient 控制 ----
  _buildAmbient(){
    const sr=this.ctx.sampleRate;
    // 风：布朗噪声循环
    const n=sr*2;
    const buf=this.ctx.createBuffer(1,n,sr);
    const d=buf.getChannelData(0);
    let last=0;
    for(let i=0;i<n;i++){ last=(last+(Math.random()*2-1)*0.02)*0.985; d[i]=last*3.2; }
    const src=this.ctx.createBufferSource(); src.buffer=buf; src.loop=true;
    const lp=this.ctx.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=480;
    this.ambientGain=this.ctx.createGain(); this.ambientGain.gain.value=0;
    src.connect(lp); lp.connect(this.ambientGain); this.ambientGain.connect(this.master);
    src.start();
    // 虫鸣：高频微颤
    const chirp=this.ctx.createOscillator(); chirp.type='sine'; chirp.frequency.value=4200;
    const lfo=this.ctx.createOscillator(); lfo.type='sine'; lfo.frequency.value=5.5;
    const lfoGain=this.ctx.createGain(); lfoGain.gain.value=0.02;
    const cg=this.ctx.createGain(); cg.gain.value=0.0001;
    lfo.connect(lfoGain); lfoGain.connect(cg.gain);
    chirp.connect(cg); cg.connect(this.ambientGain);
    chirp.start(); lfo.start();
  }
  // v: 0..1（夜间越深越大）
  setAmbient(v){
    if(this.ambientGain) this.ambientGain.gain.setTargetAtTime(Math.max(0,Math.min(1,v))*0.16, this.t, 0.4);
  }
}
