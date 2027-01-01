import {
  ATTACKS, BENCH, BODY, CPU, P2, DROP_STAYS, dropsFor, EDGE, ENTRANCE, HP, kitOf, OVER, READY, ROUND_SECONDS, specialsOf, superOf, TAG_REST, TAG_SECONDS, TAG_WAIT, WINS, XP,
  type AttackId, type Drop, type DropId, type Kit, Fingers, GRAB, patience, THUD, type Grab } from "@/lib/play/fight/rules";
import { finOf, meAt, roomOf, themAt, type Spot } from "./finishers";
import { castOf } from "@/lib/play/race/cast";
import type { Mood } from "@/lib/play/race/moods";

/*
 * One phone's fight. It owns its own fighter (and the computer's, if there is
 * one) and keeps a best guess of the other. A blow is called by whoever threw
 * it and paid for by whoever took it, so neither ever waits for the other.
 * It knows nothing about pixels: the arena draws it, the buttons feed it.
 */

/** `by`: whose phone runs them, when it is not their own. */
export type Corner = { id: string; name: string; color: number; look: string; by?: string };
export type Stage = "enter" | "ready" | "fight" | "over" | "done";

type StateMsg = {
  /** `z` is the clock, for anybody who came in late. */
  k: "s"; z?: number; i: number; r: number; l: [number, number]; x: number; y: number; v: number; w: number; h: number; p: number;
  /** What they are doing: which move, how many so far, how far into it. */
  a: AttackId | ""; n: number; t: number; f: number; g: number; c: number;
  /** Two against two: how much is left of whoever is resting, or -1 for nothing. */
  b?: number;
};
/** `b`: straight through their guard. */
type HitMsg = { k: "h"; i: number; a: AttackId; d: number; r: number; b?: 1 };
/** `m`: which of their specials, for those with a choice. */
type SuperMsg = { k: "u"; i: number; r: number; x: number; b: boolean; m?: string };
type PickMsg = { k: "p"; i: number; id: string };
type EndMsg = { k: "ko"; i: number; r: number; t: boolean };
/** Two against two: they swap, `h` being what the one stepping out has left. The one resting wants in. The one resting is still there. */
type TagMsg = { k: "t"; i: number; h: number };
type CallMsg = { k: "c"; i: number };
type BenchMsg = { k: "b"; i: number; n: number };
/** `j`: how many times that side has swapped, which also says who of them is in. `o`: the same for the side being hit. */
/** The developer has something to say to whoever is holding the phone. */
export type WallMsg = { k: "w"; i: number; r: number };
export type Msg = (StateMsg | HitMsg | SuperMsg | PickMsg | EndMsg | TagMsg | CallMsg | BenchMsg | WallMsg) & { j?: number; o?: number };

const F = { block: 1, crouch: 2, stun: 4, down: 8, hot: 16, charm: 32, air: 64 };

export type Fighter = Corner & {
  seat: 0 | 1;
  kit: Kit;
  /** This phone decides what happens to them. */
  mine: boolean;
  cpu: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Gathering to jump: seconds until they leave the ground, and which way. */
  prep: number;
  toward: number;
  face: 1 | -1;
  hp: number;
  /** What the bar shows trailing behind the truth. */
  ghost: number;
  xp: number;
  act: AttackId | null;
  actT: number;
  acts: number;
  landed: boolean;
  combo: number;
  comboT: number;
  block: boolean;
  crouch: boolean;
  stun: number;
  hurtBy: AttackId | null;
  down: number;
  safe: number;
  hot: number;
  charm: boolean;
  /** Which of their specials is up next. */
  ace: number;
  losses: number;
  /** Blows taken, so that old news cannot heal anybody. */
  taken: number;
  heard: number;
  walk: number;
  /** In somebody's hands, or with somebody in theirs: how far into it. */
  held: Hold | null;
  grab: Hold | null;
  /** Seconds since they last did anything at all. */
  still: number;
  /** Which way the last blow turned them: 1 to their left, -1 to their right. */
  side: number;
  /** The last thing their own phone said about where they are. */
  net?: { x: number; y: number; vx: number; vy: number; at: number } | null;
  /** Two against two: first or second of the pair, whether they are finished for tonight, and how far back from the ring (0 to 1). */
  slot?: 0 | 1;
  beaten?: boolean;
  back?: number;
};

/** `at`: where the one doing it stood when it began. */
export type Hold = { t: number; k: Grab; look: string; at: number };

export type Special = { by: Fighter; to: Fighter; t: number; dur: number; at: number; next: number; said: number; id: string };

export type FightEvent =
  | { e: "swing"; who: Fighter; a: AttackId }
  | { e: "hit"; who: Fighter; by: Fighter; a: AttackId; dmg: number; blocked: boolean; saved?: boolean }
  | { e: "jump" | "land" | "step" | "down" | "rise" | "full" | "enter" | "win" | "dash" | "thud"; who: Fighter }
  /** `more`: their partner is coming in for them. */
  | { e: "ko"; who: Fighter; more?: boolean }
  | { e: "tag"; who: Fighter; from: Fighter }
  | { e: "call"; who: Fighter }
  | { e: "pick"; who: Fighter; kind: DropId }
  | { e: "drop"; drop: Drop }
  | { e: "super"; who: Fighter; id: string }
  | { e: "beat"; who: Fighter; i: number; last: boolean; soft?: boolean }
  | { e: "finisher" | "smoke"; who: Fighter }
  | { e: "knock"; who: Fighter; by: Fighter; spot: Spot; last: boolean }
  | { e: "foil"; who: Fighter; by: Fighter }
  | { e: "wall"; who: Fighter }
  | { e: "say"; who: Fighter; text: string; long: number; double?: boolean; lang?: string; /** Seconds until the next line of the script. */ room?: number; /** Only if nobody is speaking. */ small?: boolean; /** To be read, not heard. */ quiet?: boolean }
  | { e: "round"; n: number; last: boolean }
  | { e: "fight" | "timeup" | "perfect" }
  | { e: "tick"; n: number };

export type Pad = { x: -1 | 0 | 1; y: -1 | 0 | 1; block: boolean };
/** Left punch, right punch, left kick, right kick. */
export type Press = "lp" | "rp" | "lk" | "rk" | "power" | "jump";

type Options = {
  /** Two corners, or four in pairs. */
  corners: Corner[]; meId: string; seed: number; startAt: number; round: number; saveKey: string;
  send: (m: Msg, to: "duel" | "watch") => void;
  onLost: (id: string) => void;
  onQuiet: (id: string) => void;
};

export const GRAVITY = 31;
/** Turning round, up to the glass, what they have to say, and back to work: seconds. */
export const WALL = { turn: 0.5, there: 2.5, talk: 3.1, back: 7.3, end: 9.4 };
const HERS = new Set(["lilichka", "nada", "hafsa", "aasiya", "assel", "lulu", "mujahid"]);
const START = 2.6;
const brain = () => ({ think: 0, plan: "" as "" | "in" | "out" | "wait", guard: 0, string: 0 });
const home = (seat: number) => (seat ? BENCH : -BENCH);

/** Where somebody being thrown is, from the one throwing: ahead of them, and up. */
export function carried(k: Grab, t: number): [number, number] {
  const u = Math.min(1, t / THUD);
  const up = Math.sin(Math.min(1, Math.max(0, (u - 0.2) / 0.8)) ** (k === "slam" ? 1.5 : 1.1) * Math.PI);
  const s = u * u * (3 - 2 * u);
  if (k === "slam") return [0.85 - 1.35 * Math.min(1, u * 1.8) + Math.max(0, u - 0.7) * 3.2, up * 1.65];
  if (k === "hip") return [0.75 - 0.75 * Math.min(1, u * 2.2) + Math.max(0, u - 0.6) * 2.4, up * 1.15];
  return [0.7 + s * 0.35, up * 0.6];
}

