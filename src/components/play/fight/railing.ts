import { lineFor, type Topic } from "@/lib/play/fight/commentary";
import { DROPS, FLASH } from "@/lib/play/fight/rules";
import type { Engine, Fighter, FightEvent } from "./engine";

/*
 * Somebody at the railing who cannot keep it to themselves. Every spectator's
 * phone decides what its own person says, and tells the others.
 */

/** How often it is worth saying something about it, and how long it has to have been quiet first. */
const WORTH: Record<Topic, [number, number]> = {
  start: [0.9, 0], hit: [0.3, 4.5], block: [0.2, 6], combo: [0.8, 3], low: [1, 2.5], power: [1, 1], foil: [1, 1], pick: [0.6, 3.5], tag: [0.7, 2.5], ko: [1, 0.5], win: [1, 0.5], lull: [1, 7],
};

export class Railing {
  /** Seconds since anybody at the railing said anything, me included. */
  private quiet = 3;
  /** Seconds since anything happened in the ring. */
  private still = 0;
  private said: string[] = [];
  private low = new Set<string>();
  private run = { seat: -1, n: 0, at: 0 };
  private due: { at: number; topic: Topic; a: Fighter; b: Fighter } | null = null;
  private life = 0;
  private off: () => void;

  constructor(private g: Engine, private look: () => string | undefined, private name: (f: Fighter) => string, private say: (text: string) => void) {
    this.off = g.on((e) => this.saw(e));
  }

  /** Somebody else is talking. */
  heard() { this.quiet = 0; }

  private note(topic: Topic, a: Fighter, b: Fighter, after = 0.35) {
    const [odds, rest] = WORTH[topic];
    if (this.quiet < rest || Math.random() > odds || !this.look()) return;
    // The bigger news wins.
    if (this.due && WORTH[this.due.topic][1] <= rest) return;
    this.due = { at: this.life + after + Math.random() * 0.4, topic, a, b };
  }

  private saw(e: FightEvent) {
    const g = this.g;
    if (e.e === "fight") { this.low.clear(); this.note("start", g.f[0], g.f[1], 0.8); }
    if (e.e === "hit") {
      this.still = 0;
      if (e.blocked) return this.note("block", e.by, e.who);
      this.run = this.run.seat === e.by.seat && this.life - this.run.at < 1.2 ? { seat: e.by.seat, n: this.run.n + 1, at: this.life } : { seat: e.by.seat, n: 1, at: this.life };
      if (e.who.hp < 25 && e.who.hp > 0 && !this.low.has(e.who.id)) { this.low.add(e.who.id); return this.note("low", e.by, e.who); }
      if (this.run.n === 4) return this.note("combo", e.by, e.who);
      if (e.dmg > 5) this.note("hit", e.by, e.who);
    }
    // Once the picture is back from their face.
    if (e.e === "super") this.note("power", e.who, g.other(e.who), FLASH + 0.5);
    if (e.e === "foil") this.note("foil", e.by, e.who);
    if (e.e === "pick" && DROPS[e.kind]) this.note("pick", e.who, g.other(e.who));
    if (e.e === "tag") this.note("tag", e.who, g.other(e.who));
    if (e.e === "ko") this.note("ko", g.other(e.who), e.who, 0.9);
    if (e.e === "win") this.note("win", e.who, g.other(e.who), 1.2);
  }

  tick(dt: number) {
    this.life += dt;
    this.quiet += dt;
    this.still = this.g.stage === "fight" && !this.g.special ? this.still + dt : 0;
    if (this.still > 5) { this.still = 0; this.note("lull", this.g.f[0], this.g.f[1]); }
    const d = this.due;
    if (!d || this.life < d.at) return;
    this.due = null;
    const look = this.look();
    if (!look || this.quiet < 0.5) return;
    this.quiet = 0;
    this.say(lineFor(look, d.topic, this.name(d.a), this.name(d.b), this.said));
  }

  /** Because they felt like it. */
  aloud(text: string) { this.quiet = 0; this.due = null; this.say(text); }

  stop() { this.off(); }
}
