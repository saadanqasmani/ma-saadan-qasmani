/*
 * All of the sound, made on the phone: a darbuka, a bass and a reed playing
 * an original tune in Hijaz, plus the effects. No audio files.
 */

const HIJAZ = [0, 1, 4, 5, 7, 8, 10, 12, 13, 16];
const TUNE = [4, 5, 4, 3, 2, 3, 2, 1, 0, -1, 0, 1, 2, 1, 2, -1, 7, 7, 6, 5, 4, 5, 6, 4, 5, 4, 3, 2, 1, 2, 0, -1];
const DRUM = "D.tkT.t.D.D.T.tk";

export type Sfx = "jump" | "slide" | "bowl" | "pick" | "bad" | "throw" | "incoming" | "crash" | "drink" | "smash" | "smoke" | "cat" | "shield" | "boost" | "splat" | "count" | "go" | "cooked" | "win";

export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private music: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private rumble: GainNode | null = null;
  private wobble: BiquadFilterNode | null = null;
  private step = 0;
  private next = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private tempo = 1;
  private playing = false;
  muted: boolean;

  constructor() {
    this.muted = localStorage.getItem("play:run-mute") === "1";
  }

  /** Phones only allow sound after a touch, so this is called on every one. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      this.ctx = ctx;
      const comp = ctx.createDynamicsCompressor();
      comp.connect(ctx.destination);
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.8;
      this.master.connect(comp);
      this.wobble = ctx.createBiquadFilter();
      this.wobble.type = "lowpass";
      this.wobble.frequency.value = 9000;
      this.wobble.connect(this.master);
      this.music = ctx.createGain();
      this.music.gain.value = 0.34;
      this.music.connect(this.wobble);
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i += 1) d[i] = Math.random() * 2 - 1;
      const r = ctx.createBufferSource();
      r.buffer = this.noise;
      r.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 95;
      this.rumble = ctx.createGain();
      this.rumble.gain.value = 0;
      r.connect(lp).connect(this.rumble).connect(this.master);
      r.start();
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  setMuted(m: boolean) {
    this.muted = m;
    localStorage.setItem("play:run-mute", m ? "1" : "0");
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.03);
  }

  start() {
    this.playing = true;
    this.timer ??= setInterval(() => this.schedule(), 60);
  }

  /** Called every frame: how close the pot is, how fast we are, how far gone. */
  mood(danger: number, tempo: number, high: boolean) {
    this.tempo = tempo;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.rumble?.gain.setTargetAtTime(danger * danger * 2.6, t, 0.1);
    this.wobble?.frequency.setTargetAtTime(high ? 700 + Math.sin(t * 4) * 450 : 9000, t, 0.12);
  }

  private schedule() {
    const { ctx } = this;
    if (!ctx || !this.playing || ctx.state !== "running" || document.hidden) return;
    if (this.next < ctx.currentTime) this.next = ctx.currentTime + 0.05;
    while (this.next < ctx.currentTime + 0.18) {
      const len = 60 / (122 * this.tempo) / 4;
      this.beat(this.step, this.next, len);
      this.next += len;
      this.step = (this.step + 1) % 128;
    }
  }

  private beat(s: number, t: number, len: number) {
    const d = DRUM[s % 16];
    if (d === "D") { this.tone("sine", 118, 52, t, 0.24, 0.95, this.music!); this.hiss(t, 0.02, 1200, 0.2, this.music!); }
    if (d === "T") this.hiss(t, 0.075, 2600, 0.75, this.music!);
    if (d === "t" || d === "k") this.hiss(t, 0.035, d === "t" ? 4200 : 3300, 0.34, this.music!);
    if (s % 4 === 2) this.hiss(t, 0.05, 9000, 0.16, this.music!);
    const bar = Math.floor(s / 32) % 4;
    const root = [146.83, 146.83, 196, 155.56][bar];
    if (s % 8 === 0 || s % 8 === 3 || s % 8 === 6) this.tone("sawtooth", root / 2, root / 2, t, len * 1.7, 0.3, this.music!, 420);
    if (s % 2 === 0) {
      const n = TUNE[(s / 2) % TUNE.length];
      if (n >= 0) {
        const f = 293.66 * 2 ** (HIJAZ[(n + (bar === 2 ? 2 : 0)) % HIJAZ.length] / 12);
        this.tone("sawtooth", f * 0.985, f, t, len * 1.9, 0.2, this.music!, 1900);
        this.tone("square", f * 2, f * 2, t, len * 0.9, 0.035, this.music!, 3400);
      }
    }
  }

  private tone(type: OscillatorType, f0: number, f1: number, t: number, len: number, vol: number, out: AudioNode, cut = 6000) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len * (type === "sine" ? 0.6 : 0.15));
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = cut;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(f).connect(g).connect(out);
    o.start(t);
    o.stop(t + len + 0.02);
  }

  private hiss(t: number, len: number, freq: number, vol: number, out: AudioNode, sweep = freq) {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.Q.value = 1.1;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(sweep, t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f).connect(g).connect(out);
    s.start(t, Math.random() * 0.4, len + 0.02);
  }

  play(name: Sfx) {
    const { ctx, master: m } = this;
    if (!ctx || !m || ctx.state !== "running") return;
    const t = ctx.currentTime;
    const T = (type: OscillatorType, a: number, b: number, at: number, len: number, v: number, cut?: number) => this.tone(type, a, b, t + at, len, v, m, cut);
    const H = (at: number, len: number, f: number, v: number, to?: number) => this.hiss(t + at, len, f, v, m, to);
    switch (name) {
      case "jump": T("sine", 260, 620, 0, 0.18, 0.3); break;
      case "slide": H(0, 0.28, 2400, 0.35, 500); break;
      case "bowl": T("triangle", 1180, 1180, 0, 0.09, 0.2); T("triangle", 1760, 1760, 0.045, 0.12, 0.18); break;
      case "pick": [523, 659, 784, 1046].forEach((f, i) => T("square", f, f, i * 0.05, 0.13, 0.12, 3000)); break;
      case "bad": T("sawtooth", 300, 90, 0, 0.45, 0.3, 1400); T("sawtooth", 290, 80, 0.06, 0.45, 0.24, 1400); break;
      case "throw": H(0, 0.3, 700, 0.6, 3600); break;
      case "incoming": T("square", 880, 880, 0, 0.09, 0.16); T("square", 880, 880, 0.15, 0.09, 0.16); T("square", 1175, 1175, 0.3, 0.13, 0.16); break;
      case "crash": H(0, 0.3, 500, 1.1, 120); T("sine", 160, 45, 0, 0.3, 0.8); break;
      case "smash": H(0, 0.32, 6200, 0.8, 3200); [2900, 3700, 4600].forEach((f, i) => T("triangle", f, f * 0.94, i * 0.03, 0.2, 0.09)); break;
      case "drink": for (let i = 0; i < 6; i += 1) T("sine", 190 + i * 14, 380 + i * 16, i * 0.34, 0.15, 0.42); T("sawtooth", 120, 62, 2.2, 0.38, 0.3, 700); break;
      case "smoke": H(0, 0.9, 900, 0.5, 260); H(0.9, 0.12, 700, 0.5, 400); break;
      case "cat": T("sawtooth", 520, 880, 0, 0.16, 0.2, 2400); T("sawtooth", 860, 430, 0.15, 0.36, 0.2, 2000); break;
      case "shield": [880, 1320, 1980].forEach((f, i) => T("sine", f, f, i * 0.04, 0.5, 0.16)); break;
      case "boost": T("sawtooth", 140, 760, 0, 0.5, 0.24, 2600); H(0, 0.5, 800, 0.4, 4200); break;
      case "splat": H(0, 0.2, 420, 1, 160); T("sine", 240, 70, 0, 0.22, 0.5); break;
      case "count": T("square", 440, 440, 0, 0.16, 0.18); break;
      case "go": T("square", 880, 880, 0, 0.5, 0.2); T("square", 1320, 1320, 0, 0.5, 0.12); break;
      case "cooked": T("sawtooth", 420, 48, 0, 1.1, 0.4, 1200); H(0.1, 1.2, 300, 1.2, 90); break;
      case "win": [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => { T("square", f, f, i * 0.12, 0.24, 0.16, 3600); T("triangle", f / 2, f / 2, i * 0.12, 0.24, 0.22); }); break;
    }
  }

  stop() {
    this.playing = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    void this.ctx?.close();
    this.ctx = null;
  }
}