export class Engine {
  readonly f: [Fighter, Fighter];
  readonly me: Fighter | null;
  /** Everybody, pair by pair. Whoever is in `f` is the one fighting. */
  readonly teams: [Fighter[], Fighter[]];
  readonly tag: boolean;
  /** Seconds in a round, and rounds to win. */
  readonly length: number;
  readonly need: number;
  /** How often each side has swapped, when they last did, and when a partner is due in for somebody on the floor. */
  private swaps = [0, 0];
  private since = [-99, -99];
  private due = [0, 0];
  private wants = [-99, -99];
  /** When whoever is resting last asked to be let in. */
  readonly calls = [-99, -99];
  t = -1;
  stage: Stage = "enter";
  /** Seconds into this stage. */
  st = 0;
  round = 1;
  clock = ROUND_SECONDS;
  special: Special | null = null;
  /** Everything stops, and one of them walks up to the glass. */
  aside: { by: Fighter; to: Fighter; t: number; said: boolean } | null = null;
  private walled = false;
  private readonly wallAt = 14 + Math.random() * 10;
  /** Since when it has been waiting for a good moment. */
  private wallDue: number | null = null;
  drops: Drop[] = [];
  gone = new Set<string>();
  winner: Fighter | null = null;
  roundWinner: Fighter | null = null;
  /** The world holds its breath when something lands. */
  hold = 0;
  slow = 1;
  pad: Pad = { x: 0, y: 0, block: false };
  /** The other half of the keyboard. */
  pad2: Pad = { x: 0, y: 0, block: false };
  readonly pal: Fighter | null;
  /** `step`: how far into their combo this tap is, if it is part of one. */
  private presses: { what: Press; at: number; seat: number; step: number }[] = [];
  private fingers = [new Fingers(), new Fingers()];
  /** Which hand each of them hit with last. */
  private hand: [Press, Press] = ["jump", "jump"];
  /** How far into their combo each of them is, since when, and how much of it landed. */
  readonly run = [{ n: 0, at: 0, hits: 0 }, { n: 0, at: 0, hits: 0 }];
  private listeners = new Set<(e: FightEvent) => void>();
  private entered = 0;
  private lastTick = 11;
  private lastSave = 0;
  private quiet = 0;
  private feels = new Map<number, { mood: Mood; until: number }>();
  life = 0;
  private brains = [brain(), brain()];
  private mail = [{ duel: 0, watch: 0, key: "", dirty: false }, { duel: 0, watch: 0, key: "", dirty: false }];
  private toldLost = false;

  /** How many are watching over the slower channel. They come and go. */
  watchers = 0;

  constructor(private o: Options) {
    this.tag = o.corners.length === 4;
    this.length = this.tag ? TAG_SECONDS : ROUND_SECONDS;
    this.need = this.tag ? 1 : WINS;
    this.clock = this.length;
    const make = (c: Corner, seat: 0 | 1, slot: 0 | 1 = 0): Fighter => ({
      ...c, seat, slot, beaten: false, back: slot, kit: kitOf(c.look), mine: this.tag ? (c.by ?? c.id) === o.meId : c.id === o.meId || ((c.id === CPU || c.id === P2) && o.corners.some((q) => q.id === o.meId)), cpu: c.id === CPU || Boolean(c.by),
      x: slot ? home(seat) : seat ? START : -START, y: 0, vx: 0, vy: 0, prep: 0, toward: 0, face: seat ? -1 : 1, hp: HP, ghost: HP, xp: 0, act: null, actT: 0, acts: 0, landed: false, combo: 0, comboT: 0,
      block: false, crouch: false, stun: 0, hurtBy: null, down: 0, safe: 0, hot: 0, charm: false, ace: 0, losses: 0, taken: 0, heard: 0, walk: 0, held: null, grab: null, still: 0, side: 1,
    });
    const c = o.corners;
    this.teams = this.tag ? [[make(c[0], 0), make(c[1], 0, 1)], [make(c[2], 1), make(c[3], 1, 1)]] : [[make(c[0], 0)], [make(c[1], 1)]];
    this.f = [this.teams[0][0], this.teams[1][0]];
    this.me = this.teams.flat().find((x) => x.id === o.meId) ?? null;
    this.pal = this.me ? (this.f.find((x) => x.id === P2) ?? null) : null;
    for (const f of [this.me, this.pal]) if (f) try { f.ace = Number(localStorage.getItem(`play:ace:${f.look}`)) || 0; } catch { /* the first one, then */ }
    this.resume();
  }

  on(fn: (e: FightEvent) => void) {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }
  other(f: Fighter) {
    return this.f[f.seat ? 0 : 1];
  }

  /* --- two against two ------------------------------------------------------------------ */

  partner(f: Fighter): Fighter | null {
    return this.tag ? this.teams[f.seat][f.slot ? 0 : 1] : null;
  }
  /** In the ring, not on the bench. */
  isIn(f: Fighter) {
    return this.f[f.seat] === f;
  }
  /** Seconds until this side can swap again, or null if there is nobody left to swap with. */
  tagIn(f: Fighter): number | null {
    const p = this.partner(f);
    return !p || p.beaten || f.beaten ? null : Math.max(0, TAG_WAIT - (this.life - this.since[f.seat]));
  }
  /** One button for both of them: whoever is in steps out, whoever is resting asks to be let in. */
  swapOrCall(who = this.me) {
    if (!this.tag || !who || who.cpu || this.stage !== "fight") return;
    if (this.isIn(who)) { this.wants[who.seat] = this.life; return; }
    if (who.beaten || this.life - this.calls[who.seat] < 1.5) return;
    this.calls[who.seat] = this.life;
    this.tell({ k: "c", i: who.seat });
    this.emit({ e: "call", who });
  }
  /** Nobody gets away in the middle of a blow, theirs or anybody else's. */
  private canTag(f: Fighter) {
    return this.stage === "fight" && !this.special && this.isIn(f) && this.tagIn(f) === 0 && this.free(f) && f.y <= 0 && f.prep <= 0 && f.hp > 0;
  }
  private handOver(f: Fighter) {
    this.swap(f.seat);
    this.tell({ k: "t", i: f.seat, h: Math.round(f.hp) });
  }
  private swap(seat: 0 | 1) {
    const was = this.f[seat], now = this.partner(was)!, v = this.f[seat ? 0 : 1];
    this.swaps[seat] += 1;
    this.since[seat] = this.life;
    this.due[seat] = 0;
    this.wants[seat] = this.calls[seat] = -99;
    this.presses = this.presses.filter((p) => p.seat !== seat);
    this.hand[seat] = "jump";
    Object.assign(this.run[seat], { n: 0, at: 0, hits: 0 });
    this.fingers[seat].clear();
    this.brains[seat] = brain();
    this.owed[seat] = 0;
    this.feels.delete(seat);
    this.mail[seat].dirty = true;
    this.special = this.aside = null;
    if (was.held) v.grab = null;
    if (was.grab) v.held = null;
    const still = { act: null, block: false, crouch: false, stun: 0, vx: 0, vy: 0, y: 0, prep: 0, held: null, grab: null, net: null, hot: 0, combo: 0 };
    const x = Math.max(-EDGE, Math.min(EDGE, was.x - was.face * 1.2));
    Object.assign(was, still, was.beaten ? { x: home(seat), back: 1, down: 99 } : { back: 0, down: 0 });
    // In over the top of them.
    const face = v.x >= x ? 1 : -1;
    Object.assign(now, still, { x, y: 2.5, vy: 0.5, vx: face * 2.5, face, down: 0, safe: 0.9, back: 0, still: 0, ghost: now.hp });
    this.f[seat] = now;
    this.emit({ e: "tag", who: now, from: was });
  }
  /** Whoever is resting: back to the bench, and their breath back. */
  private rest(f: Fighter, dt: number) {
    if (f.beaten) return;
    const d = home(f.seat) - f.x;
    f.vx = Math.abs(d) < 0.05 ? 0 : Math.max(-5, Math.min(5, d * 5));
    f.x += f.vx * dt;
    f.walk += Math.abs(f.vx) * dt * 1.15;
    f.back = Math.min(1, (f.back ?? 1) + dt * 1.6);
    f.face = Math.abs(f.vx) > 0.8 ? (f.vx > 0 ? 1 : -1) : f.seat ? -1 : 1;
    if (this.stage === "fight" && !this.special) f.hp = Math.min(HP, f.hp + TAG_REST * dt);
  }
  private corners(dt: number) {
    for (const f of [...this.f]) {
      this.rest(this.partner(f)!, dt);
      if (this.stage === "fight" && this.due[f.seat] && this.life >= this.due[f.seat] && !this.special && !f.held && !this.other(f).grab) this.swap(f.seat);
    }
    if (this.stage === "fight" && this.slow < 1) this.slow = Math.min(1, this.slow + dt * 0.9);
  }
  /** One of the pair is finished. Their partner is on the way. */
  private fall(f: Fighter) {
    f.beaten = true; f.hp = 0; f.down = 99; f.act = null;
    if (!f.held) { f.vy = 7; f.y = 0.01; f.vx = this.other(f).face * 4.5; }
    this.slow = 0.3; this.hold = 0.2;
    this.due[f.seat] = this.life + 2.6;
    this.mail[f.seat].dirty = true;
    this.emit({ e: "ko", who: f, more: true });
    this.save(true);
  }
  /** Somebody walked out, or came back: who runs whom from here on. */
  staff(corners: Corner[]) {
    if (!this.tag) return;
    for (const c of corners) {
      const f = this.teams.flat().find((q) => q.id === c.id);
      if (!f || f.by === c.by) continue;
      f.by = c.by;
      f.cpu = Boolean(c.by);
      f.mine = (c.by ?? c.id) === this.o.meId;
      f.net = null;
      f.heard = this.life;
      this.mail[f.seat].dirty = true;
    }
  }
  /** Brings a side up to date with what its own phones say. False: this is old news. */
  private catchUp(seat: 0 | 1, count: number | undefined) {
    if (!this.tag || count === undefined) return true;
    if (count < this.swaps[seat]) return false;
    if (this.stage !== "fight") return count === this.swaps[seat];
    while (this.swaps[seat] < count) this.swap(seat);
    return true;
  }

