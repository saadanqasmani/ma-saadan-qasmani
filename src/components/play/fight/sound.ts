import { ATTACKS, kitOf, type DropId } from "@/lib/play/fight/rules";
import { TERRACE } from "../race/band";
import { Synth, type Vowel } from "../race/synth";
import { Talk } from "./talk";
import type { Engine, Fighter, FightEvent } from "./engine";

/*
 * A fight you could follow with your eyes shut: every swing, slap, step and
 * complaint, a band that plays harder as the bars run down, a tune for each
 * of them to walk in to, and voices.
 */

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
  basim: { root: 349, gap: 0.15, n: [0, 0, 7, 0, 5, 4, 1, 0, 0, 7, 8, 7, 5, 4, 5, 1, 0], on: "sawtooth", drum: 0.3 },
};

type Cue = [number, (s: Sound) => void];

export class Sound extends Synth {
  private lastStep = 0;
  private cue = 0;
  private scene: unknown = null;
  readonly talk = new Talk((text, hz, rate) => this.mumble(text, hz, rate));

  constructor(private g: Engine) {
    super();
  }
  stop() {
    this.talk.stop();
    super.stop();
  }
  mute(on: boolean) {
    super.mute(on);
    this.talk.mute(on);
  }

  /* --- the band ------------------------------------------------------------------------------- */

