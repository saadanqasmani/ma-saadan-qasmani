import { ATTACKS, superOf, type DropId } from "@/lib/play/fight/rules";
import { Synth, type Vowel } from "../race/synth";
import type { Engine, Fighter, FightEvent } from "./engine";

/*
 * A fight you could follow with your eyes shut: every swing, slap, step and
 * complaint, a band that plays harder as the bars run down, a tune for each
 * of them to walk in to, and voices.
 */

/** Hijaz, as semitones. */
const H = [0, 1, 4, 5, 7, 8, 10, 12, 13, 16, 17, 19];
const TUNE = [
  [0, -1, 2, 3, 4, -1, 3, 2, 1, -1, 2, 1, 0, -1, -1, -1],
  [4, -1, 5, 4, 3, 4, 2, -1, 3, -1, 2, 1, 2, -1, -1, -1],
  [7, -1, 7, 6, 5, -1, 4, 5, 4, 3, 2, 3, 4, -1, -1, -1],
  [7, 6, 5, 4, 5, 4, 3, 2, 3, 2, 1, 2, 1, 0, 0, -1],
];
/** What the band plays while they walk in: notes, seconds between them, and on what. */
const ENTER: Record<string, { root: number; gap: number; n: number[]; on: "pluck" | "bell" | OscillatorType; drum: number }> = {
  lilichka: { root: 440, gap: 0.21, n: [0, 4, 7, 11, 12, 11, 7, 4, 5, 9, 12, 16], on: "triangle", drum: 0.42 },
  jakho: { root: 55, gap: 0.42, n: [0, 0, 1, 0, 3, 1, 0], on: "sawtooth", drum: 0.84 },
  pleeboo: { root: 110, gap: 0.2, n: [0, 0, 3, 5, 0, 0, 6, 5, 3, 0, 3, 0], on: "square", drum: 0.4 },
  nada: { root: 523, gap: 0.13, n: [0, 4, 7, 12, 9, 7, 4, 7, 12, 16, 14, 12, 7, 9, 11, 12, 16, 19], on: "triangle", drum: 0.26 },
  time: { root: 330, gap: 0.25, n: [0, -5, 0, -5, 0, -5, 3, 2, 0, -5, 0], on: "bell", drum: 0.5 },
  moses: { root: 196, gap: 0.23, n: [0, 1, 4, 5, 4, 1, 0, 1, 4, 7, 5, 4], on: "pluck", drum: 0.46 },
  assel: { root: 392, gap: 0.19, n: [0, 2, 4, 7, 9, 7, 4, 7, 9, 12, 9, 7, 12], on: "pluck", drum: 0.38 },
  mujahid: { root: 82.4, gap: 0.46, n: [0, 6, 5, 1, 0, 6], on: "sawtooth", drum: 0.92 },
  saddy: { root: 262, gap: 0.22, n: [0, 7, 4, 7, 5, 9, 7, 5, 4, 2, 0, 7], on: "pluck", drum: 0.44 },
  aasiya: { root: 294, gap: 0.17, n: [0, 1, 4, 5, 7, 5, 4, 5, 7, 8, 7, 5, 4, 1, 0], on: "pluck", drum: 0.34 },
};

type Cue = [number, (s: Sound) => void];

export class Sound extends Synth {
  private lastStep = 0;
  private cue = 0;
  private scene: unknown = null;
  private voices: SpeechSynthesisVoice[] = [];