  /* --- feelings ------------------------------------------------------------------------ */

  private stir(f: Fighter, mood: Mood, seconds: number) {
    this.feels.set(f.seat, { mood, until: this.life + seconds });
  }
  private emit(e: FightEvent) {
    switch (e.e) {
      case "hit":
        if (e.saved) this.stir(e.who, "smug", 1);
        else if (e.blocked) this.stir(e.who, "fierce", 0.6);
        else {
          this.stir(e.who, ATTACKS[e.a].fells ? "shocked" : ATTACKS[e.a].heavy ? "dizzy" : "hurt", ATTACKS[e.a].heavy ? 1.3 : 0.8);
          this.stir(e.by, ATTACKS[e.a].fells ? "smug" : "fierce", 1.1);
        }
        break;
      case "swing": this.stir(e.who, "fierce", 0.7); break;
      case "pick": this.stir(e.who, e.kind === "mirchi" ? "fierce" : "happy", 1.6); break;
      case "full": this.stir(e.who, "proud", 1.6); break;
      case "beat": this.stir(e.who, "hurt", 0.9); break;
      case "rise": this.stir(e.who, "dizzy", 1.1); break;
    }
    this.listeners.forEach((fn) => fn(e));
  }
  mood(f: Fighter): Mood {
    if (this.stage === "over" || this.stage === "done") {
      const w = this.stage === "done" ? this.winner : this.roundWinner;
      if (w === f) return castOf(f.look).sad ? "smug" : this.st % 5 < 2.6 ? "happy" : "proud";
      if (this.tag && w && w.seat === f.seat) return f.beaten ? "dizzy" : "happy";
      return this.st < 1.6 ? "out" : "crying";
    }
    if (this.tag && !this.isIn(f)) return f.beaten ? "dizzy" : f.hp < 30 ? "tired" : castOf(f.look).rests;
    const s = this.special;
    if (s) return s.by === f ? (s.t < 1 ? "proud" : "fierce") : s.t < 1.2 ? "shocked" : "scared";
    const now = this.feels.get(f.seat);
    if (now && now.until > this.life) return now.mood;
    if (f.down > 0) return "dizzy";
    if (this.stage === "enter" || this.stage === "ready") return castOf(f.look).rests;
    if (f.block) return "fierce";
    if (f.hp < 25) return this.other(f).xp >= XP ? "scared" : "tired";
    if (this.other(f).xp >= XP && f.xp < XP) return "scared";
    if (f.hp - this.other(f).hp > 35) return "smug";
    if (this.other(f).hp - f.hp > 35) return castOf(f.look).sad ? "sad" : "fierce";
    return this.life % 9 < 5 ? "fierce" : castOf(f.look).rests;
  }

  /* --- what the thumbs say --------------------------------------------------------------- */

  press(what: Press, who = this.me) {
    if (!who) return;
    let step = 0;
    if (what !== "jump" && what !== "power" && this.isIn(who) && this.stage === "fight" && !this.special && !this.aside) {
      step = this.fingers[who.seat].tap(who.kit.fin.keys, what, this.life);
      Object.assign(this.run[who.seat], { n: step, at: this.life });
    }
    this.presses.push({ what, at: this.life, seat: who.seat, step });
  }
  /** The special that is up next. */
  aceOf(f: Fighter) {
    const all = specialsOf(f.look);
    return all[f.ace % all.length];
  }
  get powered() {
    const m = this.me;
    return Boolean(m && this.isIn(m) && this.stage === "fight" && m.xp >= XP && !this.special && !this.aside);
  }

  /* --- messages ------------------------------------------------------------------------------ */

  private tell(m: Msg, watch = true) {
    if (this.tag) m = { ...m, j: this.swaps[m.i], ...(m.k === "h" ? { o: this.swaps[m.i ? 0 : 1] } : {}) };
    this.o.send(m, "duel");
    if (watch && this.watchers) this.o.send(m, "watch");
  }
  private stateOf(f: Fighter): StateMsg {
    const r2 = (v: number) => Math.round(v * 100) / 100;
    return {
      k: "s", i: f.seat, r: this.round, l: [this.f[0].losses, this.f[1].losses], x: r2(f.x), y: r2(f.y), v: r2(f.vx), w: r2(f.vy), h: Math.round(f.hp), p: Math.round(f.xp), z: Math.round(this.clock),
      a: f.act ?? "", n: f.acts, t: r2(f.actT), f: f.face, g: f.taken,
      c: (f.block ? F.block : 0) | (f.crouch ? F.crouch : 0) | (f.stun > 0 ? F.stun : 0) | (f.down > 0 ? F.down : 0) | (f.hot > 0 ? F.hot : 0) | (f.charm ? F.charm : 0),
      ...(this.tag ? { j: this.swaps[f.seat], b: this.partner(f)!.beaten ? -1 : Math.round(this.partner(f)!.hp) } : {}),
    };
  }
  private post() {
    const all = this.teams.flat();
    // More phones, more ears: each says a little less often.
    const k = this.tag ? Math.max(1, new Set(all.map((x) => x.by ?? x.id)).size * 0.36) : 1;
    if (this.tag && this.life - this.waved > 2) {
      this.waved = this.life;
      if (all.some((x) => !x.mine)) for (const f of all) if (f.mine && !this.isIn(f)) this.o.send({ k: "b", i: f.seat, n: f.slot! }, "duel");
    }
    for (const f of this.f) {
      if (!f.mine) continue;
      const m = this.mail[f.seat];
      const key = `${f.act}${f.acts}${f.block}${f.crouch}${Math.sign(Math.round(f.vx))}${f.down > 0}${f.taken}${f.vy > 0}${this.round}${f.hot > 0}${f.charm}`;
      if (key !== m.key) { m.key = key; m.dirty = true; }
      const busy = Math.abs(f.vx) > 0.2 || f.y > 0 || f.act;
      // Nobody on the other end of a fight with the computer, except whoever is watching.
      const duel = all.some((x) => !x.mine);
      if (duel && this.life - m.duel > (m.dirty ? 0.085 : busy ? 0.13 : 0.45) * k) { this.o.send(this.stateOf(f), "duel"); m.duel = this.life; m.dirty = false; }
      // The free allowance is 100 a second for everyone together, and a message counts once for each who hears it.
      const every = Math.max(0.12, ((this.watchers + 1) * 2) / 42);
      if (this.watchers && this.life - m.watch > (busy || m.dirty ? every : 0.8)) { this.o.send(this.stateOf(f), "watch"); m.watch = this.life; if (!duel) m.dirty = false; }
    }
  }

