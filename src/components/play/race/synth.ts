import { Band, type Song } from "./band";

/* --- being allowed to make a noise --------------------------------------------------------- */

/** One for the whole visit. A new one for every round would need a new tap for every round, and somebody who is only watching never taps. */
let shared: AudioContext | null = null;
let spoken = false;

function context(): AudioContext | null {
  if (shared && shared.state !== "closed") return shared;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  shared = Ctor ? new Ctor() : null;
  return shared;
}
/** Suspended, or on an iPhone "interrupted", after a call or another app. */
function rouse() {
  if (shared && shared.state !== "running" && shared.state !== "closed") void shared.resume().catch(() => undefined);
}
/** Whether there would be anything to hear. */
export const audible = () => shared?.state === "running";

/**
 * Browsers only allow sound from a tap, and on a touch screen that is the
 * finger coming up, not going down. Listens to every tap on the page, in the
 * lobby too, so it is long settled by the time there is something to hear.
 */
export function hearTaps() {
  const tap = () => {
    context();
    rouse();
    if (spoken || typeof speechSynthesis === "undefined") return;
    // Voices need a permission of their own: one word of nothing.
    spoken = true;
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    speechSynthesis.speak(u);
  };
  const back = () => { if (!document.hidden) rouse(); };
  const on = ["pointerup", "touchend", "click", "keydown"] as const;
  for (const k of on) window.addEventListener(k, tap, { capture: true, passive: true });
  document.addEventListener("visibilitychange", back);
  return () => {
    for (const k of on) window.removeEventListener(k, tap, { capture: true });
    document.removeEventListener("visibilitychange", back);
  };
}

/*
 * The instrument both games play on. Nothing is a file: tones, noise, a
 * throat that can grunt, a drum, a crowd, a little room to ring in.
 */
export class Synth {
  protected ac: AudioContext | null = null;
  protected out!: GainNode;
  private end: AudioNode | null = null;
  private room!: ConvolverNode;
  private noise!: AudioBuffer;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** What they play, if anything. */
  protected song: Song | null = null;
  protected band: Band | null = null;
  protected level = 0.5;
  muted = false;

