// 轻量 WebAudio 音效（无需外部音频文件）

let ctx = null;
let master = null;
let musicGain = null;
let musicTimer = null;
let musicStep = 0;

export function initAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.55;
    master.connect(ctx.destination);
    // 背景音乐单独走一条总线，方便暂停时压低音量
    musicGain = ctx.createGain();
    musicGain.gain.value = 0.45;
    musicGain.connect(master);
  }
  if (ctx.state === 'suspended') ctx.resume();
}

// 缓慢的五声音阶循环，作为体育公园的背景音乐
const MUSIC_LEAD = [523.25, 659.25, 783.99, 659.25, 587.33, 440.0, 523.25, 587.33];
const MUSIC_BASS = [130.81, 130.81, 146.83, 146.83, 110.0, 110.0, 130.81, 130.81];

export function startMusic() {
  if (!ctx || musicTimer) return;
  musicTimer = setInterval(() => {
    if (!ctx || ctx.state !== 'running' || document.hidden) return;
    const lead = MUSIC_LEAD[musicStep % MUSIC_LEAD.length];
    const bass = MUSIC_BASS[musicStep % MUSIC_BASS.length];
    tone(lead, 0.42, { type: 'sine', gain: 0.05, dest: musicGain });
    if (musicStep % 2 === 0) tone(bass, 0.6, { type: 'triangle', gain: 0.05, dest: musicGain });
    musicStep += 1;
  }, 430);
}

export function stopMusic() {
  if (musicTimer) clearInterval(musicTimer);
  musicTimer = null;
}

/** 暂停/打开面板时压低音乐音量 */
export function setMusicDucked(ducked) {
  if (!musicGain || !ctx) return;
  musicGain.gain.setTargetAtTime(ducked ? 0.12 : 0.45, ctx.currentTime, 0.15);
}

let ambientSrc = null;

/** 环境底噪：低通噪声模拟远处人群与风，音量很低 */
export function startAmbient() {
  if (!ctx || ambientSrc) return;
  const len = Math.floor(ctx.sampleRate * 2);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i += 1) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    data[i] = last * 3.2;
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 480;
  const g = ctx.createGain();
  g.gain.value = 0.0001;
  src.connect(lp).connect(g).connect(master);
  src.start();
  g.gain.setTargetAtTime(0.05, ctx.currentTime, 1.2);
  ambientSrc = src;
}

function tone(freq, dur, opts = {}) {
  if (!ctx) return;
  const {
    type = 'sine', gain = 0.12, delay = 0, freqEnd = null, attack = 0.005, dest = master
  } = opts;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(dest || master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise(dur, opts = {}) {
  if (!ctx) return;
  const { gain = 0.1, delay = 0, freq = 1200, q = 1 } = opts;
  const t0 = ctx.currentTime + delay;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  filter.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(g).connect(master);
  src.start(t0);
  src.stop(t0 + dur);
}

export const sfx = {
  click() { tone(620, 0.06, { type: 'triangle', gain: 0.09 }); },
  hover() { tone(420, 0.04, { type: 'sine', gain: 0.04 }); },
  whoosh() { noise(0.28, { gain: 0.16, freq: 900, q: 0.8 }); },
  shoot() {
    sfx.whoosh();
    tone(180, 0.18, { type: 'sine', gain: 0.1, freqEnd: 90 });
  },
  score() {
    tone(660, 0.12, { type: 'triangle', gain: 0.14 });
    tone(880, 0.14, { type: 'triangle', gain: 0.12, delay: 0.08 });
    tone(1180, 0.24, { type: 'triangle', gain: 0.1, delay: 0.17 });
  },
  miss() {
    tone(240, 0.16, { type: 'sawtooth', gain: 0.07, freqEnd: 150 });
    noise(0.12, { gain: 0.08, freq: 500 });
  },
  /** 看台欢呼：白噪声浪潮 + 上扬音阶 */
  cheer() {
    noise(0.85, { gain: 0.06, freq: 720, q: 0.35 });
    noise(0.65, { gain: 0.05, freq: 1300, q: 0.5, delay: 0.14 });
    [523, 659, 784, 988].forEach((f, i) => {
      tone(f, 0.3, { type: 'triangle', gain: 0.045, delay: 0.08 + i * 0.07 });
    });
  },
  bounce() {
    tone(120, 0.09, { type: 'sine', gain: 0.1, freqEnd: 70 });
  },
  kick() {
    noise(0.1, { gain: 0.16, freq: 300, q: 0.6 });
    tone(90, 0.16, { type: 'sine', gain: 0.18, freqEnd: 50 });
  },
  whistle() {
    tone(1900, 0.28, { type: 'square', gain: 0.05 });
    tone(2300, 0.28, { type: 'square', gain: 0.03, delay: 0.02 });
  },
  step() {
    noise(0.045, { gain: 0.035, freq: 380 + Math.random() * 160, q: 0.7 });
  },
  levelup() {
    [523, 659, 784, 1046].forEach((f, i) => {
      tone(f, 0.2, { type: 'triangle', gain: 0.1, delay: i * 0.09 });
    });
  },
  quest() {
    [440, 554, 659, 880].forEach((f, i) => {
      tone(f, 0.55, { type: 'sine', gain: 0.075, delay: i * 0.13 });
    });
  },
  countdown(final) {
    tone(final ? 900 : 460, final ? 0.4 : 0.14, { type: 'square', gain: final ? 0.1 : 0.07 });
  },
  /** 完美击球：清脆的三连音 */
  perfectHit() {
    tone(1200, 0.08, { type: 'triangle', gain: 0.12 });
    tone(1800, 0.12, { type: 'triangle', gain: 0.1, delay: 0.04 });
    tone(2400, 0.16, { type: 'sine', gain: 0.08, delay: 0.08 });
  },
  /** 正常击球 */
  normalHit() {
    noise(0.22, { gain: 0.14, freq: 1000, q: 0.8 });
  },
  /** 勉强击球：闷响 */
  weakHit() {
    noise(0.18, { gain: 0.1, freq: 600, q: 0.6 });
    tone(200, 0.12, { type: 'sine', gain: 0.06, freqEnd: 120 });
  },
  /** 庆祝：短促的欢呼 */
  celebrate() {
    [660, 880, 1100].forEach((f, i) => {
      tone(f, 0.15, { type: 'triangle', gain: 0.08, delay: i * 0.06 });
    });
  }
};