  private waved = 0;

  receive(m: Msg) {
    if (!this.f[m.i]) return;
    if (this.tag) {
      const seat = m.i ? 1 : 0;
      if (m.k === "b") { const q = this.teams[seat][m.n]; if (q) q.heard = this.life; return; }
      if (m.k === "t" && m.j === this.swaps[seat] + 1 && !this.f[seat].mine) this.f[seat].hp = m.h;
      if (!this.catchUp(seat, m.j) || !this.catchUp(seat ? 0 : 1, m.o)) return;
    }
    const f = this.f[m.i];
    f.heard = this.life;
    if (m.k === "h") {
      const v = this.other(f);
      if (m.r !== this.round || this.stage !== "fight" || this.special) return;
      if (m.b) v.block = false;
      if (v.mine) this.take(v, f, m.a, m.d);
      else if (!this.me || this.tag) { this.owed[v.seat] = this.life; this.show(v, f, m.a, m.d); }
      return;
    }
    if (m.k === "w") { if (f.look === "saddy" && !f.mine && m.r === this.round && this.stage === "fight" && !this.special && !this.aside) this.turnToCamera(f); return; }
    if (m.k === "c") { this.calls[f.seat] = this.life; const p = this.partner(f); if (p) this.emit({ e: "call", who: p }); return; }
    if (f.mine || m.k === "t" || m.k === "b") return;
    if (m.k === "u") {
      if (m.r !== this.round || this.stage !== "fight") return;
      const s = this.special;
      if (m.b) { if (!s) this.foil(f); return; }
      if (s?.by === f) return;
      // Both at once: the left corner goes first, and the other keeps theirs for later.
      if (s && !(s.t < 0.9 && f.seat < s.by.seat)) return;
      if (s) s.by.xp = XP;
      this.begin(f, m.x, specialsOf(f.look).includes(m.m ?? "") ? m.m! : f.look);
      return;
    }
    if (m.k === "p") { this.collect(f, m.id); return; }
    if (m.k === "ko") { if (m.r === this.round && this.stage === "fight") this.end(f, m.t); return; }
    // Behind on the news: they have already moved on.
    if (m.r > this.round || (m.r === this.round && m.l[0] + m.l[1] > this.f[0].losses + this.f[1].losses && this.stage === "fight")) {
      this.f[0].losses = Math.max(this.f[0].losses, m.l[0]); this.f[1].losses = Math.max(this.f[1].losses, m.l[1]);
      if (m.r > this.round) { this.round = m.r; this.reset(); this.go("fight"); }
    }
    if (m.r !== this.round) return;
    if (!this.me && m.z !== undefined && this.stage === "fight" && Math.abs(m.z - this.clock) > 2.5) this.clock = m.z;
    const p = this.partner(f);
    if (p && !p.mine && m.b !== undefined) { if (m.b < 0) Object.assign(p, { beaten: true, hp: 0, down: 99 }); else p.hp = m.b; }
    if (this.special) { f.xp = m.p; return; }
    if (f.beaten) return;
    f.xp = m.p;
    if (m.g >= f.taken || this.life - (this.owed[f.seat] ?? 0) > 1.2) { f.hp = m.h; f.taken = m.g; }
    f.net = { x: m.x, y: m.y, vx: m.v, vy: m.w, at: this.life };
    f.block = Boolean(m.c & F.block); f.crouch = Boolean(m.c & F.crouch);
    f.hot = m.c & F.hot ? 1 : 0; f.charm = Boolean(m.c & F.charm);
    if (m.c & F.down && f.down <= 0) f.down = 0.9;
    if (!(m.c & F.down) && f.down > 0 && f.down < 0.8) f.down = 0;
    if (m.a && m.n !== f.acts) { f.landed = false; f.act = m.a; f.actT = m.t; f.acts = m.n; f.stun = 0; this.emit({ e: "swing", who: f, a: m.a }); }
    if (m.w > 4 && f.y <= 0 && m.y >= 0) { f.vy = m.w; f.y = Math.max(0.01, m.y); this.emit({ e: "jump", who: f }); }
  }
  private owed: number[] = [];

  /* --- blows ----------------------------------------------------------------------------------- */

  private swing(f: Fighter, a: AttackId) {
    f.act = a; f.actT = 0; f.acts += 1; f.landed = false; f.still = 0;
    if (a !== "air") f.vx = ATTACKS[a].step * f.face * (a === "sig" ? (f.kit.sig.step ?? ATTACKS.sig.step) / ATTACKS.sig.step : 1) * 2;
    this.emit({ e: "swing", who: f, a });
    if (Math.random() < 0.16 && f.mine) this.emit({ e: "say", who: f, text: f.kit.taunts[Math.floor(Math.random() * f.kit.taunts.length)], long: 0.9, small: true });
  }
  private reach(f: Fighter, a: AttackId) {
    return (a === "sig" ? (f.kit.sig.reach ?? ATTACKS.sig.reach) : ATTACKS[a].reach) * f.kit.reach;
  }
  /** Did it land? Asked only of blows thrown from this phone. */
  private strike(f: Fighter) {
    const a = f.act;
    if (!a || f.landed) return;
    const at = ATTACKS[a];
    if (f.actT < at.from || f.actT > at.to) return;
    const v = this.other(f);
    if (v.down > 0 || v.safe > 0) return;
    const d = (v.x - f.x) * f.face;
    if (d < -0.3 || d > this.reach(f, a)) return;
    if (at.high && v.crouch && !v.block) return;
    if (at.low && v.y > 0.45) return;
    if (Math.abs(v.y - f.y) > (a === "upper" ? 2.3 : 1.5)) return;
    f.landed = true;
    const dmg = Math.round((a === "sig" ? (f.kit.sig.dmg ?? at.dmg) : at.dmg) * f.kit.power * (f.hot > 0 ? 1.4 : 1) * 10) / 10;
    // Whoever has already been caught by one blow of a combo cannot hide from the end of it.
    const through = a === "fin" && v.block && this.run[f.seat].hits > 0;
    if (through) v.block = false;
    this.earn(f, dmg * 1.6 * (v.block ? 0.4 : 1));
    if (!v.block) this.run[f.seat].hits += 1;
    if (v.mine) this.take(v, f, a, dmg);
    else { this.owed[v.seat] = this.life; this.show(v, f, a, dmg); }
    this.tell({ k: "h", i: f.seat, a, d: dmg, r: this.round, ...(through ? { b: 1 as const } : {}) });
  }
  private earn(f: Fighter, n: number) {
    const was = f.xp;
    f.xp = Math.min(XP, f.xp + n);
    if (was < XP && f.xp >= XP) this.emit({ e: "full", who: f });
  }
  /** What a blow looks like and costs. For somebody else's fighter this is a guess, put right by their next message. */
  private show(v: Fighter, by: Fighter, a: AttackId, dmg: number) {
    const at = ATTACKS[a];
    const heavy = Boolean(at.heavy);
    v.taken += 1;
    by.landed = true;
    if (v.charm) {
      v.charm = false;
      this.hold = 0.08;
      this.emit({ e: "hit", who: v, by, a, dmg: 0, blocked: true, saved: true });
      return;
    }
    // Low ones go under a guard that is standing up.
    const blocked = v.block && !(at.low && !v.crouch);
    const real = blocked ? dmg * 0.15 : dmg;
    v.hp = Math.max(0, v.hp - real);
    v.act = null;
    v.vx = (at.push * (blocked ? 0.7 : 1) * by.face) / v.kit.weight;
    v.stun = blocked ? 0.08 : at.stun;
    v.hurtBy = a;
    v.grab = null;
    const grab = blocked ? undefined : a === "fin" ? "fin" : a === "sig" ? by.kit.sig.grab : undefined;
    if (grab) {
      by.grab = { t: 0, k: grab, look: by.look, at: by.x }; v.held = { ...by.grab }; by.act = null; by.vx = by.vy = by.y = 0;
      v.face = by.face === 1 ? -1 : 1;
      v.down = (grab === "fin" ? finOf(by.look).land : GRAB * THUD) + 1.35; v.vx = v.vy = v.y = 0; v.stun = 0;
    }
    v.still = 0;
    if (!grab && !blocked && (at.fells || (v.y > 0.3 && heavy))) { v.down = 1.45; v.vy = a === "upper" ? 8.4 : a === "low" ? 2.6 : 4.6; v.y = Math.max(v.y, 0.01); }
    // Walls push back.
    if (Math.abs(v.x) > EDGE - 0.3) by.vx -= by.face * at.push * 0.8;
    this.hold = blocked ? 0.04 : heavy ? 0.12 : 0.065;
    this.emit({ e: "hit", who: v, by, a, dmg: real, blocked });
    if (v.down > 0 && !grab) this.emit({ e: "down", who: v });
    if (grab === "fin") this.emit({ e: "finisher", who: by });
  }
  private take(v: Fighter, by: Fighter, a: AttackId, dmg: number) {
    if (v.safe > 0 || v.down > 0) return;
    const was = v.hp;
    this.show(v, by, a, dmg);
    this.earn(v, v.block ? was - v.hp + 1.5 : (was - v.hp) * 1.1);
    this.mail[v.seat].dirty = true;
    if (v.hp <= 0) this.lose(v, false);
  }
  /** Said once, by whoever it happened to. */
  private lose(v: Fighter, time: boolean) {
    if (this.stage !== "fight") return;
    this.tell({ k: "ko", i: v.seat, r: this.round, t: time });
    this.end(v, time);
  }