  constructor(private g: Engine) {
    super();
    if (typeof speechSynthesis !== "undefined") {
      const get = () => { this.voices = speechSynthesis.getVoices(); };
      get();
      speechSynthesis.addEventListener?.("voiceschanged", get);
      this.quit = () => { speechSynthesis.removeEventListener?.("voiceschanged", get); speechSynthesis.cancel(); };
    }
  }
  private quit: () => void = () => undefined;
  stop() {
    this.quit();
    super.stop();
  }
  mute(on: boolean) {
    super.mute(on);
    if (on && typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
  }

  /* --- the band ------------------------------------------------------------------------------- */

  protected music() {
    if (!this.live) return;
    if (this.next < this.now - 0.5) this.next = this.now;
    const g = this.g;
    const low = Math.min(g.f[0].hp, g.f[1].hp);
    // 0 easy, 1 worried, 2 somebody is about to lose.
    const heat = g.stage !== "fight" ? 0 : low < 28 || g.clock < 15 ? 2 : low < 60 ? 1 : 0;
    const beat = 60 / (g.stage === "fight" ? 122 + heat * 13 : 104) / 4;
    const quiet = g.special || g.stage === "over" || g.stage === "enter" || g.stage === "done";
    while (this.next < this.now + 0.18) {
      const i = this.step % 16;
      const bar = Math.floor(this.step / 16);
      const at = this.next;
      if (!quiet) {
        // The darbuka: dum, tek-a-tek, dum, tek.
        if (i === 0 || i === 8 || (heat && i === 6) || (heat > 1 && i === 14)) { this.tone(125, 44, 0.24, 0.55, "sine", at); this.hiss(180, 0.05, 0.3, at, 90, "lowpass"); }
        if ([3, 4, 10, 12].includes(i) || (heat && i === 15)) this.hiss(2500, 0.05, 0.24, at, 3400);
        if (i % 2 === 0 || heat > 1) this.hiss(8200, 0.022, i % 4 === 2 ? 0.1 : 0.05, at);
        if (heat && (i === 4 || i === 12)) this.hiss(1500, 0.11, 0.22, at, 1000, "bandpass", true);
        const root = [98, 98, 87.3, 103.8][Math.floor(bar / 2) % 4];
        if (i % 4 === 0 || i === 6 || i === 11) this.tone(root / 2, root / 2, 0.17, 0.27, "triangle", at);
        if (heat && i % 2 === 0) this.tone(root, root * 0.997, 0.1, 0.055, "sawtooth", at);
        if (g.stage === "fight") {
          const n = TUNE[(bar + (heat > 1 ? 2 : 0)) % 4][i];
          if (n >= 0 && bar % 8 !== 7) {
            const f = 196 * 2 ** (H[n] / 12);
            this.pluck(f, 0.2, 0.075, at);
            if (heat) this.tone(f * 2, f * 1.99, 0.16, 0.03, "square", at);
            if (heat > 1) this.tone(f * 1.5, f * 1.498, 0.14, 0.035, "sawtooth", at);
          }
        }
      } else if (g.special && i % 4 === 0) this.tone(58, 40, 0.3, 0.3, "sine", at);
      this.step += 1;
      this.next += beat;
    }
  }

  /** Follows whichever special is on, second by second. */
  tick() {
    if (!this.live) return;
    const s = this.g.special;
    if (!s) { this.scene = null; return; }
    if (this.scene !== s) { this.scene = s; this.cue = 0; }
    const cues = SCENES[s.id] ?? [];
    while (this.cue < cues.length && s.t >= cues[this.cue][0]) { cues[this.cue][1](this); this.cue += 1; }
  }

  /* --- parts ---------------------------------------------------------------------------------------- */

  thud(k = 1) { this.tone(150 * (0.9 + Math.random() * 0.2), 42, 0.16 * k, 0.75 * Math.min(1.2, k)); this.hiss(1100, 0.07, 0.65 * k, 0, 260, "lowpass", true); this.hiss(3600, 0.03, 0.35 * k); }
  boom(k = 1) { this.tone(105, 26, 0.75 * k, 0.9); this.hiss(700, 0.6 * k, 0.8, 0, 60, "lowpass", true); }
  clack(at = 0) { this.hiss(2800, 0.045, 0.5, at, 1500, "bandpass", true); this.tone(900, 420, 0.05, 0.2, "square", at); }
  crowd(k: number, len = 1.4) {
    // Three bands of murmur, and a few throats on top.
    this.hiss(500, len, 0.3 * k, 0, 700, "bandpass", true); this.hiss(1100, len * 0.9, 0.24 * k, 0, 1500, "bandpass", true); this.hiss(2300, len * 0.7, 0.1 * k, 0, 2700);
    for (let i = 0; i < Math.round(3 * k + 1); i += 1) { const f = 170 + Math.random() * 240; this.voice(f, f * (1.1 + Math.random() * 0.3), 0.4 + Math.random() * 0.5, 0.035 * k, ["o", "a"], this.now + Math.random() * 0.25); }
  }
  grunt(f: Fighter, kind: "go" | "big" | "hurt" | "ow" | "ko") {
    const h = f.kit.throat * (0.93 + Math.random() * 0.14);
    const v: Record<typeof kind, [number, number, number, [Vowel, Vowel], number]> = {
      go: [h, h * 1.12, 0.13, ["a", "e"], 0.2], big: [h * 0.95, h * 1.4, 0.32, ["o", "a"], 0.3], hurt: [h * 1.15, h * 0.8, 0.17, ["u", "o"], 0.26], ow: [h * 1.4, h * 0.75, 0.36, ["a", "u"], 0.32], ko: [h * 1.5, h * 0.55, 1.1, ["a", "o"], 0.36],
    };
    const [a, b, len, vowel, vol] = v[kind];
    this.voice(a, b, len, vol, vowel, 0, kind === "big" ? 0.05 : 0);
  }
  /** Lips, flapping: a buzz whose every flap is a little different, with air in it. */
  fart(len: number, vol: number, hz: number) {
    let at = 0;
    let i = 0;
    while (at < len) {
      const k = at / len;
      const pitch = hz * (1 + 0.35 * Math.sin(k * 7 + hz) - 0.3 * k) * (0.92 + Math.random() * 0.16);
      const gap = Math.max(0.022, 2.4 / pitch) * (0.8 + Math.random() * 0.5);
      this.t(pitch * 1.5, pitch * 0.75, gap * 1.15, 0.42 * vol * (1 - k * 0.5), "sawtooth", at);
      if (i % 2 === 0) this.n(pitch * 5, gap, 0.22 * vol, pitch * 3, "bandpass", at);
      at += gap;
      i += 1;
    }
  }
  whoosh(heavy: boolean) { this.hiss(heavy ? 420 : 800, heavy ? 0.26 : 0.15, heavy ? 0.4 : 0.26, 0, heavy ? 1900 : 3000); }
  run(n: number[], root: number, gap: number, len: number, vol: number, type: OscillatorType = "triangle") { this.notes(n, root, gap, len, vol, type); }
  t(f0: number, f1: number, len: number, vol: number, type: OscillatorType = "sine", after = 0) { this.tone(f0, f1, len, vol, type, this.now + after, true); }
  n(f: number, len: number, vol: number, to = f, type: BiquadFilterType = "bandpass", after = 0) { this.hiss(f, len, vol, this.now + after, to, type, true); }
  ding(hz: number, len: number, vol: number, after = 0) { this.bell(hz, len, vol, this.now + after); }
  mouth(hz: number, to: number, len: number, vol: number, v: [Vowel, Vowel], after = 0, rough = 0) { this.voice(hz, to, len, vol, v, this.now + after, rough); }

  /** Reads a line aloud in the browser's own voice; mumbles it if there is none. */
  private speak(text: string, v: { pitch: number; rate: number; lang?: string }, hz: number) {
    if (this.muted) return;
    if (typeof speechSynthesis !== "undefined" && this.voices.length) {
      const lang = v.lang ?? "en";
      const has = this.voices.filter((q) => q.lang.toLowerCase().startsWith(lang.slice(0, 2)));
      if (has.length) {
        const u = new SpeechSynthesisUtterance(text);
        // The lower ones get a lower voice to start from, when the phone has a choice.
        const deep = has.filter((q) => /male|daniel|fred|alex|arthur|aaron|rishi/i.test(q.name) && !/female/i.test(q.name));
        const light = has.filter((q) => /female|samantha|karen|moira|tessa|zira|ting|mei/i.test(q.name));
        u.voice = (hz < 200 ? deep[0] : light[0]) ?? has[0];
        u.lang = u.voice.lang;
        u.pitch = v.pitch; u.rate = v.rate; u.volume = 1;
        if (speechSynthesis.speaking && speechSynthesis.pending) speechSynthesis.cancel();
        speechSynthesis.speak(u);
        return;
      }
    }
    // One syllable for every couple of letters, up and down like a sentence.
    const beats = Math.min(16, Math.max(1, Math.round(text.length / 3.4)));
    const vowels: Vowel[] = ["a", "e", "o", "i", "u"];
    for (let i = 0; i < beats; i += 1) {
      const f = hz * (1 + 0.16 * Math.sin(i * 1.9) - (i / beats) * 0.12);
      this.voice(f, f * (i === beats - 1 && text.endsWith("?") ? 1.35 : 0.96), 0.11, 0.13, [vowels[(text.charCodeAt(i * 2 % text.length) + i) % 5], vowels[(text.charCodeAt(i % text.length) + i * 3) % 5]], this.now + (i * 0.125) / v.rate);
    }
  }
  private call(text: string) {
    this.speak(text, { pitch: 0.6, rate: 1 }, 105);
  }

  /* --- what just happened ------------------------------------------------------------------------------ */

  private picked(k: DropId) {
    if (k === "biryani") { this.n(5200, 0.5, 0.2, 2400); this.run([0, 4, 7, 12], 440, 0.06, 0.2, 0.18); }
    if (k === "chai") { this.ding(2100, 0.5, 0.16); this.ding(2500, 0.4, 0.12, 0.09); this.t(300, 520, 0.3, 0.2, "sine", 0.15); }
    if (k === "mirchi") { this.n(900, 0.7, 0.4, 5200); this.t(160, 1300, 0.55, 0.22, "sawtooth"); }
    if (k === "nazar") this.run([0, 7, 12, 19], 784, 0.055, 0.5, 0.13, "sine");
  }

  play(e: FightEvent) {
    if (!this.live) return;
    switch (e.e) {
      case "enter": {
        const m = ENTER[e.who.look] ?? ENTER.saddy;
        const t = this.now;
        m.n.forEach((n, i) => {
          const f = m.root * 2 ** (n / 12), at = t + 0.1 + i * m.gap;
          if (m.on === "pluck") this.pluck(f, 0.3, 0.15, at);
          else if (m.on === "bell") this.bell(f, 0.5, 0.16, at);
          else { this.tone(f, f, m.gap * 1.7, m.root < 120 ? 0.26 : 0.13, m.on, at, true); if (m.root < 120) this.tone(f * 1.5, f * 1.5, m.gap * 1.5, 0.08, m.on, at); }
        });
        for (let q = 0; q * m.drum < 2.6; q += 1) { this.tone(130, 45, 0.22, 0.5, "sine", t + 0.1 + q * m.drum); this.hiss(2400, 0.05, 0.2, t + 0.1 + (q + 0.5) * m.drum); }
        return this.crowd(0.7, 1.8);
      }
      case "say": return this.speak(e.text, e.who.kit.voice, e.who.kit.throat);
      case "round": this.ding(620, 1.4, 0.3); return this.call(e.last ? "Final round!" : `Round ${e.n}`);
      case "fight": this.ding(780, 1.6, 0.34); this.ding(780, 1.4, 0.3, 0.16); this.crowd(0.9); return this.call("Fight!");
      case "tick": return this.t(e.n <= 3 ? 990 : 740, e.n <= 3 ? 990 : 740, 0.08, 0.2, "square");
      case "timeup": this.ding(520, 2, 0.34); this.crowd(0.8); return this.call("Time!");
      case "perfect": return this.run([0, 4, 7, 11, 12, 16, 19], 523, 0.07, 0.4, 0.14);
      case "ko": this.boom(1.3); this.thud(1.3); this.grunt(e.who, "ko"); this.crowd(1.8, 2.6); return this.call("K, O!");
      case "win": this.notes([0, 4, 5, 7, 8, 7, 12], 294, 0.13, 0.4, 0.17, "sawtooth"); this.notes([0, 0, 0, 0], 73.5, 0.26, 0.3, 0.3, "triangle"); return this.crowd(1.4, 2.4);
      case "swing": {
        const heavy = Boolean(ATTACKS[e.a].heavy);
        this.whoosh(heavy);
        if (e.a === "sig") { this.t(220, 880, 0.24, 0.12, "sawtooth"); return this.grunt(e.who, "big"); }
        // Not on every jab: people breathe.
        if (heavy || Math.random() < 0.6) this.grunt(e.who, heavy ? "big" : "go");
        return;
      }
      case "hit": {
        const at = ATTACKS[e.a];
        if (e.saved) return this.run([12, 7, 12, 19], 784, 0.04, 0.4, 0.14, "sine");
        if (e.blocked) { this.clack(); return this.t(240, 150, 0.1, 0.25); }
        this.thud(at.heavy ? 1.25 : 0.8);
        if (e.a === "p1" || e.a === "p2") this.n(1900, 0.05, 0.4, 900);
        if (e.a === "low") this.n(500, 0.18, 0.4, 200);
        if (at.fells) { this.boom(0.5); this.crowd(0.7); }
        return this.grunt(e.who, at.heavy ? "ow" : "hurt");
      }
      case "beat":
        if (e.soft) { this.run([3, 0, -5], 294, 0.16, 0.7, 0.14, "sine"); return this.grunt(e.who, "hurt"); }
        this.thud(e.last ? 1.4 : 0.95);
        if (e.last) { this.boom(1); this.crowd(1.3, 2); }
        return this.grunt(e.who, e.last ? "ow" : "hurt");
      case "jump": this.t(210, 480, 0.16, 0.14, "triangle"); return this.n(700, 0.12, 0.2, 1800);
      case "land": this.t(110, 55, 0.09, 0.32); return this.n(420, 0.09, 0.3, 160, "lowpass");
      case "step": if (this.now - this.lastStep > 0.1) { this.lastStep = this.now; const k = e.who.kit.weight; this.t(120 / k, 60, 0.05, 0.1 * k); this.n(1500 / k, 0.03, 0.12 * k); } return;
      case "thud": this.boom(1.1); this.thud(1.5); return this.crowd(1.2, 1.6);
      case "down": this.boom(0.55); return this.n(300, 0.25, 0.6, 100, "lowpass");
      case "rise": return this.grunt(e.who, "hurt");
      case "guard": return this.n(1800, 0.06, 0.16, 1100);
      case "dash": return this.n(500, 0.2, 0.3, 2400);
      case "full": this.run([0, 5, 7, 12, 17], 392, 0.06, 0.35, 0.16, "sawtooth"); return this.ding(1568, 1, 0.14, 0.32);
      case "drop": this.t(1500, 500, 0.6, 0.1, "sine"); return this.ding(1200, 0.4, 0.08, 0.62);
      case "pick": return this.picked(e.kind);
      case "super":
        this.t(60, 700, 0.75, 0.3, "sawtooth"); this.n(300, 0.8, 0.45, 5000); this.boom(0.7); this.ding(1175, 1.6, 0.2, 0.12);
        this.crowd(1, 1.6);
        return this.call(superOf(e.id).title.toLowerCase());
    }
  }
}

const every = (from: number, to: number, gap: number, fn: (s: Sound, i: number) => void): Cue[] => Array.from({ length: Math.max(0, Math.floor((to - from) / gap)) }, (_, i) => [from + i * gap, (s: Sound) => fn(s, i)]);
const inOrder = (...c: (Cue | Cue[])[]): Cue[] => (c.flatMap((x) => (typeof x[0] === "number" ? [x as Cue] : (x as Cue[])))).sort((a, b) => a[0] - b[0]);

/** What each special sounds like from the inside. */
const SCENES: Record<string, Cue[]> = {
  // A drone that will not resolve.
  jakho: inOrder([0.9, (s) => { s.t(55, 58, 3, 0.3, "sawtooth"); s.t(82, 87, 3, 0.16, "sawtooth"); s.t(110, 220, 3, 0.1, "square"); }], every(1.1, 3.6, 0.6, (s, i) => s.t(330 + i * 60, 90, 0.5, 0.18)), ...[1.2, 1.95, 2.6, 3.25, 3.85].map((t, i): Cue => [t, (s) => { s.whoosh(false); s.mouth(150 - i * 6, 120, 0.2, 0.3, ["a", "a"], 0.05); s.ding(1760 + i * 220, 0.4, 0.08, 0.1); }]), [4.2, (s) => s.t(900, 60, 0.3, 0.35, "sawtooth")]),
  // A tap left running, flies, and one unmistakable noise.
  mujahid: inOrder([1.7, (s) => s.fart(0.4, 1, 88)], [2.3, (s) => s.fart(0.5, 1.1, 112)], [2.9, (s) => s.fart(0.3, 0.9, 150)], [2.05, (s) => s.mouth(230, 170, 0.6, 0.2, ["u", "e"], 0, 0.12)], [3.15, (s) => s.fart(0.5, 0.35, 190)], [3.76, (s) => { s.fart(1.25, 1.7, 66); s.boom(0.8); }], [5.05, (s) => s.fart(0.16, 0.7, 170)]),
  lilichka: inOrder([0.1, (s) => s.run([0, 4, 7, 11, 14, 16, 19], 659, 0.09, 0.6, 0.12, "sine")], ...[1.35, 1.7, 2.05, 2.4].map((t, i): Cue => [t, (s) => { s.n(2400, 0.3, 0.25, 6000); s.ding(1320 + i * 220, 0.6, 0.14); }]), [3.05, (s) => s.t(1900, 300, 0.65, 0.2)], [3.75, (s) => s.run([19, 16, 14, 11, 7, 4, 0], 1046, 0.05, 0.6, 0.1, "sine")]),
  // Everything stops. A slow piano, rain, and somebody trying not to.
  dread: inOrder([0.15, (s) => { s.t(700, 90, 0.5, 0.25, "square"); s.clack(); }], ...[1.2, 3, 4.8, 6.6, 8.4, 10.2].map((t, i): Cue => [t, (s) => s.run([[0, 7, 12, 15], [-4, 3, 8, 12], [-7, 0, 5, 8], [-5, 2, 7, 11]][i % 4], 220, 0.42, 1.5, 0.16, "sine")]), every(4.8, 11.6, 0.3, (s) => s.n(3800, 0.34, 0.07, 3000)), every(7, 10, 0.6, (s, i) => s.mouth(300 - (i % 2) * 40, 230, 0.26, 0.13, ["u", "e"], 0, 0.2)), [10.1, (s) => s.mouth(330, 520, 1.3, 0.3, ["a", "a"], 0, 0.15)], [11.6, (s) => { s.t(90, 700, 0.4, 0.2, "square"); s.clack(); }]),
  // A scream, small feet very fast, and everything a cat can say.
  lulu: inOrder([0.1, (s) => { s.mouth(520, 760, 0.45, 0.3, ["u", "u"]); s.mouth(760, 600, 0.6, 0.3, ["u", "u"], 0.42); }], every(1.35, 2.45, 0.09, (s, i) => s.n(700, 0.03, 0.12 + i * 0.015, 260)), [1.9, (s) => s.mouth(560, 780, 0.3, 0.2, ["e", "a"])], [2.42, (s) => { s.whoosh(true); s.mouth(700, 1150, 0.55, 0.3, ["a", "e"]); s.n(5200, 0.5, 0.3, 3600); }], ...[2.9, 3.4, 3.9, 4.4].map((t, i): Cue => [t, (s) => { s.n(6500, 0.09, 0.45, 2200); s.n(4200, 0.12, 0.3, 1500); s.mouth(620 + i * 60, 980, 0.32, 0.22, ["e", "a"], 0.08); }]), [4.7, (s) => s.n(5000, 0.45, 0.35, 3800)], [5.15, (s) => { s.whoosh(true); s.mouth(900, 1300, 0.3, 0.25, ["a", "e"]); }], every(5.65, 6.4, 0.13, (s) => s.n(700, 0.03, 0.1, 260)), [7, (s) => s.mouth(520, 680, 0.4, 0.24, ["i", "a"])], every(7.2, 7.8, 0.05, (s) => s.t(62, 58, 0.04, 0.1))),
  // Furniture, chalk, a clock, snoring, and then the floor.
  saddy: inOrder([0.72, (s) => { s.thud(0.8); s.n(500, 0.12, 0.4, 200); }], [0.95, (s) => { s.thud(0.7); s.clack(); }], every(1.7, 8.4, 1, (s, i) => s.t(i % 2 ? 900 : 1150, 800, 0.03, 0.1, "square")), ...[1.7, 3.6, 6.2].map((t): Cue => [t, (s) => { s.clack(); s.n(1500, 0.25, 0.12, 2600); }]), [5, (s) => s.mouth(210, 120, 0.9, 0.2, ["a", "o"], 0, 0.3)], every(6.9, 8.5, 0.8, (s, i) => (i % 2 ? s.n(900, 0.6, 0.12, 500) : s.mouth(78, 92, 0.65, 0.24, ["u", "o"], 0, 0.3))), [8.55, (s) => s.t(700, 160, 0.42, 0.2)], [9.5, (s) => s.run([7, 4, 0], 392, 0.12, 0.3, 0.12, "square")]),
  // Ladle on copper, a happy mouthful, and then the kettle goes.
  biryani: inOrder([0.1, (s) => s.run([0, 1, 4, 5, 7], 294, 0.09, 0.3, 0.14, "sawtooth")], [0.8, (s) => { s.thud(0.6); s.ding(420, 0.8, 0.2); }], every(1.15, 2.5, 0.35, (s, i) => { s.n(1400, 0.16, 0.22, 3200); if (i % 2) s.ding(980, 0.25, 0.1); }), every(1, 2.6, 0.5, (s) => s.n(5200, 0.5, 0.06, 3800)), [3.8, (s) => s.ding(1568, 0.7, 0.14)], ...[4.95, 5.4].map((t): Cue => [t, (s) => { s.n(1100, 0.07, 0.3, 500); s.n(900, 0.07, 0.25, 420); }]), [5.45, (s) => s.t(300, 1900, 0.5, 0.14)], [5.75, (s) => { s.t(1900, 2500, 1.1, 0.12); s.t(1420, 1900, 1.1, 0.08, "square"); s.n(500, 0.9, 0.6, 3000); s.boom(0.8); }], every(6.2, 8.4, 0.12, (s, i) => s.n(1200 + (i % 3) * 700, 0.09, 0.2, 400)), every(6, 8, 0.4, (s) => s.mouth(420, 620, 0.34, 0.24, ["a", "e"])), [8.5, (s) => s.n(6000, 0.9, 0.2, 2500)]),
  pleeboo: inOrder([0.1, (s) => { s.run([0, 0, 7, 5], 220, 0.1, 0.12, 0.16, "square"); s.t(1250, 1250, 0.12, 0.2); }], ...[1.1, 1.9, 2.5, 3.2, 4.1, 4.7, 5.5, 6.1, 6.6, 8.4, 8.9, 9.3].map((t, i): Cue => [t, (s) => s.t(880 + (i % 3) * 220, 1320 + (i % 3) * 220, 0.07, 0.09, "sine")]), [7.6, (s) => s.whoosh(true)], [8.02, (s) => { s.n(4200, 0.3, 0.6, 1500); s.t(1400, 400, 0.2, 0.25, "square"); s.boom(0.8); }], [8.6, (s) => { s.clack(); s.n(5200, 0.3, 0.35, 1800); }], [9, (s) => s.run([0, 4, 7, 12], 523, 0.1, 0.3, 0.12, "square")]),
  nada: inOrder(every(0.2, 1.1, 0.1, (s, i) => s.t(392 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19][i] / 12), 1200, 0.18, 0.12, "triangle")), [1.15, (s) => { s.t(300, 1500, 1.2, 0.18, "sawtooth"); s.t(450, 2200, 1.2, 0.12, "square"); s.n(3000, 1.2, 0.2, 7000); }], [2.4, (s) => s.run([0, 4, 7, 12, 7, 12, 16, 12], 523, 0.11, 0.25, 0.14, "square")], every(3.3, 4.3, 0.25, (s, i) => { s.t(130, 45, 0.18, 0.4); s.n(7000, 0.05, i % 2 ? 0.2 : 0.08); }), [5.7, (s) => { s.whoosh(true); s.t(400, 1800, 0.3, 0.14); }], [6.05, (s) => s.run([12, 16, 19, 24], 523, 0.06, 0.5, 0.13)]),
  // The chest is a drum; the clock never stops.
  time: inOrder(every(0.35, 1.8, 0.3, (s) => { s.t(95, 48, 0.26, 0.8); s.n(260, 0.12, 0.6, 120, "lowpass"); }), every(0.2, 6, 0.4, (s, i) => s.t(i % 2 ? 1500 : 2000, 1400, 0.025, 0.16, "square")), [2.4, (s) => { s.ding(330, 1.6, 0.3); s.ding(262, 1.6, 0.25, 0.3); }], [4.75, (s) => { s.whoosh(true); s.t(100, 900, 0.3, 0.25, "sawtooth"); }], [5.05, (s) => s.ding(440, 2, 0.34)]),
  // It rings twice, boots, orders, and then what they came for.
  moses: inOrder(...[0.15, 0.4].map((t): Cue => [t, (s) => { s.t(1400, 1400, 0.09, 0.14, "square"); s.t(1100, 1100, 0.09, 0.14, "square", 0.1); }]), every(2.1, 3.3, 0.17, (s) => { s.n(500, 0.07, 0.5, 180, "lowpass"); s.n(1900, 0.03, 0.2); }), [3.15, (s) => s.mouth(170, 240, 0.35, 0.32, ["a", "o"])], [3.35, (s) => { s.clack(); s.clack(); }], every(3.55, 5.1, 0.085, (s) => { s.n(2600, 0.05, 0.5, 700); s.t(210, 70, 0.07, 0.4, "square"); }), [5.66, (s) => { s.boom(1); s.n(3200, 0.4, 0.7, 300); }], [6.3, (s) => s.run([0, 5, 7, 12], 392, 0.14, 0.35, 0.16, "sawtooth")]),
  assel: inOrder([0.1, (s) => { s.ding(196, 2.2, 0.36); s.run([0, 2, 4, 7, 9, 12], 587, 0.1, 0.4, 0.12); }], [1.45, (s) => s.t(1600, 200, 0.55, 0.2)], [2, (s) => { s.boom(1.1); s.ding(147, 2.4, 0.4); }], [2.35, (s) => s.t(1800, 180, 0.55, 0.22)], [2.9, (s) => { s.boom(1.4); s.ding(98, 3, 0.45); s.n(400, 0.7, 0.5, 100, "lowpass"); }]),
  aasiya: inOrder([0.75, (s) => s.n(700, 0.4, 0.4, 4200)], [1.45, (s) => { s.n(4500, 0.05, 0.6, 2500); s.t(700, 200, 0.08, 0.25, "square"); }], ...[2.2, 2.8, 3.4, 4].map((t): Cue => [t, (s) => { s.n(900, 0.3, 0.28, 2400); s.t(180, 330, 0.3, 0.14, "sawtooth"); s.mouth(260, 210, 0.3, 0.16, ["u", "e"], 0.05, 0.25); }]), [4.6, (s) => { s.whoosh(true); s.t(200, 900, 0.3, 0.2, "sawtooth"); }]),
};
