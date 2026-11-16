const MUTE_KEY = 'hl:muted';

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

/** Synthesized sound effects. Nothing is downloaded; the context starts on the first user gesture, as browsers require. */
class Sound {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private lastCoin = 0;
  muted = readMuted();

  constructor() {
    const unlock = () => {
      this.ensure();
      if (this.ctx?.state === 'suspended') void this.ctx.resume();
    };
    addEventListener('pointerdown', unlock, { capture: true });
    addEventListener('keydown', unlock, { capture: true });
  }

  setMuted(m: boolean) {
    this.muted = m;
    try {
      localStorage.setItem(MUTE_KEY, m ? '1' : '0');
    } catch {
      /* private mode */
    }
  }

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    this.ctx = new Ctor();
    this.out = this.ctx.createGain();
    this.out.gain.value = 0.55;
    const comp = this.ctx.createDynamicsCompressor();
    this.out.connect(comp).connect(this.ctx.destination);
    const len = Math.floor(this.ctx.sampleRate * 0.25);
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return this.ctx;
  }

  private live(): AudioContext | null {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  private tone(freq: number, dur: number, gain: number, at = 0, type: OscillatorType = 'sine', slideTo?: number) {
    const ctx = this.live();
    if (!ctx || !this.out) return;
    const t = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.out);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private hiss(dur: number, gain: number, freq: number, at = 0, type: BiquadFilterType = 'bandpass') {
    const ctx = this.live();
    if (!ctx || !this.out || !this.noise) return;
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.out);
    src.start(t, Math.random() * 0.1, dur + 0.02);
  }

  /** One die striking sand: a soft thud plus a wooden click, scaled by how hard it hit. */
  diceHit(strength: number) {
    const k = Math.max(0.15, Math.min(1, strength));
    this.tone(150 + Math.random() * 40, 0.09, 0.3 * k, 0, 'triangle', 80);
    this.hiss(0.035, 0.45 * k, 1800 + Math.random() * 1400);
    this.tone(420 + Math.random() * 260, 0.03, 0.08 * k, 0.004, 'triangle');
  }

  whoosh() {
    this.hiss(0.22, 0.12, 900, 0, 'bandpass');
  }

  coin() {
    const now = performance.now();
    if (now - this.lastCoin < 45) return;
    this.lastCoin = now;
    const f = 1850 * (1 + Math.random() * 0.08);
    this.tone(f, 0.16, 0.11);
    this.tone(f * 1.5, 0.1, 0.05, 0.01);
  }

  build() {
    this.tone(160, 0.22, 0.35, 0, 'triangle', 70);
    this.hiss(0.14, 0.3, 700, 0, 'lowpass');
  }

  landmark() {
    this.build();
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.35, 0.13, 0.12 + i * 0.08, 'triangle'));
  }

  turn() {
    this.tone(784, 0.28, 0.12, 0, 'sine');
    this.tone(1175, 0.4, 0.1, 0.11, 'sine');
  }

  win() {
    [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.5, 0.13, i * 0.11, 'triangle'));
    [523, 659, 784].forEach((f) => this.tone(f, 1.1, 0.08, 0.62, 'sine'));
  }

  error() {
    this.tone(240, 0.12, 0.12, 0, 'triangle', 180);
    this.tone(200, 0.16, 0.12, 0.1, 'triangle', 140);
  }

  launch() {
    const ctx = this.live();
    if (!ctx || !this.out || !this.noise) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 0.8;
    f.frequency.setValueAtTime(300, t);
    f.frequency.exponentialRampToValueAtTime(2600, t + 1.1);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    src.connect(f).connect(g).connect(this.out);
    src.start(t);
    src.stop(t + 1.5);
  }

  boom() {
    this.tone(110, 0.9, 0.6, 0, 'sine', 32);
    this.tone(70, 1.1, 0.45, 0.02, 'triangle', 28);
    this.hiss(0.9, 0.9, 500, 0, 'lowpass');
  }

  /** Semitone steps for a nudge streak, capped at an octave so mashing builds without getting shrill. */
  private semis(step: number) {
    return 2 ** (Math.min(Math.max(step, 0), 12) / 12);
  }

  /** The sender's press: a quick rising blip. */
  nudgeTap(step = 0) {
    const k = this.semis(step);
    this.tone(380 * k, 0.09, 0.07, 0, 'square', 760 * k);
    this.tone(1200 * k, 0.14, 0.11, 0.03, 'sine');
    this.hiss(0.04, 0.12, 2400, 0, 'highpass');
  }

  /** The nudged player's doorbell: a knock and a two-strike bell that climbs with the streak. */
  nudge(step = 0) {
    const k = this.semis(step);
    this.tone(150, 0.08, 0.3, 0, 'triangle', 90);
    this.hiss(0.05, 0.22, 900, 0, 'lowpass');
    for (const at of [0.02, 0.19]) {
      this.tone(1319 * k, 0.6, 0.16, at, 'sine');
      this.tone(3300 * k, 0.18, 0.04, at, 'sine');
      this.tone(660 * k, 0.45, 0.08, at, 'triangle');
    }
  }

  /** What everyone else hears: a faint ding. */
  nudgeFar(step = 0) {
    this.tone(1319 * this.semis(step), 0.3, 0.035, 0, 'sine');
  }

  click() {
    this.tone(1300, 0.035, 0.05, 0, 'sine', 900);
  }
}

export const sound = new Sound();