  protected song = TERRACE;
  protected music() {
    if (!this.live || !this.band) return;
    const g = this.g;
    // Everybody walks in to a tune of their own, and a special has its own scene.
    if (g.stage === "enter" && g.t >= 0) return;
    const low = Math.min(g.f[0].hp, g.f[1].hp);
    const heat = g.stage !== "fight" ? 0 : low < 28 || g.clock < 15 ? 1 : low < 60 ? 0.5 : 0.15;
    this.band.run(this.now + 0.25, { pace: 1 + heat * 0.14, heat, hush: Boolean(g.special) || g.stage === "over" || g.stage === "done" });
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

  private mumble(text: string, hz: number, rate: number) {
    if (!this.live) return;
    // One syllable for every couple of letters, up and down like a sentence.
    const beats = Math.min(16, Math.max(1, Math.round(text.length / 3.4)));
    const vowels: Vowel[] = ["a", "e", "o", "i", "u"];
    for (let i = 0; i < beats; i += 1) {
      const f = hz * (1 + 0.16 * Math.sin(i * 1.9) - (i / beats) * 0.12);
      this.voice(f, f * (i === beats - 1 && text.endsWith("?") ? 1.35 : 0.96), 0.11, 0.13, [vowels[(text.charCodeAt(i * 2 % text.length) + i) % 5], vowels[(text.charCodeAt(i % text.length) + i * 3) % 5]], this.now + (i * 0.125) / rate);
    }
  }
  /** Somebody at the railing: a voice, if nobody in the ring is using theirs. The words are up already. */
  aside(look: string, text: string) {
    const { voice, throat } = kitOf(look);
    this.talk.add({ text: text.replace(/\p{Extended_Pictographic}/gu, ""), voice, hz: throat, room: 4, long: 1.6, wait: 0, aside: true });
  }
  private call(text: string) {
    this.talk.add({ text, voice: { pitch: 0.6, rate: 1 }, hz: 105, room: 9, long: 0.6, wait: 1.6 });
  }

  /* --- what just happened ------------------------------------------------------------------------------ */

  private picked(k: DropId) {
    if (k === "biryani") { this.n(5200, 0.5, 0.2, 2400); this.run([0, 4, 7, 12], 440, 0.06, 0.2, 0.18); }
    if (k === "chai") { this.ding(2100, 0.5, 0.16); this.ding(2500, 0.4, 0.12, 0.09); this.t(300, 520, 0.3, 0.2, "sine", 0.15); }
    if (k === "mirchi") { this.n(900, 0.7, 0.4, 5200); this.t(160, 1300, 0.55, 0.22, "sawtooth"); }
    if (k === "nazar") this.run([0, 7, 12, 19], 784, 0.055, 0.5, 0.13, "sine");
  }

  play(e: FightEvent) {
    // Words are shown whether or not there is any sound.
    if (e.e === "super") this.talk.clear();
    if (e.e === "say") {
      if (e.quiet) return;
      // Whoever came out of the box has a voice of her own, and so does whoever came running.
      const guest = e.double && GUESTS[this.g.special?.id ?? ""];
      const { voice, throat } = guest ? kitOf(guest) : e.who.kit;
      this.talk.add({ text: e.text, who: e.who, double: e.double, voice: { ...voice, ...(e.lang ? { lang: e.lang } : {}), ...(e.double && !guest ? { pitch: voice.pitch * 1.25 } : {}) }, hz: throat, room: e.room ?? 9, long: e.long, wait: e.small ? 0 : 7 });
      return;
    }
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
      case "round": this.ding(620, 1.4, 0.3); return this.call(this.g.tag ? "Tag team!" : e.last ? "Final round!" : `Round ${e.n}`);
      case "fight": this.ding(780, 1.6, 0.34); this.ding(780, 1.4, 0.3, 0.16); this.crowd(0.9); return this.call("Fight!");
      case "tick": return this.t(e.n <= 3 ? 990 : 740, e.n <= 3 ? 990 : 740, 0.08, 0.2, "square");
      case "timeup": this.ding(520, 2, 0.34); this.crowd(0.8); return this.call("Time!");
      case "perfect": return this.run([0, 4, 7, 11, 12, 16, 19], 523, 0.07, 0.4, 0.14);
      case "tag": this.whoosh(true); this.crowd(0.9, 1.2); this.run([0, 7, 12], 523, 0.05, 0.25, 0.14, "triangle"); return e.from.beaten ? undefined : this.call("Tag!");
      case "call": return this.ding(1320, 0.5, 0.2);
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
      case "knock": this.thud(e.last ? 1.35 : 0.85); if (e.last) this.crowd(1); return this.grunt(e.who, e.last ? "ow" : "hurt");
      case "smoke": return this.n(700, 0.4, 0.5, 180);
      case "finisher": this.whoosh(true); return this.crowd(1.1, 1.6);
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
      case "dash": return this.n(500, 0.2, 0.3, 2400);
      case "full": this.run([0, 5, 7, 12, 17], 392, 0.06, 0.35, 0.16, "sawtooth"); return this.ding(1568, 1, 0.14, 0.32);
      case "drop": this.t(1500, 500, 0.6, 0.1, "sine"); return this.ding(1200, 0.4, 0.08, 0.62);
      case "pick": return this.picked(e.kind);
      case "wall": this.clack(); this.t(700, 60, 0.45, 0.24, "sawtooth"); return this.boom(0.4);
      case "foil": this.clack(); this.boom(0.6); this.t(900, 90, 0.7, 0.22, "sawtooth"); this.ding(1568, 0.9, 0.2, 0.05); this.crowd(0.9, 1.4); return this.grunt(e.by, "ow");
      case "super":
        this.t(60, 700, 0.75, 0.3, "sawtooth"); this.n(300, 0.8, 0.45, 5000); this.boom(0.7); this.ding(1175, 1.6, 0.2, 0.12);
        this.crowd(1, 1.6);
        return;
    }
  }
}

/** Who the extra person in a special is, for those who are not just another of the same. */
const GUESTS: Record<string, string> = { gift: "hafsa", beau: "time" };

const every = (from: number, to: number, gap: number, fn: (s: Sound, i: number) => void): Cue[] => Array.from({ length: Math.max(0, Math.floor((to - from) / gap)) }, (_, i) => [from + i * gap, (s: Sound) => fn(s, i)]);
const inOrder = (...c: (Cue | Cue[])[]): Cue[] => (c.flatMap((x) => (typeof x[0] === "number" ? [x as Cue] : (x as Cue[])))).sort((a, b) => a[0] - b[0]);