  /* --- the specials ------------------------------------------------------------------------------ */

  private power(f: Fighter) {
    const v = this.other(f);
    if (f.xp < XP || this.special || this.stage !== "fight" || f.down > 0 || v.down > 0.3 || v.hp <= 0 || f.y > 0.2) return false;
    const id = this.aceOf(f);
    const blocked = v.block, x = Math.round(((f.x + v.x) / 2) * 100) / 100;
    if (blocked) this.foil(f);
    else this.begin(f, x, id);
    // Next time the other one, even if that is in another fight.
    f.ace = (f.ace + 1) % specialsOf(f.look).length;
    if (f.mine && !f.cpu) try { localStorage.setItem(`play:ace:${f.look}`, String(f.ace)); } catch { /* then every fight starts with the first */ }
    this.tell({ k: "u", i: f.seat, r: this.round, x, b: blocked, m: id });
    return true;
  }
  /** Run into a guard: nothing happens, it is spent all the same, and they are left standing there. */
  private foil(f: Fighter) {
    const v = this.other(f);
    f.xp = 0; f.act = null; f.block = f.crouch = false;
    f.stun = 0.5; f.hurtBy = null; f.vx = -f.face * 3;
    this.hold = 0.12;
    this.emit({ e: "foil", who: v, by: f });
  }
  private begin(f: Fighter, x: number, id: string) {
    this.aside = null;
    const v = this.other(f);
    f.xp = 0;
    this.special = { by: f, to: v, t: 0, dur: superOf(id).dur, at: Math.max(-EDGE + 2.6, Math.min(EDGE - 2.6, x)), next: 0, said: 0, id };
    for (const q of this.f) Object.assign(q, { act: null, stun: 0, down: 0, block: false, crouch: false, vx: 0, vy: 0, prep: 0, net: null });
    f.face = f.x < v.x ? 1 : -1;
    v.face = f.face === 1 ? -1 : 1;
    this.emit({ e: "super", who: f, id });
  }
  private stepSpecial(dt: number) {
    const s = this.special!;
    s.t += dt;
    const { hits, lines, drains } = superOf(s.id);
    // They are put where the scene needs them.
    const k = 1 - Math.exp(-dt * 7);
    s.by.x += (s.at - s.by.face * 1.3 - s.by.x) * k;
    s.to.x += (s.at + s.by.face * 1.3 - s.to.x) * k;
    s.by.y *= 1 - k; s.to.y *= 1 - k;
    while (s.said < lines.length && s.t >= lines[s.said][0]) {
      const [at, who, text, lang] = lines[s.said];
      const until = lines[s.said + 1]?.[0] ?? Infinity;
      s.said += 1;
      const long = Math.min(until - at - 0.05, 1.3 + text.length * 0.045);
      if (who !== "b") this.emit({ e: "say", who: who === "v" ? s.to : s.by, text, long, lang, room: until - at });
      if (who.includes("b")) this.emit({ e: "say", who: s.by, text, long, lang, double: true, room: until - at });
    }
    while (s.next < hits.length && s.t >= hits[s.next][0]) {
      const last = s.next === hits.length - 1;
      const dmg = hits[s.next][1] * s.by.kit.power;
      s.to.hp = Math.max(s.to.mine ? 0 : 1, s.to.hp - dmg);
      s.to.taken += 1;
      if (drains) s.to.xp *= 1 - (s.next + 1) / hits.length;
      s.next += 1;
      this.hold = last ? 0.16 : 0.05;
      this.emit({ e: "beat", who: s.to, i: s.next - 1, last, soft: drains });
    }
    if (s.t < s.dur) return;
    this.special = null;
    s.to.down = 1; s.to.safe = 1.2;
    s.to.vx = s.by.face * 2;
    if (s.to.mine) {
      if (!drains) this.earn(s.to, 25);
      this.mail[s.to.seat].dirty = true;
      if (s.to.hp <= 0) this.lose(s.to, false);
    } else this.owed[s.to.seat] = 0;
  }

  /* --- rounds --------------------------------------------------------------------------------------- */

  private go(stage: Stage) {
    this.aside = null;
    this.stage = stage;
    this.st = 0;
    this.presses = [];
  }
  private reset() {
    for (const f of this.teams.flat()) Object.assign(f, {
      x: !this.isIn(f) ? home(f.seat) : f.seat ? START : -START, back: this.isIn(f) ? 0 : 1, beaten: false, y: 0, vx: 0, vy: 0, prep: 0, face: f.seat ? -1 : 1, hp: HP, ghost: HP, act: null, block: false, crouch: false, stun: 0, down: 0, safe: 0, hot: 0, charm: false, combo: 0, taken: 0, net: null, held: null, grab: null, still: 0, side: 1,
    });
    for (const r of this.run) r.n = r.hits = 0;
    for (const q of this.fingers) q.clear();
    for (const b of this.brains) b.string = 0;
    this.due = [0, 0];
    this.special = null;
    this.clock = this.length;
    this.gone.clear();
    this.drops = dropsFor(this.o.seed, this.round, this.length);
    this.told.clear();
    this.lastTick = 11;
    this.slow = 1;
  }
  private told = new Set<string>();
  private end(loser: Fighter, time: boolean) {
    if (this.stage !== "fight" || loser.beaten) return;
    if (!time && this.partner(loser) && !this.partner(loser)!.beaten) return this.fall(loser);
    if (!time) loser.beaten = true;
    const w = this.other(loser);
    loser.losses += 1;
    this.roundWinner = w;
    this.special = null;
    if (!time) { loser.hp = 0; loser.down = 99; loser.vy = 7; loser.y = 0.01; loser.vx = w.face * 4.5; this.slow = 0.22; this.hold = 0.2; }
    w.act = null; w.block = false;
    this.go("over");
    this.emit(time ? { e: "timeup" } : { e: "ko", who: loser });
    if (!time && w.hp >= HP && (this.partner(w)?.hp ?? HP) >= HP) this.emit({ e: "perfect" });
    this.save(true);
  }
  /** The server's word that it is over, for whoever missed the last blow. */
  settle(lostId: string | null) {
    if (!lostId || this.stage === "done") return;
    const side = this.teams.find((q) => q.some((x) => x.id === lostId));
    if (!side) return;
    const loser = this.f[side[0].seat];
    this.winner = this.roundWinner = this.other(loser);
    this.special = null;
    loser.losses = Math.max(loser.losses, this.need);
    loser.down = 99;
    if (this.stage !== "over") { this.go("over"); this.emit({ e: "ko", who: loser }); }
  }

