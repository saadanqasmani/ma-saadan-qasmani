import type { Engine, GameEvent } from "./engine";
import { kitOf } from "@/lib/play/fight/rules";
import { Synth } from "./synth";

/*
 * A darbuka-ish groove in a Hijaz scale that speeds up with the race, a
 * whistle, and everything that can happen to a runner.
 */
export class Sound extends Synth {
  private lastWhistle = 0;
  private lastFoot = 0;

  constructor(private g: Engine) {
    super();
  }

  protected music() {
    const ac = this.ac;
    if (!ac || ac.state !== "running") return;
    if (this.next < ac.currentTime - 0.5) this.next = ac.currentTime;
    const calm = this.g.quiz || this.g.winner;
    const high = (this.g.me?.trip ?? 0) > 0;
    const beat = 60 / (118 + Math.max(0, Math.min(60, this.g.t * 0.35))) / 4;
    // Hijaz: the scale that says "somewhere past the bridge".
    const scale = [0, 1, 4, 5, 7, 8, 10, 12];
    const tune = [0, 2, 3, 2, 1, 0, 1, 2, 4, 3, 2, 3, 5, 4, 3, 1, 4, 5, 7, 5, 4, 3, 2, 3, 2, 1, 2, 1, 0, 0, 1, 0];
    while (this.next < ac.currentTime + 0.18) {
      const i = this.step % 16;
      const at = this.next;
      if (!calm) {
        if (i === 0 || i === 6 || i === 8) this.tone(130, 48, 0.2, 0.5, "sine", at);
        if (i === 3 || i === 10 || i === 12) this.hiss(2300, 0.05, 0.22, at);
        if (i % 2 === 0) this.hiss(7500, 0.025, 0.07, at);
        const root = [110, 110, 98, 116.5][Math.floor(this.step / 32) % 4];
        if (i % 4 === 0 || i === 6) this.tone(root / 2, root / 2, 0.16, 0.24, "triangle", at);
        if (i % 2 === 0 && this.g.t > -4) {
          const n = tune[Math.floor(this.step / 2) % tune.length];
          const f = 293.7 * 2 ** (scale[n] / 12) * (high ? 1 + Math.sin(this.step * 0.7) * 0.03 : 1);
          this.tone(f, f * (high ? 0.94 : 0.995), 0.17, 0.07, "sawtooth", at);
          // A second voice joins once it gets serious, and a clap on the back beat.
          if (this.g.t > 25) this.tone(f * 1.5, f * 1.49, 0.12, 0.028, "square", at);
        }
        if (this.g.t > 12 && (i === 4 || i === 12)) this.hiss(1500, 0.09, 0.2, at, 1100);
        if (i === 0 && this.step % 32 === 0) for (const m of [1, 1.26, 1.5]) this.tone(root * 2 * m, root * 2 * m, 1.6, 0.028, "triangle", at);
      } else if (this.g.quiz && i % 8 === 0) this.tone(i ? 740 : 880, i ? 740 : 880, 0.06, 0.12, "square", at);
      this.step += 1;
      this.next += beat;
    }
  }

  /** Every pickup announces itself, so you know what you have without looking. */
  private picked(item: string, now: number) {
    const run = (notes: number[], gap: number, len: number, vol: number, type: OscillatorType) => notes.forEach((f, i) => this.tone(f, f, len, vol, type, now + i * gap));
    switch (item) {
      // A bottle top, and the fizz.
      case "beer": this.tone(1900, 700, 0.06, 0.25, "square"); return this.hiss(5200, 0.5, 0.2, now + 0.05, 2600);
      // A lighter, twice, then a long breath in.
      case "smoke": this.hiss(3800, 0.04, 0.4); this.hiss(3800, 0.04, 0.4, now + 0.14); return this.hiss(500, 0.6, 0.25, now + 0.26, 1800);
      case "elaichi": this.hiss(2600, 0.05, 0.5); return run([740, 622, 740, 932], 0.07, 0.11, 0.16, "triangle");
      case "raita": this.hiss(500, 0.16, 0.5, 0, 1500); return this.tone(240, 520, 0.2, 0.25);
      case "chili": this.hiss(900, 0.7, 0.35, 0, 5000); return this.tone(160, 1300, 0.6, 0.25, "sawtooth");
      case "nazar": return run([784, 1175, 1568, 2349], 0.055, 0.45, 0.13, "sine");
      case "pickle": this.hiss(900, 0.12, 0.4); return run([330, 294, 247, 196], 0.1, 0.14, 0.24, "square");
      case "brownie": for (let i = 0; i < 6; i += 1) this.tone(360 + (i % 2) * 130, 300, 0.2, 0.17, "sine", now + i * 0.11); return;
      case "soap": this.tone(420, 1900, 0.16, 0.2); return this.tone(1700, 260, 0.45, 0.2, "sine", now + 0.15);
      default: return run([660, 990], 0.09, 0.14, 0.2, "triangle");
    }
  }
  private thrown(item: string, now: number) {
    this.hiss(700, 0.35, 0.3, 0, 2400);
    if (item === "beer") for (let i = 0; i < 4; i += 1) this.tone(1300 + i * 130, 1100, 0.05, 0.1, "triangle", now + i * 0.08);
    if (item === "smoke") this.hiss(300, 0.9, 0.4, now, 900);
    if (item === "elaichi") this.tone(900, 2300, 0.22, 0.12, "triangle");
    if (item === "raita") this.tone(300, 760, 0.3, 0.2);
  }