/** What each special sounds like from the inside. */
const SCENES: Record<string, Cue[]> = {
  // A drone that will not resolve.
  jakho: inOrder([0.9, (s) => { s.t(55, 58, 3, 0.3, "sawtooth"); s.t(82, 87, 3, 0.16, "sawtooth"); s.t(110, 220, 3, 0.1, "square"); }], every(1.1, 3.6, 0.6, (s, i) => s.t(330 + i * 60, 90, 0.5, 0.18)), ...[1.2, 1.95, 2.6, 3.25, 3.85].map((t, i): Cue => [t, (s) => { s.whoosh(false); s.mouth(150 - i * 6, 120, 0.2, 0.3, ["a", "a"], 0.05); s.ding(1760 + i * 220, 0.4, 0.08, 0.1); }]), [4.2, (s) => s.t(900, 60, 0.3, 0.35, "sawtooth")]),
  // A cupboard falling down the stairs, one piece at a time.
  basim: inOrder([1.1, (s) => s.whoosh(false)], every(1.25, 2.1, 0.11, (s, i) => s.ding(900 + ((i * 317) % 700), 0.12, 0.16)), every(1.6, 3.4, 0.5, (s) => s.t(320, 250, 0.35, 0.05, "sawtooth")), ...[3.5, 3.95, 4.4, 4.85, 5.3, 6.5].map((t): Cue => [t, (s) => s.whoosh(true)]), ...[3.7, 4.15, 4.6, 5.05, 5.5].map((t, i): Cue => [t, (s) => { s.n(5200, 0.16, 0.6, 2400); s.ding(1500 + i * 190, 0.25, 0.22); s.ding(2300 + i * 130, 0.18, 0.14, 0.05); s.thud(0.6); }]), [6.75, (s) => { s.ding(196, 2.2, 0.5); s.ding(293, 1.8, 0.3); s.boom(1.1); }], [7.3, (s) => { s.ding(660, 0.2, 0.14); s.ding(620, 0.18, 0.12, 0.13); s.ding(640, 0.12, 0.1, 0.22); }]),
  // A match, a long breath in, a flick, and a longer breath out.
  smoke: inOrder([1.2, (s) => s.n(3200, 0.22, 0.4, 6000)], every(1.4, 2, 0.1, (s) => s.n(1800, 0.08, 0.1, 900)), [2.2, (s) => s.n(1400, 1, 0.16, 3200)], every(2.3, 3.1, 0.12, (s) => s.n(5200, 0.03, 0.14, 3000)), [3.7, (s) => { s.clack(); s.whoosh(true); }], [3.95, (s) => { s.n(4200, 0.8, 0.5, 6500); s.mouth(480, 820, 0.8, 0.32, ["a", "e"]); s.thud(0.6); }], [5.3, (s) => { s.n(900, 1.9, 0.5, 500); s.n(2200, 1.9, 0.2, 1200); }], ...[5.8, 6.3, 6.75].map((t): Cue => [t, (s) => { s.mouth(210, 140, 0.16, 0.3, ["o", "u"], 0, 0.4); s.mouth(200, 130, 0.14, 0.28, ["o", "u"], 0.2, 0.4); }]), [6.9, (s) => { s.boom(1); s.thud(1); }]),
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
// Two of him, a power rising until it cannot, and then a great deal of breath.
  time: inOrder([1.15, (s) => { s.t(300, 1500, 0.18, 0.25, "triangle"); s.whoosh(true); s.ding(880, 0.8, 0.12); }], every(4.75, 6.3, 0.2, (s, i) => s.t(110 + i * 26, 150 + i * 34, 0.22, 0.12 + i * 0.02, "sawtooth")), [4.8, (s) => s.whoosh(false)], [5.55, (s) => s.whoosh(false)], [6.3, (s) => { s.mouth(170, 260, 0.9, 0.34, ["a", "a"], 0, 0.06); s.mouth(128, 200, 0.9, 0.34, ["a", "a"], 0.02, 0.06); s.t(200, 2400, 0.65, 0.16, "sawtooth"); }], [6.95, (s) => { s.boom(1.4); s.n(5200, 1, 0.5, 900); s.run([0, 7, 12, 16, 19], 262, 0.07, 1.1, 0.14, "triangle"); }], [8.05, (s) => { s.n(1300, 0.65, 0.3, 2600); s.t(210, 260, 0.6, 0.05, "square"); }], [8.95, (s) => { s.n(700, 0.9, 0.75, 1500); s.n(260, 0.9, 0.6, 500); }], [9.6, (s) => s.n(900, 0.7, 0.7, 300)], [9.95, (s) => s.t(700, 1900, 0.8, 0.14, "sine")], [11.0, (s) => s.t(1700, 300, 0.32, 0.16, "sine")], [11.35, (s) => s.thud(1.4)]),
  // It rings twice, boots, orders, and then what they came for.
  moses: inOrder(...[0.15, 0.4].map((t): Cue => [t, (s) => { s.t(1400, 1400, 0.09, 0.14, "square"); s.t(1100, 1100, 0.09, 0.14, "square", 0.1); }]), every(2.1, 3.3, 0.17, (s) => { s.n(500, 0.07, 0.5, 180, "lowpass"); s.n(1900, 0.03, 0.2); }), [3.15, (s) => s.mouth(170, 240, 0.35, 0.32, ["a", "o"])], [3.35, (s) => { s.clack(); s.clack(); }], every(3.55, 5.1, 0.085, (s) => { s.n(2600, 0.05, 0.5, 700); s.t(210, 70, 0.07, 0.4, "square"); }), [5.66, (s) => { s.boom(1); s.n(3200, 0.4, 0.7, 300); }], [6.3, (s) => s.run([0, 5, 7, 12], 392, 0.14, 0.35, 0.16, "sawtooth")]),
  assel: inOrder([0.1, (s) => { s.ding(196, 2.2, 0.36); s.run([0, 2, 4, 7, 9, 12], 587, 0.1, 0.4, 0.12); }], [1.45, (s) => s.t(1600, 200, 0.55, 0.2)], [2, (s) => { s.boom(1.1); s.ding(147, 2.4, 0.4); }], [2.35, (s) => s.t(1800, 180, 0.55, 0.22)], [2.9, (s) => { s.boom(1.4); s.ding(98, 3, 0.45); s.n(400, 0.7, 0.5, 100, "lowpass"); }]),
  aasiya: inOrder([0.75, (s) => s.n(700, 0.4, 0.4, 4200)], [1.45, (s) => { s.n(4500, 0.05, 0.6, 2500); s.t(700, 200, 0.08, 0.25, "square"); }], ...[2.2, 2.8, 3.4, 4].map((t): Cue => [t, (s) => { s.n(900, 0.3, 0.28, 2400); s.t(180, 330, 0.3, 0.14, "sawtooth"); s.mouth(260, 210, 0.3, 0.16, ["u", "e"], 0.05, 0.25); }]), [4.6, (s) => { s.whoosh(true); s.t(200, 900, 0.3, 0.2, "sawtooth"); }]),
  // A horn, a diesel, brakes that did not happen. Then all of it again.
  bus: inOrder(every(1, 3, 1, (s) => s.t(1900, 1850, 0.05, 0.05)), ...[2.95, 5.5].map((t): Cue => [t, (s) => { for (const f of [233, 294, 349]) { s.t(f, f, 0.22, 0.2, "sawtooth"); s.t(f, f * 0.98, 0.5, 0.2, "sawtooth", 0.28); } }]), ...[3.2, 5.7].map((t): Cue => [t, (s) => { s.t(48, 92, 0.85, 0.5, "sawtooth"); s.n(300, 0.85, 0.5, 1100); }]), ...[4.05, 6.55].map((t): Cue => [t, (s) => { s.boom(1.4); s.n(3200, 0.3, 0.7, 400); s.t(92, 44, 1, 0.45, "sawtooth"); s.n(1100, 1, 0.5, 200); s.t(500, 1500, 0.45, 0.14, "sine", 0.05); }]), [5.1, (s) => s.thud(1.2)], [7.65, (s) => s.thud(1.3)]),
  // Everybody typing at once, and then a circus.
  ban: inOrder(every(1.05, 3, 0.13, (s, i) => s.t(880 + (i % 4) * 180, 1300 + (i % 4) * 180, 0.06, 0.09)), [3.1, (s) => { s.t(120, 900, 0.7, 0.2, "sawtooth"); s.run([0, 4, 7, 12], 196, 0.12, 0.4, 0.14, "square"); }], ...[4.55, 5.25, 5.95].map((t, i): Cue => [t, (s) => { s.boom(0.8 + i * 0.3); s.ding(180 - i * 20, 0.6, 0.35); s.t(1400 - i * 260, 300, 0.25, 0.22, "square"); s.n(400, 0.3, 0.5, 120, "lowpass"); }]), ...[4.38, 5.08, 5.78].map((t): Cue => [t, (s) => s.whoosh(true)]), [6.75, (s) => { s.t(200, 1700, 0.25, 0.25); s.n(2600, 0.1, 0.4, 900); }], [7, (s) => s.run([12, 7, 4, 0], 392, 0.1, 0.25, 0.13, "square")]),
  // A music box, wound too tight, and somebody in it.
  gift: inOrder(every(0.3, 3.9, 0.21, (s, i) => s.ding(784 * 2 ** ([0, 4, 7, 4, 5, 9, 7, 4, 2, 5, 4, 0, 2, -1, 0, 0][i % 16] / 12), 0.4, 0.1)), every(2.7, 3.9, 0.08, (s, i) => s.n(600, 0.04, 0.1 + i * 0.02, 250)), [3.95, (s) => { s.t(300, 1500, 0.2, 0.25, "square"); s.run([0, 4, 7, 12, 16], 523, 0.06, 0.4, 0.15); s.whoosh(true); }], [4.45, (s) => s.thud(0.6)], ...[4.95, 5.4, 6].map((t): Cue => [t, (s) => s.whoosh(true)]), ...[5.05, 5.5, 6.1].map((t, i): Cue => [t, (s) => { s.thud(1 + i * 0.2); s.n(3200, 0.05, 0.4, 900); }]), [6.95, (s) => { s.thud(1.1); s.whoosh(false); s.t(300, 900, 0.3, 0.16); }], [7.62, (s) => { s.clack(); s.thud(0.8); }], [8.1, (s) => s.run([12, 7, 4, 0], 784, 0.12, 0.5, 0.1)]),
  // Tick, tock, and the tape going the wrong way.
  rewind: inOrder(every(0.8, 8, 0.5, (s, i) => s.t(i % 2 ? 1100 : 1500, 900, 0.03, 0.14, "square")), ...[1.75, 4.05, 6.35].map((t): Cue => [t, (s) => s.whoosh(true)]), ...[2.95, 5.25, 7.55].map((t): Cue => [t, (s) => { s.t(260, 1700, 0.5, 0.2, "sawtooth"); s.n(900, 0.5, 0.4, 6000); for (let q = 0; q < 6; q += 1) s.t(700 + q * 170, 1200 + q * 170, 0.05, 0.12, "square", q * 0.08); }]), [8.45, (s) => s.t(1600, 200, 0.35, 0.22)], [8.8, (s) => { s.boom(1.3); s.ding(131, 3, 0.5); s.ding(196, 2.6, 0.3); }], [9.5, (s) => s.ding(131, 2, 0.3)]),
  // Something is alive in there.
  cook: inOrder(every(0.6, 6.8, 0.17, (s, i) => s.t(110 + ((i * 37) % 90), 260 + ((i * 53) % 160), 0.09, 0.16)), [0.4, (s) => { s.thud(0.9); s.ding(160, 0.9, 0.25); }], [1.6, (s) => s.mouth(130, 190, 0.6, 0.22, ["u", "o"], 0, 0.4)], [2.7, (s) => s.n(500, 0.25, 0.3, 1300)], [4.4, (s) => { s.n(900, 0.09, 0.35, 300); s.t(320, 120, 0.18, 0.3); }], ...[4.9, 5.5, 6.1].map((t, i): Cue => [t, (s) => { s.fart(0.3 + i * 0.1, 0.7, 70 + i * 14); s.mouth(210 + i * 50, 130, 0.4, 0.22, ["o", "u"], 0, 0.3); }]), [6.2, (s) => { s.t(180, 1500, 0.7, 0.22, "triangle"); s.n(400, 0.7, 0.3, 3000); }], [6.9, (s) => { s.boom(1.6); s.fart(0.8, 1.4, 60); s.n(3000, 0.5, 0.6, 200); }], [7.9, (s) => s.thud(1.2)]),
  // Do not listen with headphones.
  crack: inOrder(...[1.9, 1.98, 2.05, 2.11].map((t): Cue => [t, (s) => { s.n(2600, 0.03, 0.8, 1400); s.t(1500, 300, 0.03, 0.4, "square"); }]), ...[2.9, 2.96, 3.02].map((t): Cue => [t, (s) => { s.n(1700, 0.05, 0.9, 700); s.t(900, 160, 0.05, 0.5, "square"); }]), every(3.8, 5.15, 0.2, (s, i) => s.t(90 + i * 14, 100 + i * 16, 0.2, 0.12 + i * 0.02, "sawtooth")), [5.2, (s) => { for (let q = 0; q < 7; q += 1) { s.n(1500 - q * 150, 0.06, 0.8, 300, "bandpass", q * 0.045); s.t(700 - q * 70, 90, 0.06, 0.45, "square", q * 0.045); } s.boom(1.7); s.n(240, 1.2, 0.8, 60, "lowpass"); }], [5.55, (s) => s.mouth(520, 180, 0.9, 0.3, ["a", "u"])], [6.6, (s) => { s.boom(1.1); s.t(200, 1600, 0.5, 0.2); s.n(500, 0.6, 0.6, 2600); }], [7.55, (s) => s.thud(1.3)]),
  // Running feet, shouting, and what comes after shouting.
  beau: inOrder([0.1, (s) => { s.mouth(420, 620, 0.35, 0.3, ["a", "a"]); s.mouth(620, 480, 0.4, 0.3, ["i", "e"], 0.36); }], every(1.95, 2.7, 0.09, (s, i) => s.t(120, 55, 0.06, 0.18 + i * 0.03)), [2.7, (s) => { s.n(1800, 0.35, 0.5, 500); s.boom(0.6); }], ...[2.8, 5.6].map((t): Cue => [t, (s) => { s.mouth(170, 260, 0.7, 0.3, ["a", "a"], 0, 0.06); s.t(90, 140, 0.8, 0.25, "sawtooth"); }]), ...[4.62, 5.03, 6.85, 7.1, 7.35, 8.05].map((t): Cue => [t, (s) => s.whoosh(true)]), ...[4.75, 5.15].map((t): Cue => [t, (s) => { s.n(3200, 0.09, 0.8, 1400); s.t(900, 300, 0.06, 0.3, "square"); }]), [8.2, (s) => { s.boom(1.4); s.run([0, 4, 7, 12, 16], 392, 0.07, 0.4, 0.16, "sawtooth"); }]),
  // You could hear one drop.
  pins: inOrder([0.95, (s) => { s.ding(2637, 0.6, 0.2); s.ding(3136, 0.4, 0.12, 0.14); s.ding(2794, 0.3, 0.08, 0.24); }], [2.75, (s) => { s.t(2400, 600, 0.12, 0.3); s.mouth(420, 720, 0.7, 0.32, ["a", "e"]); }], every(3.1, 4.8, 0.4, (s) => s.thud(0.45)), every(4.1, 4.9, 0.05, (s, i) => s.ding(1760 + i * 90, 0.3, 0.07)), ...[5.5, 5.85, 6.2].map((t): Cue => [t, (s) => { for (let q = 0; q < 8; q += 1) { s.n(5200, 0.03, 0.35, 2600, "bandpass", q * 0.014); s.t(2600 + q * 90, 900, 0.03, 0.12, "sine", q * 0.014); } }]), [6.4, (s) => s.t(400, 1500, 0.4, 0.16, "sawtooth")], [7.1, (s) => { s.boom(1.1); s.ding(880, 1.6, 0.35); s.clack(); }], [7.65, (s) => s.ding(2637, 0.7, 0.12)]),
};