  private stepStage(dt: number) {
    this.st += dt;
    if (this.stage === "enter") {
      const n = this.t < 0 ? 0 : Math.min(2, Math.floor(this.t / ENTRANCE) + 1);
      if (n > this.entered && n <= 2) {
        this.entered = n;
        const who = this.f[n - 1];
        if (this.t < ENTRANCE * n) { this.emit({ e: "enter", who }); this.lineAt = ENTRANCE * (n - 1) + 1.7; this.liner = who; }
      }
      if (this.liner && this.t > this.lineAt) { this.emit({ e: "say", who: this.liner, text: this.liner.kit.enters, long: 1.6 }); this.liner = null; }
      if (this.t >= ENTRANCE * 2) { this.reset(); this.go("ready"); this.emit({ e: "round", n: this.round, last: !this.tag && this.f.every((f) => f.losses === WINS - 1) }); }
    } else if (this.stage === "ready") {
      if (this.st >= READY) { this.go("fight"); this.emit({ e: "fight" }); }
    } else if (this.stage === "over") {
      this.slow += (1 - this.slow) * Math.min(1, dt * (this.st > 0.35 ? 3.5 : 0.4));
      if (this.st > 1.8 && !this.cheered) {
        this.cheered = true;
        const w = this.roundWinner!;
        const over = this.f.some((f) => f.losses >= this.need);
        this.emit({ e: "win", who: w });
        this.emit({ e: "say", who: w, text: over ? w.kit.wins : w.kit.taunts[this.round % w.kit.taunts.length], long: over ? 2.6 : 1.4 });
      }
      const beaten = this.f.find((f) => f.losses >= this.need);
      if (beaten && beaten.mine && !this.toldLost) { this.toldLost = true; this.o.onLost(beaten.id); }
      if (this.st >= OVER) {
        this.cheered = false;
        if (beaten) { this.winner = this.other(beaten); this.go("done"); return; }
        this.round += 1;
        this.reset();
        this.go("ready");
        this.emit({ e: "round", n: this.round, last: !this.tag && this.f.every((f) => f.losses === WINS - 1) });
      }
    }
  }
  private cheered = false;
  private lineAt = 0;
  private liner: Fighter | null = null;

  /* --- time -------------------------------------------------------------------------------------------- */

  step(now: number, real: number) {
    this.t = (now - this.o.startAt) / 1000;
    this.life += real;
    if (this.hold > 0) { this.hold -= real; return this.post(); }
    if (this.aside) { this.stepAside(real); this.post(); return this.listen(); }
    const dt = real * this.slow;
    if (this.stage === "over") this.stepStage(real);
    else this.stepStage(dt);
    if (this.tag) this.corners(dt);
    for (const f of this.teams.flat()) f.ghost += (f.hp - f.ghost) * Math.min(1, dt * (f.ghost > f.hp ? 2.2 : 20));
    if (this.stage === "fight" && this.special) this.stepSpecial(dt);
    else if (this.stage === "fight") this.stepRound(dt);
    for (const f of this.f) this.move(f, dt);
    if (this.stage !== "enter" && !this.special) this.apart();
    if (this.stage === "fight") this.post();
    this.listen();
    if (this.life - this.lastSave > 1) this.save();
  }

  private stepRound(dt: number) {
    this.clock = Math.max(0, this.clock - dt);
    const n = Math.ceil(this.clock);
    if (n < this.lastTick && n <= 10 && n > 0) { this.lastTick = n; this.emit({ e: "tick", n }); }
    const gone = this.length - this.clock;
    for (const d of this.drops) if (gone >= d.at && !this.told.has(d.id)) { this.told.add(d.id); if (gone < d.at + 1) this.emit({ e: "drop", drop: d }); }
    if (this.clock <= 0) {
      const [a, b] = this.f;
      const left = (f: Fighter) => f.hp + (this.partner(f)?.hp ?? 0);
      const loser = left(a) !== left(b) ? (left(a) < left(b) ? a : b) : a.xp !== b.xp ? (a.xp < b.xp ? a : b) : this.f[this.o.seed % 2];
      // The left corner calls it. If they have gone quiet, the right does.
      this.late += dt;
      if (a.mine || (b.mine && this.late > 2)) { this.tell({ k: "ko", i: loser.seat, r: this.round, t: true }); this.end(loser, true); }
      return;
    }
    this.late = 0;
    if (this.tag) for (const f of [...this.f]) {
      if (!f.mine || !this.canTag(f)) continue;
      const p = this.partner(f)!;
      if (f.cpu ? this.life - this.calls[f.seat] < 4 || (f.hp < 40 && p.hp > f.hp + 20 && Math.random() < dt * 0.6) : this.life - this.wants[f.seat] < 0.6) this.handOver(f);
    }
    this.breakWall(gone);
    if (this.aside) return;
    if (this.me && !this.me.cpu && this.isIn(this.me)) this.drive(this.me, this.pad);
    if (this.pal) this.drive(this.pal, this.pad2);
    for (const f of this.f) if (f.cpu && f.mine) this.drive(f, this.think(f, dt));
    for (const f of this.f) {
      if (!f.mine) continue;
      this.strike(f);
      for (const d of this.live()) if (gone > d.at + 0.7 && Math.abs(d.x - f.x) < 0.8 && f.y < 1.4 && f.down <= 0) {
        this.collect(f, d.id);
        this.tell({ k: "p", i: f.seat, id: d.id });
      }
    }
  }
  private late = 0;

  /* --- the fourth wall ------------------------------------------------------------------------------- */

  /** Once a fight, whoever it is against, somewhere in the middle of it. */
  private breakWall(gone: number) {
    if (this.walled || gone < 7) return;
    const by = this.f.find((f) => f.look === "saddy" && f.mine);
    if (!by) return;
    const to = this.other(by);
    if (gone < this.wallAt && Math.min(by.hp, to.hp) > 65) return;
    if (Math.min(by.hp, to.hp) <= 0 || [by, to].some((f) => f.grab || f.held || f.down > 0)) return;
    // Between blows, if there is such a moment. Two people hammering away never leave one, so it does not wait long.
    this.wallDue ??= gone;
    const calm = [by, to].every((f) => this.free(f) && f.y <= 0 && f.prep <= 0);
    if (!calm && gone >= this.wallDue && gone - this.wallDue < 1.5) return;
    this.tell({ k: "w", i: by.seat, r: this.round });
    this.turnToCamera(by);
  }
  private turnToCamera(by: Fighter) {
    this.walled = true;
    this.aside = { by, to: this.other(by), t: 0, said: false };
    for (const f of this.f) Object.assign(f, { act: null, block: false, crouch: false, vx: 0, vy: 0, y: 0, prep: 0, stun: 0 });
    this.emit({ e: "wall", who: by });
  }
  private stepAside(dt: number) {
    const a = this.aside!;
    a.t += dt;
    if (!a.said && a.t >= WALL.talk) {
      a.said = true;
      this.emit({ e: "say", who: a.by, text: `This bitch really thinks ${HERS.has(a.to.look) ? "she" : "he"} can beat the developer LOL`, long: WALL.back - WALL.talk - 0.2 });
    }
    if (a.t < WALL.end) return;
    this.aside = null;
    this.presses = [];
    // Nobody gets hit for having listened.
    for (const f of this.f) f.safe = Math.max(f.safe, 0.7);
  }
  live(): Drop[] {
    const gone = this.length - this.clock;
    return this.stage === "fight" ? this.drops.filter((d) => gone >= d.at && gone < d.at + DROP_STAYS && !this.gone.has(d.id)) : [];
  }
  private collect(f: Fighter, id: string) {
    const d = this.drops.find((x) => x.id === id);
    if (!d || this.gone.has(id)) return;
    this.gone.add(id);
    if (d.kind === "chai") f.hp = Math.min(HP, f.hp + 15);
    if (d.kind === "mirchi") f.hot = 8;
    if (d.kind === "nazar") f.charm = true;
    this.emit({ e: "pick", who: f, kind: d.kind });
    if (d.kind === "biryani") this.earn(f, 35);
  }