  private whistle() {
    for (let i = 0; i < 9; i += 1) this.tone(2350 + (i % 2) * 170, 2380, 0.05, 0.1, "square", this.ac!.currentTime + i * 0.045);
  }

  /** Their own throat: Nada squeaks, Pleeboo rumbles. */
  private gasp(kind: "hup" | "ow") {
    const m = this.g.me;
    if (!m) return;
    const hz = kitOf(m.look).throat * (0.94 + Math.random() * 0.12);
    if (kind === "hup") this.voice(hz, hz * 1.25, 0.12, 0.13, ["a", "e"]);
    else this.voice(hz * 1.4, hz * 0.75, 0.34, 0.28, ["a", "u"]);
  }

  tick() {
    const m = this.g.me;
    if (!this.live || !this.ac || !m || m.out || this.g.quiz || this.g.t < 0) return;
    const now = this.ac.currentTime;
    // Shoes on cobbles.
    if (m.y <= 0 && m.stumble <= 0 && m.slide <= 0 && now - this.lastFoot > 0.19) {
      this.lastFoot = now;
      const k = kitOf(m.look).weight;
      this.tone(130 / k, 62, 0.045, 0.09 * k);
      this.hiss(1900 / k, 0.03, 0.09, 0, 900);
    }
    if (this.g.t < 2) return;
    if (this.g.lead < 1.8 && now - this.lastWhistle > 2.2) {
      this.lastWhistle = now;
      this.whistle();
    }
  }

  play(e: GameEvent) {
    if (!this.ac || this.ac.state !== "running") return;
    const now = this.ac.currentTime;
    if ("who" in e && !e.who.me && !["arrested", "win", "tick", "go", "hit"].includes(e.e)) return;
    switch (e.e) {
      case "tick": return this.tone(440, 440, 0.16, 0.3, "square");
      case "go": return this.tone(880, 880, 0.5, 0.3, "square");
      case "jump": this.gasp("hup"); return this.tone(260, 620, 0.17, 0.16, "triangle");
      case "land": return this.tone(120, 60, 0.08, 0.2);
      case "slide": return this.hiss(900, 0.35, 0.22, 0, 300);
      case "spin": return this.hiss(500, 0.3, 0.3, 0, 2600);
      case "move": return this.hiss(1500, 0.08, 0.1, 0, 2400);
      case "shove": this.hiss(600, 0.12, 0.4, 0, 200); return this.tone(180, 90, 0.12, 0.3, "square");
      case "plate": return this.tone(980 + (this.g.plates % 6) * 90, 1500, 0.09, 0.12, "triangle");
      case "treat": return [0, 4, 7, 12].forEach((n, i) => this.tone(523 * 2 ** (n / 12), 523 * 2 ** (n / 12), 0.2, 0.18, "triangle", now + i * 0.07));
      case "pad": return this.tone(180, 1100, 0.5, 0.2, "sawtooth");
      case "smash": this.hiss(700, 0.22, 0.6, 0, 200); return this.tone(210, 70, 0.12, 0.3, "square");
      case "crash": this.gasp("ow"); this.hiss(400, 0.35, 0.8, 0, 90, "lowpass"); return this.tone(150, 40, 0.3, 0.5, "sawtooth");
      case "boom": this.hiss(900, 0.9, 1, 0, 50, "lowpass"); return this.tone(110, 25, 0.8, 0.8);
      case "pick":
        return this.picked(e.item, now);
      case "throw": return this.thrown(e.flight.item, now);
      case "hit":
        // Somebody else's bad luck, from down the road.
        if (!e.who.me) return e.result === "hit" ? this.tone(520, 190, 0.22, 0.07, "square") : undefined;
        if (e.result === "batted") return this.tone(1300, 500, 0.15, 0.3, "square");
        if (e.result !== "hit") return this.tone(500, 900, 0.2, 0.2, "triangle");
        if (e.item === "beer") {
          // Clink, glug, glug, glug, and then what always follows.
          this.tone(2400, 2300, 0.25, 0.16);
          for (let i = 0; i < 6; i += 1) this.tone(170 + i * 14, 320, 0.13, 0.3, "sine", now + 0.3 + i * 0.32);
          this.tone(150, 72, 0.6, 0.32, "sawtooth", now + 2.7);
          return;
        }
        if (e.item === "smoke") return this.hiss(400, 1.4, 0.4, 0, 1400);
        if (e.item === "raita") return this.hiss(1200, 0.3, 0.6, 0, 200);
        return this.tone(700, 200, 0.4, 0.3, "square");
      case "caught": this.whistle(); return this.tone(300, 90, 0.5, 0.3, "sawtooth");
      case "right": return [0, 7, 12].forEach((n, i) => this.tone(587 * 2 ** (n / 12), 587 * 2 ** (n / 12), 0.2, 0.22, "triangle", now + i * 0.08));
      case "wrong": return [0, -3, -7].forEach((n, i) => this.tone(294 * 2 ** (n / 12), 280 * 2 ** (n / 12), 0.35, 0.3, "sawtooth", now + i * 0.24));
      case "arrested": return this.whistle();
      case "win": return [0, 4, 7, 12, 7, 12, 16].forEach((n, i) => this.tone(440 * 2 ** (n / 12), 440 * 2 ** (n / 12), 0.28, 0.22, "square", now + i * 0.12));
    }
  }
}