  /** Gets everything ready to play. Silent until there has been a tap: see `hearTaps`. */
  wake() {
    if (this.ac) {
      rouse();
      return;
    }
    const ac = context();
    if (!ac) return;
    rouse();
    this.ac = ac;
    this.out = ac.createGain();
    this.out.gain.value = this.muted ? 0 : this.level;
    const comp = ac.createDynamicsCompressor();
    this.out.connect(comp).connect(ac.destination);
    this.end = comp;
    this.noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i += 1) d[i] = Math.random() * 2 - 1;
    // A stone courtyard: noise that dies away.
    const ir = ac.createBuffer(2, Math.floor(ac.sampleRate * 1.1), ac.sampleRate);
    for (const ch of [0, 1]) {
      const q = ir.getChannelData(ch);
      for (let i = 0; i < q.length; i += 1) q[i] = (Math.random() * 2 - 1) * (1 - i / q.length) ** 3.2;
    }
    this.room = ac.createConvolver();
    this.room.buffer = ir;
    const wet = ac.createGain();
    wet.gain.value = 0.22;
    this.room.connect(wet).connect(this.out);
    if (this.song) this.band = new Band(ac, this.out, this.song, 0.85);
    this.timer = setInterval(() => this.music(), 60);
  }
  mute(on: boolean) {
    this.muted = on;
    if (this.ac) this.out.gain.setTargetAtTime(on ? 0 : this.level, this.ac.currentTime, 0.05);
  }
  stop() {
    if (this.timer) clearInterval(this.timer);
    // Unplugged rather than closed: whatever was still to come is not heard, and the next one may use it.
    if (this.ac) { this.out.disconnect(); this.end?.disconnect(); }
    this.ac = null;
    this.band = null;
  }
  protected get live() {
    return this.ac?.state === "running";
  }
  protected get now() {
    return this.ac!.currentTime;
  }
  /** Overridden: tells the band how it is going, several times a second. */
  protected music() {}

  private through(g: GainNode, wet: boolean) {
    g.connect(this.out);
    if (wet) g.connect(this.room);
  }

  protected tone(f0: number, f1: number, len: number, vol: number, type: OscillatorType = "sine", at = 0, wet = false) {
    const ac = this.ac!;
    const t = Math.max(ac.currentTime, at || ac.currentTime);
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g);
    this.through(g, wet);
    o.start(t);
    o.stop(t + len + 0.03);
  }
  protected hiss(freq: number, len: number, vol: number, at = 0, to = freq, type: BiquadFilterType = "bandpass", wet = false) {
    const ac = this.ac!;
    const t = Math.max(ac.currentTime, at || ac.currentTime);
    const s = ac.createBufferSource();
    s.buffer = this.noise;
    s.loop = len > 0.95;
    const f = ac.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(to, t + len);
    const g = ac.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f).connect(g);
    this.through(g, wet);
    s.start(t, Math.random() * 0.4);
    s.stop(t + len);
  }

  /**
   * A throat: a buzz through three resonances. `vowel` runs from one mouth
   * shape to another, so "hah", "oof" and "yeow" are all the same machine.
   */
  protected voice(hz: number, to: number, len: number, vol: number, vowel: [Vowel, Vowel], at = 0, rough = 0) {
    const ac = this.ac!;
    const t = Math.max(ac.currentTime, at || ac.currentTime);
    const o = ac.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(hz, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(40, to), t + len);
    const lfo = ac.createOscillator();
    const deep = ac.createGain();
    lfo.frequency.value = rough ? 34 : 5.5;
    deep.gain.value = hz * (rough || 0.015);
    lfo.connect(deep).connect(o.frequency);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.03, len * 0.2));
    g.gain.setValueAtTime(vol * 0.8, t + len * 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    // Smaller people, smaller mouths.
    const size = hz > 220 ? 1.17 : 1;
    [0, 1, 2].forEach((i) => {
      const f = ac.createBiquadFilter();
      f.type = "bandpass";
      f.Q.value = [6, 9, 11][i];
      f.frequency.setValueAtTime(MOUTH[vowel[0]][i] * size, t);
      f.frequency.linearRampToValueAtTime(MOUTH[vowel[1]][i] * size, t + len);
      const k = ac.createGain();
      k.gain.value = [1, 0.55, 0.25][i] * 2.6;
      o.connect(f).connect(k).connect(g);
    });
    this.through(g, true);
    // Breath, before and through.
    this.hiss(1700, Math.min(0.12, len), vol * 0.25, t, 900);
    o.start(t); lfo.start(t);
    o.stop(t + len + 0.03); lfo.stop(t + len + 0.03);
  }

  /** Struck metal: partials that do not quite agree. */
  protected bell(hz: number, len: number, vol: number, at = 0) {
    [1, 2.01, 2.76, 4.07, 5.4].forEach((k, i) => this.tone(hz * k, hz * k * 0.999, len / (1 + i * 0.5), vol / (1 + i * 0.9), "sine", at, true));
  }
  /** A pluck of the saz: a note and its shadow, snapped. */
  protected pluck(hz: number, len: number, vol: number, at = 0) {
    this.tone(hz * 1.01, hz, len, vol, "sawtooth", at, true);
    this.tone(hz * 2.003, hz * 2, len * 0.5, vol * 0.35, "square", at);
    this.hiss(3200, 0.02, vol * 0.8, at);
  }
  protected notes(list: number[], root: number, gap: number, len: number, vol: number, type: OscillatorType = "triangle", at = 0) {
    list.forEach((n, i) => { const f = root * 2 ** (n / 12); this.tone(f, f, len, vol, type, (at || this.now) + i * gap, true); });
  }
}

export type Vowel = "a" | "o" | "u" | "e" | "i";
const MOUTH: Record<Vowel, [number, number, number]> = { a: [780, 1250, 2600], o: [480, 850, 2500], u: [330, 750, 2350], e: [530, 1850, 2600], i: [310, 2250, 3000] };