  private free(f: Fighter) {
    return f.stun <= 0 && f.down <= 0 && !f.act && !f.grab;
  }
  /** Turns thumbs (or the computer's idea of them) into a fighter. */
  private drive(f: Fighter, pad: Pad) {
    const v = this.other(f);
    if (!f.cpu) {
      // Knocked over is where a combo ends.
      if (f.down > 0) { this.fingers[f.seat].clear(); this.run[f.seat].n = 0; }
      this.presses = this.presses.filter((p) => this.life - p.at < patience(p.step) && !(p.step && p.seat === f.seat && f.down > 0));
      // The last of a combo is kept for when there is somebody standing to do it to.
      const wait = v.down > 0 || v.safe > 0 || f.y > 0;
      const p = this.presses.find((q) => q.seat === f.seat && !(q.step === 4 && wait));
      if (p) {
        // One hand after the other, or a foot after a hand, without waiting for the first to come back.
        const chain = (f.act === "p1" || f.act === "p2") && f.actT > ATTACKS[f.act].to && p.what !== "power" && p.what !== "jump" && p.what !== this.hand[f.seat] || (p.step > 1 && Boolean(f.act && f.y <= 0 && f.actT > ATTACKS[f.act].to));
        if (this.free(f) || chain) { if (this.command(f, p.what, p.step > 1 ? { ...pad, y: 0 } : pad, p.step)) this.presses.splice(this.presses.indexOf(p), 1); }
      }
    }
    if (!this.free(f)) { f.block = f.block && f.stun > 0; return; }
    if (f.y <= 0) {
      f.face = v.x >= f.x ? 1 : -1;
      // Going backwards is keeping your guard up, standing or ducking.
      f.block = f.cpu ? pad.block : pad.x === -f.face;
      f.crouch = pad.y > 0;
      f.vx = f.crouch ? 0 : pad.x * f.kit.speed * (pad.x === f.face ? 1 : 0.72) * (f.hot > 0 ? 1.15 : 1);
    }
  }
  /** The next blow of a combo that is landing: no need to wait for the last one to come back. */
  private flows(f: Fighter, what: Press) {
    const r = this.run[f.seat];
    return r.n > 0 && r.hits > 0 && Boolean(f.act && f.y <= 0 && f.landed && f.actT > ATTACKS[f.act].to) && this.life - r.at < 1 && f.kit.fin.keys[r.n] === what;
  }
  /** `step`: how far into a combo a thumb is. The computer counts its own, and has to land it. */
  private command(f: Fighter, what: Press, pad: Pad, step?: number): boolean {
    if (what === "power") return this.power(f);
    if (what === "jump") {
      if (f.y > 0 || f.prep > 0) return false;
      // Nobody leaves the ground without bending their knees first.
      f.prep = 0.07; f.toward = pad.x; f.block = f.crouch = false; f.still = 0;
      return true;
    }
    f.block = false;
    if (f.y > 0) { this.swing(f, "air"); return true; }
    f.face = this.other(f).x >= f.x ? 1 : -1;
    const keys = f.kit.fin.keys, r = this.run[f.seat];
    if (step === undefined) {
      if (pad.y > 0 || this.life - r.at > 1) r.n = 0;
      if (r.n === 0 || keys[r.n] !== what) { r.n = 0; r.hits = 0; }
      r.n = keys[r.n] === what && pad.y <= 0 ? r.n + 1 : 0;
      r.at = this.life;
    } else if (step < 2) r.hits = 0;
    const n = step ?? r.n;
    if (n === 4) {
      const earned = step === 4 || r.hits >= 2;
      if (step === undefined) r.n = r.hits = 0;
      if (earned) { this.hand[f.seat] = "jump"; f.combo = 0; this.swing(f, "fin"); return true; }
    }
    const last = this.hand[f.seat];
    this.hand[f.seat] = what;
    if (what === "lp" || what === "rp") {
      if (pad.y > 0) { this.swing(f, "upper"); f.crouch = false; return true; }
      // Left, right, left (or the other way round) ends in something bigger.
      f.combo = f.comboT > 0 && last !== what && (last === "lp" || last === "rp") ? f.combo + 1 : 1;
      f.comboT = 0.75;
      // In the middle of their own combo it stays a quick one, so the next is not kept waiting.
      if (step && step > 1) f.combo = Math.min(f.combo, 2);
      this.swing(f, f.combo > 2 ? "p3" : what === "lp" ? "p1" : "p2");
      if (f.combo > 2) { f.combo = 0; this.hand[f.seat] = "jump"; }
      return true;
    }
    this.swing(f, pad.y > 0 ? "low" : what === "lk" ? "kick" : pad.x === f.face && n < 2 ? "sig" : "kick2");
    f.crouch = false;
    return true;
  }

  /** The computer: decent company, not a wall. */
  private think(f: Fighter, dt: number): Pad {
    const v = this.other(f);
    const b = this.brains[f.seat];
    // One long round: it starts as it would the second of three.
    const round = this.tag ? 2 : this.round;
    const gap = Math.abs(v.x - f.x);
    b.think -= dt; b.guard -= dt;
    // It learns as the rounds go by.
    const keen = 0.45 + round * 0.12 + v.losses * -0.05;
    if (v.act && v.actT < 0.06 && gap < 2.3 && Math.random() < keen * 0.5) b.guard = 0.35 + Math.random() * 0.3;
    if (b.string > 0) {
      // Halfway through a combo of its own.
      const what = f.kit.fin.keys[4 - b.string];
      if (gap > 2.4 || f.stun > 0 || f.down > 0 || (b.string < 4 && this.life - this.run[f.seat].at > 0.9)) b.string = 0;
      else if (this.free(f) || this.flows(f, what)) { this.command(f, what, { x: 0, y: 0, block: false }); b.string -= 1; b.think = 0.3; }
      return { x: 0, y: 0, block: false };
    }
    if (this.free(f) && b.guard <= 0) {
      // It would rather not waste it on a guard, but it does not always look.
      if (f.xp >= XP && gap < 4 && Math.random() < dt * (v.block ? 0.25 : 1.5)) this.power(f);
      else if (b.think <= 0) {
        b.think = 0.22 + Math.random() * (0.75 - keen * 0.5);
        const r = Math.random();
        const loot = this.live().find((d) => Math.abs(d.x - f.x) < Math.abs(d.x - v.x) + 1);
        if (gap < 1.75 && Math.random() < 0.05 + round * 0.03) b.string = 4;
        else if (gap < 1.75 && r < 0.72) {
          const pad: Pad = { x: 0, y: r < 0.1 ? 1 : 0, block: false };
          const left = Math.random() < 0.5;
          if (r < 0.08 || r > 0.45) this.command(f, r <= 0.62 && left ? "lk" : "rk", r > 0.62 ? { ...pad, x: f.face } : pad);
          else this.command(f, this.hand[f.seat] === "lp" || (this.hand[f.seat] !== "rp" && !left) ? "rp" : "lp", pad);
          if (r > 0.1 && r <= 0.45 && Math.random() < 0.7) b.think = 0.16;
          b.plan = "";
        } else if (gap < 2.5 && r < 0.16) this.command(f, "jump", { x: f.face, y: 0, block: false });
        else b.plan = loot ? ((loot.x - f.x) * f.face > 0 ? "in" : "out") : gap > 1.7 ? (r < 0.85 ? "in" : "wait") : r < 0.86 ? "out" : "wait";
      }
      if (f.y > 0.9 && !f.act && f.vy < 2 && gap < 1.8) this.command(f, "rk", { x: 0, y: 0, block: false });
    }
    if (b.guard > 0) return { x: f.face === 1 ? -1 : 1, y: 0, block: true };
    return { x: b.plan === "in" && gap > 1.3 ? f.face : b.plan === "out" ? (f.face === 1 ? -1 : 1) : 0, y: 0, block: b.guard > 0 };
  }

