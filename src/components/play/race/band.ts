/*
 * The background music, written out as notes and played live, so there is no
 * file to load and it can follow the game: faster with the street, fuller as
 * a fight gets close, quiet when somebody is talking.
 *
 * Strings are Karplus-Strong plucks: a burst of noise going round and round a
 * short loop, losing its edge each time, which is how a real string dies away.
 */

/** Eight notes to a bar: a name plays, `-` holds the last one, `.` rests. */
export type Song = {
  bpm: number;
  /** The order the parts come in, then round again. */
  form: string[];
  parts: Record<string, Part>;
};
type Part = {
  /** One chord a bar: a bass note and what goes over it. */
  chords: string[];
  tune: string[];
  /** Which player has the tune. */
  lead: "saz" | "ney" | "both" | "none";
  /** How much is going on: 0 no drums, 1 light, 2 the whole band, 3 everything. */
  full: 0 | 1 | 2 | 3;
};

/* D Hijaz for the street: quick, bright, always going somewhere. */
export const STREET: Song = {
  bpm: 124,
  form: ["a", "a2", "b", "b2", "a", "c", "d", "b2"],
  parts: {
    a: { full: 2, lead: "saz", chords: ["D", "D", "Eb", "D"], tune: ["D4 F#4 G4 F#4 Eb4 F#4 Eb4 D4", "A4 - G4 F#4 G4 F#4 Eb4 F#4", "G4 - Bb4 A4 G4 F#4 G4 Eb4", "F#4 Eb4 D4 - . D4 Eb4 F#4"] },
    a2: { full: 2, lead: "saz", chords: ["D", "D", "Eb", "D"], tune: ["D4 F#4 G4 F#4 Eb4 F#4 Eb4 D4", "A4 - A4 Bb4 C5 Bb4 A4 G4", "Bb4 - A4 G4 A4 G4 F#4 Eb4", "D4 - D4 - D4 - . ."] },
    b: { full: 3, lead: "both", chords: ["Gm", "F", "Eb", "D"], tune: ["D5 - Bb4 G4 Bb4 - D5 -", "C5 - A4 F4 A4 - C5 -", "Bb4 - G4 Eb4 G4 - Bb4 A4", "A4 - F#4 - D4 - F#4 A4"] },
    b2: { full: 3, lead: "both", chords: ["Gm", "F", "Eb", "D"], tune: ["D5 C5 Bb4 C5 D5 - G5 -", "F5 Eb5 D5 C5 D5 - C5 -", "Bb4 C5 D5 C5 Bb4 A4 G4 Bb4", "A4 G4 F#4 Eb4 D4 - - ."] },
    c: { full: 1, lead: "ney", chords: ["Gm", "Gm", "D", "D"], tune: ["G4 - - - Bb4 - A4 G4", "D5 - - - C5 Bb4 - -", "A4 - - - Bb4 A4 G4 F#4", "A4 - - - - - . ."] },
    d: { full: 2, lead: "saz", chords: ["Cm", "Gm", "Eb", "D"], tune: ["C5 Eb5 C5 G4 C5 Eb5 C5 G4", "Bb4 D5 Bb4 G4 Bb4 D5 Bb4 G4", "Bb4 G4 Eb4 G4 Bb4 G4 Eb4 G4", "A4 F#4 D4 F#4 A4 Bb4 C5 C#5"] },
  },
};

/* A minor with a sharp seventh for the terrace: slower, lower, and out for blood. */
export const TERRACE: Song = {
  bpm: 112,
  form: ["a", "a2", "b", "a2", "c", "b"],
  parts: {
    a: { full: 2, lead: "saz", chords: ["Am", "Am", "F", "E"], tune: ["A3 . A3 C4 B3 . A3 .", "A3 . C4 D4 E4 - D4 C4", "F4 - E4 D4 C4 - D4 -", "E4 - D4 C4 B3 - G#3 -"] },
    a2: { full: 2, lead: "saz", chords: ["Am", "Am", "F", "E"], tune: ["A3 . A3 C4 B3 . A3 .", "E4 . E4 F4 E4 D4 C4 D4", "C4 - A3 C4 F4 - E4 D4", "E4 - G#4 - B4 - G#4 E4"] },
    b: { full: 3, lead: "both", chords: ["Am", "G", "F", "E"], tune: ["A4 - - G#4 A4 - C5 -", "B4 - - A4 G4 - D5 -", "C5 - B4 A4 F4 - A4 -", "G#4 - F4 E4 E4 - - ."] },
    c: { full: 1, lead: "ney", chords: ["Dm", "Am", "Dm", "E"], tune: ["D4 - F4 - A4 - - G#4", "A4 - - - E4 - - -", "F4 - A4 - D5 - C5 B4", "B4 - G#4 - E4 - - ."] },
  },
};

const STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midi = (n: string) => { const m = /^([A-G])([#b]?)(\d)$/.exec(n)!; return STEPS[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) + (Number(m[3]) + 1) * 12; };
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
/** Root low, then the chord spread where it does not muddy the bass. */
function chord(name: string) {
  const m = /^([A-G][#b]?)(m?)$/.exec(name)!;
  const root = midi(`${m[1]}2`);
  return { bass: root > 43 ? root - 12 : root, notes: [0, m[2] ? 3 : 4, 7].map((k) => { let n = root + 12 + k; while (n < 55) n += 12; while (n > 67) n -= 12; return n; }) };
}

export type Feel = {
  /** Times the written speed. */
  pace: number;
  /** 0 to 1: how much is at stake. */
  heat: number;
  /** Only the pad and a heartbeat, while something else has the floor. */
  hush: boolean;
};

export class Band {
  private bus: GainNode;
  private echo: DelayNode;
  private strings = new Map<number, AudioBuffer>();
  private hit: { dum: AudioBuffer; tek: AudioBuffer; ka: AudioBuffer; shake: AudioBuffer; clap: AudioBuffer };
  private next: number;
  private step = 0;

  constructor(private ac: BaseAudioContext, out: AudioNode, private song: Song, level = 1) {
    this.bus = ac.createGain();
    this.bus.gain.value = level;
    this.level = level;
    this.bus.connect(out);
    this.echo = ac.createDelay(1);
    this.echo.delayTime.value = (60 / song.bpm) * 0.75;
    const back = ac.createGain();
    back.gain.value = 0.28;
    const dull = ac.createBiquadFilter();
    dull.type = "lowpass";
    dull.frequency.value = 2200;
    this.echo.connect(dull).connect(back).connect(this.echo);
    back.connect(this.bus);
    this.next = ac.currentTime + 0.12;
    this.hit = {
      dum: this.make(0.34, (t) => Math.sin(2 * Math.PI * (62 * t + 5.2 * (1 - Math.exp(-t * 26)))) * Math.exp(-t * 11) + (Math.random() - 0.5) * 0.35 * Math.exp(-t * 130)),
      tek: this.make(0.13, (t) => (Math.sin(2 * Math.PI * 1130 * t) * 0.34 + Math.sin(2 * Math.PI * 1790 * t) * 0.22 + (Math.random() - 0.5) * 0.95) * Math.exp(-t * 48)),
      ka: this.make(0.08, (t) => (Math.sin(2 * Math.PI * 840 * t) * 0.3 + (Math.random() - 0.5) * 0.6) * Math.exp(-t * 70)),
      shake: this.make(0.06, (() => { let was = 0; return (t: number) => { const n = Math.random() - 0.5; const v = n - was; was = n; return v * Math.min(1, t * 160) * Math.exp(-t * 62); }; })()),
      clap: this.make(0.2, (t) => (Math.random() - 0.5) * ([0, 0.011, 0.024].reduce((s, a) => s + (t >= a ? Math.exp(-(t - a) * (a > 0.02 ? 26 : 190)) : 0), 0))),
    };
  }
  private level: number;
  private make(len: number, f: (t: number) => number) {
    const b = this.ac.createBuffer(1, Math.ceil(len * this.ac.sampleRate), this.ac.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i += 1) d[i] = f(i / this.ac.sampleRate);
    return b;
  }
  /** One string, made the first time it is needed and kept. */
  private string(m: number) {
    let b = this.strings.get(m);
    if (b) return b;
    const rate = this.ac.sampleRate;
    const period = rate / hz(m) - 0.5;
    const n = Math.floor(period), part = period - n;
    b = this.ac.createBuffer(1, Math.floor(rate * 1.3), rate);
    const d = b.getChannelData(0);
    const loop = new Float32Array(n + 1);
    let soft = 0;
    for (let i = 0; i <= n; i += 1) { soft += ((Math.random() * 2 - 1) - soft) * 0.62; loop[i] = soft; }
    // Plucked near the bridge: a comb takes the plumpness out of it.
    const raw = loop.slice();
    const near = Math.max(1, Math.floor(n * 0.14));
    for (let i = 0; i <= n; i += 1) loop[i] = raw[i] - raw[(i + near) % (n + 1)] * 0.7;
    const lose = 0.5 * Math.pow(0.001, 1 / (hz(m) * (m < 55 ? 2.4 : 1.7)));
    let at = 0, old = 0, peak = 0;
    for (let i = 0; i < d.length; i += 1) {
      const a = loop[at], c = loop[(at + 1) % (n + 1)];
      const y = a + (c - a) * (1 - part);
      d[i] = y;
      peak = Math.max(peak, Math.abs(y));
      loop[at] = (y + old) * lose;
      old = y;
      at = (at + 1) % (n + 1);
    }
    const end = d.length - rate * 0.05;
    for (let i = 0; i < d.length; i += 1) d[i] *= (0.9 / peak) * (i > end ? (d.length - i) / (d.length - end) : 1);
    this.strings.set(m, b);
    return b;
  }

  private play(b: AudioBuffer, at: number, vol: number, rate = 1, pan = 0, len = 0, wet = false) {
    const s = this.ac.createBufferSource();
    s.buffer = b;
    s.playbackRate.value = rate;
    const g = this.ac.createGain();
    g.gain.setValueAtTime(vol, at);
    if (len) { g.gain.setValueAtTime(vol, at + len); g.gain.exponentialRampToValueAtTime(0.0008, at + len + 0.09); }
    let o: AudioNode = s.connect(g);
    if (pan && this.ac.createStereoPanner) { const p = this.ac.createStereoPanner(); p.pan.value = pan; o = o.connect(p); }
    o.connect(this.bus);
    if (wet) o.connect(this.echo);
    s.start(at);
    if (len) s.stop(at + len + 0.1);
  }
  /** A reed flute: a round tone, a little breath of vibrato that comes in late. */
  private ney(m: number, at: number, len: number, vol: number) {
    const ac = this.ac;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(vol, at + Math.min(0.07, len * 0.3));
    g.gain.setValueAtTime(vol * 0.85, at + len * 0.8);
    g.gain.linearRampToValueAtTime(0.0001, at + len + 0.06);
    const lfo = ac.createOscillator(), deep = ac.createGain();
    lfo.frequency.value = 5.3;
    deep.gain.setValueAtTime(0, at);
    deep.gain.linearRampToValueAtTime(hz(m) * 0.009, at + Math.min(len, 0.5));
    lfo.connect(deep);
    [[1, 1], [2, 0.32], [3, 0.12]].forEach(([k, v]) => {
      const o = ac.createOscillator(), q = ac.createGain();
      o.frequency.setValueAtTime(hz(m) * k * 0.985, at);
      o.frequency.exponentialRampToValueAtTime(hz(m) * k, at + 0.06);
      deep.connect(o.frequency);
      q.gain.value = v;
      o.connect(q).connect(g);
      o.start(at); o.stop(at + len + 0.08);
    });
    lfo.start(at); lfo.stop(at + len + 0.08);
    g.connect(this.bus);
    g.connect(this.echo);
  }
  /** Strings behind everything: two saws a hair apart, with the top taken off. */
  private pad(notes: number[], at: number, len: number, vol: number, bright: number) {
    const ac = this.ac;
    const f = ac.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(bright * 0.6, at);
    f.frequency.linearRampToValueAtTime(bright, at + len * 0.6);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.18);
    g.gain.setValueAtTime(vol, at + len - 0.05);
    g.gain.linearRampToValueAtTime(0.0001, at + len + 0.2);
    f.connect(g).connect(this.bus);
    for (const n of notes) for (const d of [-6, 6]) {
      const o = ac.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = hz(n);
      o.detune.value = d;
      o.connect(f);
      o.start(at); o.stop(at + len + 0.22);
    }
  }
  private bass(m: number, at: number, len: number, vol: number) {
    const ac = this.ac;
    const f = ac.createBiquadFilter(), g = ac.createGain();
    f.type = "lowpass";
    f.Q.value = 3;
    f.frequency.setValueAtTime(900, at);
    f.frequency.exponentialRampToValueAtTime(190, at + len);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, at + len);
    for (const [type, k, v] of [["sawtooth", 1, 0.5], ["sine", 1, 0.8]] as [OscillatorType, number, number][]) {
      const o = ac.createOscillator(), q = ac.createGain();
      o.type = type; o.frequency.value = hz(m) * k; q.gain.value = v;
      o.connect(q).connect(f);
      o.start(at); o.stop(at + len + 0.02);
    }
    f.connect(g).connect(this.bus);
  }

  /** Steps out of the way of something loud. */
  duck(k: number, len: number) {
    const t = this.ac.currentTime, g = this.bus.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(this.level * k, t, 0.03);
    g.setTargetAtTime(this.level, t + len, 0.35);
  }

  /** Writes everything due before `until`. Sixteen steps to a bar. */
  run(until: number, feel: Feel) {
    const { song } = this;
    if (this.next < this.ac.currentTime - 0.4) this.next = this.ac.currentTime + 0.05;
    while (this.next < until) {
      const beat = 60 / (song.bpm * feel.pace) / 4;
      const i = this.step % 16;
      const bar = Math.floor(this.step / 16);
      const part = song.parts[song.form[Math.floor(bar / 4) % song.form.length]];
      const b = bar % 4;
      const last = b === 3;
      const at = this.next;
      const { bass, notes } = chord(part.chords[b]);
      const full = feel.hush ? 0 : Math.min(3, part.full + (feel.heat > 0.6 ? 1 : 0));

      if (i === 0) this.pad(notes, at, beat * 16, feel.hush ? 0.03 : 0.026 + feel.heat * 0.01, feel.hush ? 700 : 1100 + feel.heat * 1300);
      if (feel.hush) {
        if (i === 0 || i === 3) this.play(this.hit.dum, at, i ? 0.16 : 0.26, 0.8);
      } else {
        // Maqsum: dum tek . tek dum . tek.
        const push = 0.94 + Math.random() * 0.12;
        if (full >= 1) {
          if (i === 0 || i === 8) this.play(this.hit.dum, at, 0.62 * push);
          if (i === 2 || i === 6 || i === 12) this.play(this.hit.tek, at, 0.27 * push, 1, 0.25);
          if (full >= 2 && [3, 5, 10, 11, 14, 15].includes(i)) this.play(this.hit.ka, at, (i % 2 ? 0.1 : 0.15) * push, 0.95 + Math.random() * 0.1, 0.35);
          if (last && i >= 12 && full >= 2) this.play(this.hit.tek, at, 0.16 + (i - 12) * 0.05, 1 + (i - 12) * 0.06, -0.2);
        }
        if (full >= 2) {
          this.play(this.hit.shake, at, (i % 4 === 2 ? 0.3 : i % 2 ? 0.1 : 0.17) * push, 1, -0.35);
          if (i === 4 || i === 12) this.play(this.hit.clap, at, full >= 3 ? 0.34 : 0.17, 1, 0.1);
        }
        if (full >= 3 && (i === 6 || i === 14)) this.play(this.hit.dum, at, 0.36);
        // The bass bounces between the root and the fifth.
        const line: Record<number, number> = full >= 2 ? { 0: 0, 3: 0, 6: 7, 8: 0, 11: 12, 14: 7 } : { 0: 0, 8: 0 };
        if (i in line) this.bass(bass + line[i], at, beat * (full >= 2 ? 2.4 : 6), 0.27);
        // Strummed on the off beat.
        if (full >= 2 && i % 4 === 2) notes.forEach((n, k) => this.play(this.string(n), at + k * 0.011, 0.075, 1, -0.4, beat * 1.2));
      }

      if (i % 2 === 0 && part.lead !== "none" && !feel.hush) {
        const bars = part.tune[b].split(" ");
        const k = i / 2;
        const n = bars[k];
        if (n !== "." && n !== "-") {
          let hold = 1;
          while (bars[k + hold] === "-") hold += 1;
          const m = midi(n);
          const len = beat * 2 * hold;
          if (part.lead !== "ney") {
            this.play(this.string(m), at, 0.3, 1, 0.12, len, true);
            this.play(this.string(m + 12), at + 0.004, 0.09, 1, 0.2, len);
            // Long notes are picked again and again, as a saz player would.
            if (hold >= 2) for (let r = 1; r < hold * 2; r += 1) this.play(this.string(m), at + r * beat, r % 2 ? 0.12 : 0.18, 1, 0.12, beat);
          }
          if (part.lead !== "saz") this.ney(m + (part.lead === "both" ? 12 : 0), at, len * 0.95, part.lead === "both" ? 0.045 : 0.13);
        }
      }
      this.step += 1;
      this.next += beat;
    }
  }
}