  /** One finisher, second by second. */
  private finish(f: Fighter, h: Hold, dt: number) {
    const fin = finOf(h.look), by = f.grab ? f : this.other(f);
    const was = h.t;
    h.t += dt;
    // With a wall in the way, they make room as they go.
    const [back, front] = roomOf(fin);
    const a = by.face === 1 ? -EDGE - back : -EDGE + front, b = by.face === 1 ? EDGE - front : EDGE + back;
    const goal = a > b ? (a + b) / 2 : Math.max(a, Math.min(b, h.at));
    const at = h.at + (goal - h.at) * Math.min(1, h.t / 0.6);
    f.vx = f.vy = 0; f.stun = 0; f.act = null; f.block = f.crouch = false; f.prep = 0;
    if (f.grab) {
      const [x, y] = meAt(fin, h.t);
      f.x = at + f.face * x; f.y = y;
      const v = this.other(f);
      fin.beats.forEach(([t, , spot], i) => { if (was < t && h.t >= t) { this.hold = Math.max(this.hold, i === fin.beats.length - 1 ? 0.09 : 0.03); this.emit({ e: "knock", who: v, by: f, spot, last: i === fin.beats.length - 1 }); } });
      for (const t of fin.smoke ?? []) if (was < t && h.t >= t) this.emit({ e: "smoke", who: f });
      if (h.t >= fin.dur) { f.grab = null; f.y = 0; }
      return;
    }
    f.down -= dt;
    const p = themAt(fin, h.t);
    const to = at + by.face * p.x, k = Math.min(1, h.t / 0.12);
    f.x += (to - f.x) * k; f.y = p.y * k;
    if (h.t >= fin.land) { f.held = null; f.y = 0; this.hold = 0.1; this.emit({ e: "down", who: f }); this.emit({ e: "thud", who: f }); }
  }

  private move(f: Fighter, dt: number) {
    if (f.held?.k === "fin") return this.finish(f, f.held, dt);
    if (f.grab?.k === "fin") return this.finish(f, f.grab, dt);
    if (f.grab) { f.grab.t += dt / GRAB; f.vx = 0; if (f.grab.t >= 1 || f.down > 0) f.grab = null; }
    if (f.held) {
      // Goes where the hands take them.
      const h = f.held, by = this.other(f);
      h.t += dt / GRAB; f.down -= dt;
      const [x, y] = carried(h.k, h.t);
      const to = by.x + by.face * x;
      f.x = Math.max(-EDGE, Math.min(EDGE, f.x + (to - f.x) * Math.min(1, dt * 22)));
      f.y = y; f.vx = f.vy = 0;
      if (h.t >= THUD) { f.held = null; f.y = 0.01; f.vy = 1.9; f.vx = by.face * 1.5; this.hold = 0.1; this.emit({ e: "down", who: f }); this.emit({ e: "thud", who: f }); }
      return;
    }
    const fall = f.y > 0 || f.vy > 0;
    f.comboT -= dt; f.safe -= dt; f.hot = f.mine ? Math.max(0, f.hot - dt) : f.hot; f.still += dt;
    if (Math.abs(f.vx) > 0.3) f.still = 0;
    if (f.prep > 0) {
      f.prep -= dt;
      if (f.act || f.stun > 0 || f.down > 0 || this.stage !== "fight") f.prep = 0;
      else if (f.prep <= 0) {
        f.prep = 0; f.vy = f.kit.jump; f.y = 0.01; f.vx = f.toward * f.kit.speed * 1.05;
        this.emit({ e: "jump", who: f });
      }
    }
    if (f.act) {
      f.actT += dt;
      if (!fall && f.act !== "air") f.vx *= Math.exp(-dt * 7);
      if (f.actT >= ATTACKS[f.act].dur || (f.act === "air" && f.y <= 0 && f.actT > 0.08)) f.act = null;
    }
    if (f.stun > 0) { f.stun -= dt; if (!fall) f.vx *= Math.exp(-dt * 8); }
    if (f.down > 0) {
      if (!fall) f.vx *= Math.exp(-dt * 6);
      f.down -= dt;
      if (f.down <= 0) { f.down = 0; f.safe = 0.5; this.emit({ e: "rise", who: f }); }
    }
    if (fall) {
      f.vy -= GRAVITY * dt; f.y += f.vy * dt;
      if (f.y <= 0) { f.y = 0; f.vy = 0; this.emit({ e: "land", who: f }); }
    }
    const n = f.net;
    if (n && !f.mine) {
      // Where they said they were, carried forward, eased into.
      const age = Math.min(0.35, this.life - n.at + 0.05);
      const to = n.x + n.vx * age;
      if (f.stun <= 0 && f.down <= 0) f.vx = n.vx;
      f.x += f.vx * dt + (to - f.x) * Math.min(1, dt * (Math.abs(to - f.x) > 1.5 ? 14 : 6));
      if (f.y <= 0 && f.down <= 0) f.face = this.other(f).x >= f.x ? 1 : -1;
    } else f.x += f.vx * dt;
    if (this.stage === "over" && f.down <= 0) f.vx *= Math.exp(-dt * 8);
    if (this.stage === "ready" || this.stage === "enter") f.vx = 0;
    f.x = Math.max(-EDGE, Math.min(EDGE, f.x));
    const before = Math.floor(f.walk);
    if (f.y <= 0 && !f.act && f.stun <= 0 && f.down <= 0) f.walk += Math.abs(f.vx) * dt * 1.15;
    if (Math.floor(f.walk) !== before) this.emit({ e: "step", who: f });
  }
  private apart() {
    const [a, b] = this.f;
    if (Math.abs(a.y - b.y) > 1.5 || a.down > 0 || b.down > 0) return;
    const d = b.x - a.x;
    const min = BODY * (0.8 + (a.kit.weight + b.kit.weight) * 0.1);
    if (Math.abs(d) >= min) return;
    const push = (min - Math.abs(d)) * (d >= 0 ? 1 : -1);
    // Whoever is throwing something gives way: nobody is moved before the blow has landed.
    const share = Boolean(a.act) === Boolean(b.act) ? 0.5 : a.act ? 1 : 0;
    a.x = Math.max(-EDGE, Math.min(EDGE, a.x - push * share));
    b.x = Math.max(-EDGE, Math.min(EDGE, b.x + push * (1 - share)));
  }

  /** Nothing from the other phone for a while: ask the server about them. */
  private listen() {
    if (!this.me || this.stage !== "fight" || this.special) { this.quiet = this.life; return; }
    if (this.tag) {
      const v = this.teams.flat().find((q) => !q.mine && this.life - Math.max(q.heard, this.quiet) > 6);
      if (v && this.life - this.askedAt > 5) { this.askedAt = this.life; this.o.onQuiet(v.by ?? v.id); }
      return;
    }
    const v = this.other(this.me);
    if (v.mine) return;
    if (this.life - Math.max(v.heard, this.quiet) > 6 && this.life - this.askedAt > 5) { this.askedAt = this.life; this.o.onQuiet(v.id); }
  }
  private askedAt = 0;

  private save(now = false) {
    this.lastSave = this.life;
    if (!this.me || (this.stage !== "fight" && !now)) return;
    try {
      sessionStorage.setItem(this.o.saveKey, JSON.stringify({ round: this.round, clock: this.clock, gone: [...this.gone], swaps: this.swaps, f: this.teams.flat().map((f) => ({ hp: f.hp, xp: f.xp, x: f.x, losses: f.losses, taken: f.taken, beaten: f.beaten })) }));
    } catch {
      // private mode; a reload starts the round again
    }
  }
  private resume() {
    this.drops = dropsFor(this.o.seed, 1, this.length);
    const late = (Date.now() - this.o.startAt) / 1000 > ENTRANCE * 2 + READY;
    if (!late) return;
    this.entered = 2;
    this.reset();
    try {
      const s = JSON.parse(sessionStorage.getItem(this.o.saveKey) ?? "null");
      if (s) {
        this.round = s.round;
        if (this.tag && s.swaps) { this.swaps = s.swaps; for (const i of [0, 1] as const) this.f[i] = this.teams[i][this.swaps[i] % 2]; }
        this.reset();
        this.clock = s.clock;
        for (const id of s.gone) this.gone.add(id);
        this.teams.flat().forEach((f, i) => { Object.assign(f, s.f[i]); f.ghost = f.hp; if (f.beaten) f.down = 99; else if (f.hp <= 0) f.hp = 1; });
        // Went away with somebody on the floor: their partner is still on the way.
        for (const f of this.f) if (f.beaten) this.due[f.seat] = 1;
      }
    } catch {
      // nothing to go back to
    }
    this.go("fight");
  }
}
