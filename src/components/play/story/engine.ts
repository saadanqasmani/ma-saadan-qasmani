import { ATTACKS, Fingers, GRAB, kitOf, patience, specialsOf, superOf, THUD, XP, type AttackId, type DropId } from "@/lib/play/fight/rules";
import { castOf } from "@/lib/play/race/cast";
import type { Mood } from "@/lib/play/race/moods";
import { LEVELS, LIVES, PLATES, type Beat, type Item, type Level, type Plat, type PoseId, type Spawn, type Step } from "@/lib/play/story/levels";
import { carried, GRAVITY, type Fighter, type FightEvent, type Hold, type Pad, type Press } from "../fight/engine";
import { finOf, meAt, themAt } from "../fight/finishers";

/*
 * Saving Lilichka, second by second. The fights in the ring have two people on
 * a flat floor; here there are as many as the story asks for, and things to
 * climb. Everybody is still a Fighter, so the same bodies, blows and power ups
 * work. Like the ring's engine it knows nothing about pixels.
 */

export type Team = "me" | "ally" | "foe" | "none";
type Move = { k: "vape" | "stomp" | "fart"; t: number; done: boolean };
export type Climb = { kind: "ladder" | "ledge"; t: number; x: number; from: number; top: number; bottom: number };
type Brain = { think: number; turn: number; rest: number; string: number; guard: number; hop: number; side: number; aim: number; shots: number; move: number; plan: number };

export type Actor = Fighter & {
  n: number;
  key: string;
  team: Team;
  /** Height of whatever they are standing on. `y` counts from there. */
  base: number;
  scale: number;
  max: number;
  power: number;
  /** Nearer the front row or further from it, so that a crowd is not one line. */
  lane: number;
  /** Whoever is on the other end of a throw. */
  mate: Actor | null;
  target: Actor | null;
  climb: Climb | null;
  /** The surface they have just let themselves drop through. */
  through: number;
  move: Move | null;
  brain: Brain;
  flees: number;
  leaving: boolean;
  special: boolean;
  /** Power ups they still owe you, and when the next one is due. Nobody owes anything unless the level says so. */
  owes: number;
  due: number;
  /** Beaten, and how long ago. */
  out: number;
  /** Not himself. Nothing you do gets through. */
  mad: boolean;
  /** Told what to do by the script. */
  pose: PoseId | null;
  feels: Mood | null;
  to: { x: number; fast: boolean } | null;
  /** Soldiers: down on one knee, and since when they last fired. */
  kneel: boolean;
  shot: number;
  /** Which way a shot is going to go. */
  slope: number;
  stirred: { mood: Mood; until: number } | null;
  /** A bigger person now than a moment ago. */
  grow: number;
};

export type Shot = { x: number; y: number; vx: number; vy: number; age: number };
export type Gas = { x: number; y: number; r: number; age: number; life: number };
export type Shock = { x: number; y: number; r: number; hit: boolean };
export type Loot = Item & { id: number; age: number; fell: boolean; vy: number };
export type Line = { id: number; key: string; look: string; name: string; text: string; mood: Mood; at: number; long: number; lang?: string };
export type Scene = { by: Actor; to: Actor; all: Actor[]; t: number; dur: number; at: number; next: number; said: number; id: string; /** For show: nobody gets hurt. */ show?: boolean };
export type Cam = { x?: number; who?: string; d?: number; y?: number };
export type Lulu = { x: number; to: number | null; fast: boolean; face: 1 | -1; sit: boolean; on: boolean };

export type StoryEvent =
  | FightEvent
  | { e: "line"; line: Line }
  | { e: "shoot"; x: number; y: number; dir: number }
  | { e: "ping"; x: number; y: number; blocked: boolean }
  | { e: "life"; left: number; got: boolean }
  | { e: "plate"; n: number }
  | { e: "gas" | "vape" | "stomp" | "live" | "poof" | "grow" | "climb" | "flee"; who: Actor }
  | { e: "blade"; x: number }
  | { e: "go" | "clear" | "over" }
  | { e: "wave"; name: string };

export type Mode = "talk" | "play" | "clear" | "over";
type Options = { level: number; lives: number; plates: number };

const r1 = Math.random;
const { abs, min, max, sign, floor } = Math;
const SLOW: Brain = { think: 0, turn: 0, rest: 0, string: 0, guard: 0, hop: 0, side: 1, aim: 0, shots: 0, move: 3, plan: 0 };
/** How far up they can pull themselves, and how high a jump carries. */
const GRIP = 2.5;
/** Seconds between one plate of theatre and the next, for everybody who is not you. */
const ENCORE = 24;
/** And at least this long, even for those who have promised one. */
const BREATH = 5;

export class Story {
  readonly level: Level;
  readonly n: number;
  all: Actor[] = [];
  me!: Actor;
  lulu: Lulu = { x: -9, to: null, fast: false, face: -1, sit: false, on: false };
  mode: Mode = "talk";
  life = 0;
  lives: number;
  plates: number;
  walls: [number, number];
  special: Scene | null = null;
  shots: Shot[] = [];
  gases: Gas[] = [];
  shocks: Shock[] = [];
  loot: Loot[] = [];
  hold = 0;
  slow = 1;
  pad: Pad = { x: 0, y: 0, block: false };
  line: Line | null = null;
  cam: Cam | null = null;
  /** What is in the way right now, for the top of the screen. */
  wave: { name: string; keys: string[] } | null = null;
  goal: { x: number; hint?: string } | null = null;
  live = false;
  /** The house has been cleaned. It took some persuading. */
  tidy = false;
  liveFor = 0;
  readonly run = { n: 0, at: 0 };
  /** Whether somebody is still in the middle of saying it. */
  busy: () => boolean = () => false;
  private hand: Press = "jump";
  private presses: { what: Press; at: number; /** How far into the combo this tap is, if it is part of one. */ step: number }[] = [];
  private fingers = new Fingers();
  private listeners = new Set<(e: StoryEvent) => void>();
  private beat = -1;
  private steps: Step[] = [];
  private step_ = 0;
  private stepT = 0;
  private skipping = false;
  private after: (() => void) | null = null;
  private pending: { s: Spawn; at: number }[] = [];
  private mids: { when: { key: string; hp: number } | { beaten: number } | { after: number }; talk: Step[]; done: boolean }[] = [];
  private fightT = 0;
  private ids = 0;
  private lineIds = 0;
  private encore = 14;
  private vapeT = 0;
  private gasT = 0;
  private smelt = false;

  constructor(o: Options) {
    this.n = o.level;
    this.level = LEVELS[o.level];
    this.lives = o.lives;
    this.plates = o.plates;
    this.walls = [0.4, this.level.long];
    this.me = this.make({ look: "saddy", x: 1.5, hp: 100 }, "me");
    this.me.xp = o.level > 1 ? 45 : 20;
    try { this.me.ace = Number(localStorage.getItem("play:ace:story")) || 0; } catch { /* the first one, then */ }
    this.loot = this.level.items.map((q, i) => ({ ...q, id: i, age: 9, fell: false, vy: 0 }));
    if (this.level.pleeboo !== undefined) {
      const p = this.make({ look: "pleeboo", x: this.level.pleeboo, hp: 95 }, "none");
      p.pose = "stream"; p.face = -1; p.lane = -0.7;
    }
  }

  on(fn: (e: StoryEvent) => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  start() { this.next(); }

  /* --- people ------------------------------------------------------------------------------------ */

  private make(s: Spawn, team: Team): Actor {
    const kit = kitOf(s.look), c = castOf(s.look);
    this.ids += 1;
    const a: Actor = {
      id: `${s.key ?? s.look}-${this.ids}`, name: c.name, color: 0, look: s.look, seat: team === "me" ? 0 : 1, kit, mine: true, cpu: team !== "me",
      x: s.x, y: 0, vx: 0, vy: 0, prep: 0, toward: 0, face: team === "foe" ? -1 : 1, hp: s.hp, ghost: s.hp, xp: 0, act: null, actT: 0, acts: 0, landed: false, combo: 0, comboT: 0,
      block: false, crouch: false, stun: 0, hurtBy: null, down: 0, safe: 0, hot: 0, charm: false, ace: 0, losses: 0, taken: 0, heard: 0, walk: 0, held: null, grab: null, still: 0, side: 1, net: null,
      n: this.ids, key: s.key ?? s.look, team, base: s.y ?? 0, scale: s.scale ?? 1, max: s.hp, power: s.power ?? 1, lane: team === "me" ? 0.1 : ((this.ids * 0.37) % 1) * 0.75 - 0.5, mate: null, target: null, climb: null, through: -1, move: null,
      brain: { ...SLOW, rest: r1() * 0.8, side: r1() < 0.5 ? 1 : -1 }, flees: s.flees ?? 0, leaving: false, owes: 0, due: 0, special: Boolean(s.special), out: 0, mad: false, pose: null, feels: null, to: null, kneel: false, shot: 9, slope: 0, stirred: null, grow: 0,
    };
    this.all.push(a);
    return a;
  }
  /** Whoever goes by that name in the script, and is still here. */
  who(key: string) { return this.all.find((a) => a.key === key && !a.leaving) ?? null; }
  private spawn(s: Spawn): Actor {
    let a = this.who(s.key ?? s.look);
    if (!a) { a = this.make(s, "foe"); if (this.fightT > 0.5 && s.look !== "soldier") this.emit({ e: "poof", who: a }); }
    Object.assign(a, { team: "foe", hp: s.hp, ghost: s.hp, max: s.hp, power: s.power ?? 1, flees: s.flees ?? 0, special: Boolean(s.special), owes: s.encore === 1 ? 1 : s.encore ? specialsOf(s.look).length : 0, ace: s.ace ?? 0, due: this.life + (s.encore === 1 ? 6 : 2.2), pose: null, feels: null, to: null, out: 0, down: 0, safe: 0.3 } satisfies Partial<Actor>);
    if (s.scale && a.scale !== s.scale) { a.scale = s.scale; a.grow = 0.5; this.emit({ e: "grow", who: a }); }
    a.brain = { ...SLOW, rest: 0.3 + r1() * 0.8, side: a.x > this.me.x ? 1 : -1 };
    // The camera was running the whole time.
    if (a.key === "pleeboo") { this.live = true; this.liveFor = 0; }
    return a;
  }
  up(a: Actor) { return a.base + a.y; }
  foes() { return this.all.filter((a) => a.team === "foe" && a.hp > 0 && !a.leaving); }
  private hostile(a: Actor, b: Actor) {
    if (a === b || b.hp <= 0 || b.leaving) return false;
    if (a.team === "foe") return b.team === "me" || b.team === "ally";
    return b.team === "foe" || (a.team === "me" && b.key === "pleeboo" && b.team === "none");
  }
  giant(a: Actor) { return a.scale > 1.3; }

  /* --- feelings ---------------------------------------------------------------------------------- */

  private stir(a: Fighter, mood: Mood, s: number) { (a as Actor).stirred = { mood, until: this.life + s }; }
  private emit(e: StoryEvent) {
    if (e.e === "hit") {
      if (e.blocked) this.stir(e.who, "fierce", 0.6);
      else { this.stir(e.who, ATTACKS[e.a].fells ? "shocked" : ATTACKS[e.a].heavy ? "dizzy" : "hurt", 0.9); this.stir(e.by, "fierce", 1); }
    } else if (e.e === "swing") this.stir(e.who, "fierce", 0.7);
    else if (e.e === "pick") this.stir(e.who, e.kind === "mirchi" ? "fierce" : "happy", 1.6);
    else if (e.e === "full") this.stir(e.who, "proud", 1.6);
    this.listeners.forEach((fn) => fn(e));
  }
  mood(a: Actor): Mood {
    const s = this.special;
    if (s) {
      if (s.by === a) return s.t < 1 ? "proud" : "fierce";
      return s.all.includes(a) ? (s.t < 1.2 ? "shocked" : "scared") : s.id === "saddy" ? "sleepy" : "shocked";
    }
    if (a.out > 0) return "out";
    if (a.feels) return a.feels;
    if (a.stirred && a.stirred.until > this.life) return a.stirred.mood;
    if (a.down > 0) return "dizzy";
    if (a.mad) return "fierce";
    if (this.mode === "talk") return castOf(a.look).rests;
    if (a.team === "me") return a.hp < 28 ? "tired" : this.foes().length ? "fierce" : "calm";
    return a.team === "foe" ? "fierce" : castOf(a.look).rests;
  }

  /* --- what the thumbs say ------------------------------------------------------------------------- */

  press(what: Press) {
    if (this.mode === "talk") return this.tap();
    let step = 0;
    if (what !== "jump" && what !== "power" && !this.special && !this.me.climb) {
      step = this.fingers.tap(this.me.kit.fin.keys, what, this.life);
      Object.assign(this.run, { n: step, at: this.life });
    }
    this.presses.push({ what, at: this.life, step });
  }
  /** Next line, please. */
  tap() {
    if (this.mode === "talk" && this.line && this.stepT > 0.18) this.stepT = 99;
  }
  /** All of it, please. */
  skip() { if (this.mode === "talk") this.skipping = true; }
  get powered() { return this.mode === "play" && this.me.xp >= XP && !this.special; }
  aceOf(a: Actor) { const all = specialsOf(a.look); return all[a.ace % all.length]; }

  /* --- the script ---------------------------------------------------------------------------------------- */

  private next(): void {
    this.beat += 1;
    this.goal = null;
    const b: Beat | undefined = this.level.beats[this.beat];
    if (!b) { this.mode = "clear"; this.emit({ e: "clear" }); return; }
    if ("quiet" in b && b.quiet && this.who("pleeboo")?.team !== "none") return this.next();
    if ("ally" in b) {
      const j = this.who(b.ally) ?? this.make({ look: b.ally, x: 0, hp: 100 }, "ally");
      j.team = "ally";
      return this.next();
    }
    if ("go" in b) {
      this.mode = "play";
      this.walls = [max(0.4, this.walls[0]), b.go + 4];
      this.goal = { x: b.go, hint: b.hint };
      if (this.me.x >= b.go) return this.next();
      this.emit({ e: "go" });
      return;
    }
    if ("talk" in b) return this.talk(b.talk, () => this.next());
    this.mode = "play";
    this.walls = b.lock;
    this.fightT = 0;
    this.wave = { name: b.name ?? "", keys: b.fight.map((s) => s.key ?? s.look) };
    this.pending = b.fight.map((s) => ({ s, at: s.after ?? 0 }));
    this.mids = (b.mid ?? []).map((q) => ({ ...q, done: false }));
    this.emit({ e: "wave", name: this.wave.name });
    this.release();
  }
  private release() {
    // Somebody standing there waiting for their turn gets it as soon as they are walked up to.
    const met = (q: Spawn) => { const a = this.who(q.key ?? q.look); return Boolean(a && a.team === "none" && abs(a.x - this.me.x) < 2.6); };
    const now = this.pending.filter((q) => this.fightT >= q.at || met(q.s) || (!this.waveLeft() && q === this.pending[0]));
    this.pending = this.pending.filter((q) => !now.includes(q));
    for (const q of now) this.spawn(q.s);
  }
  private waveLeft() { return this.wave ? this.wave.keys.filter((k) => { const a = this.who(k); return a && a.team === "foe" && a.hp > 0; }).length : 0; }
  /** Still to be dealt with, on their way included. */
  get left() { return this.waveLeft() + this.pending.length; }

  private talk(steps: Step[], after: () => void) {
    this.mode = "talk";
    this.steps = steps;
    this.step_ = -1;
    this.after = after;
    this.skipping = false;
    this.shots = [];
    this.presses = [];
    for (const a of this.all) { a.block = a.crouch = false; if (a.y <= 0 && !a.climb) a.vx = 0; a.act = null; a.move = null; a.kneel = false; a.brain.aim = 0; }
    this.advance();
  }
  private advance() {
    this.step_ += 1;
    this.stepT = 0;
    this.line = null;
    const s = this.steps[this.step_];
    if (!s) {
      this.cam = null;
      for (const a of this.all) if (a.out <= 0) { a.feels = null; if (a.key !== "pleeboo" && a.pose !== "tied" && a.pose !== "sit") a.pose = null; }
      const f = this.after;
      this.after = null;
      this.mode = "play";
      f?.();
      return;
    }
    const at = (k: string) => this.who(k);
    if ("say" in s) {
      if (this.skipping) return;
      const look = at(s.say)?.look ?? s.say.replace(/\d+$/, "");
      const a = at(s.say);
      this.lineIds += 1;
      const mood = s.mood ?? a?.feels ?? "calm";
      if (a) { a.feels = mood; if (a.key !== "saddy" && a !== this.me && a.out <= 0 && !a.pose) a.face = this.me.x >= a.x ? 1 : -1; }
      this.line = { id: this.lineIds, key: s.say, look, name: look === "lulu" ? "Lulu" : castOf(look).name, text: s.text, mood, at: this.life, long: max(1.7, 1.1 + s.text.length * 0.062), lang: s.lang };
      this.emit({ e: "line", line: this.line });
    } else if ("put" in s) {
      if (s.put === "lulu") this.lulu = { x: s.x, to: null, fast: false, face: s.face ?? 1, sit: false, on: true };
      else {
        const old = at(s.put);
        const a = old ?? this.make({ look: s.look ?? s.put, key: s.put, x: s.x, hp: 100 }, "none");
        if (old && old.out > 0) { old.out = 0; old.down = 0; old.hp = old.max; }
        // Somebody who is already on the way there is not moved in front of everyone.
        if (!old || s.pose !== undefined || abs(old.x - s.x) > 9 || s.put !== "saddy" && old.team !== "ally") a.x = s.x;
        a.base = s.y ?? 0; a.y = a.vx = a.vy = 0; a.down = a.stun = 0; a.climb = null;
        if (s.face) a.face = s.face;
        if (s.pose !== undefined) a.pose = s.pose;
        if (s.mood !== undefined) a.feels = s.mood;
        if (a.team === "foe") a.team = "none";
      }
    } else if ("walk" in s) {
      if (s.walk === "lulu") { this.lulu.to = s.to; this.lulu.fast = Boolean(s.fast); this.lulu.sit = false; if (this.skipping) this.lulu.x = s.to; }
      else { const a = at(s.walk); if (a) { a.pose = null; a.down = 0; a.to = { x: s.to, fast: Boolean(s.fast) }; if (this.skipping) { a.face = s.to >= a.x ? 1 : -1; a.x = s.to; a.base = 0; a.y = 0; a.to = null; } } }
    } else if ("turn" in s) { if (s.turn === "lulu") this.lulu.face = s.face; else { const a = at(s.turn); if (a) a.face = s.face; } }
    else if ("pose" in s) { if (s.pose === "lulu") this.lulu.sit = s.as === "sit"; else { const a = at(s.pose); if (a) { a.pose = s.as; if (s.mood !== undefined) a.feels = s.mood; if (s.as === "dead") { a.out = 0.01; a.team = "none"; a.hp = 0; a.down = 99; } } } }
    else if ("cam" in s) this.cam = s.cam;
    else if ("out" in s) { const a = at(s.out); if (a) this.remove(a); }
    else if ("puff" in s) { const a = at(s.puff); if (a) this.emit({ e: "poof", who: a }); }
    else if ("join" in s) { this.spawn(s.join); if (this.wave) this.wave.keys.push(s.join.key ?? s.join.look); }
    else if ("call" in s) this.call(s.call);
  }
  private stepTalk(dt: number) {
    // As many as are over already, within reason: a page of stage directions is one moment.
    for (let i = 0; i < 80 && this.mode === "talk"; i += 1) {
      this.stepT += i ? 0 : dt;
      const s = this.steps[this.step_];
      if (!s) { this.advance(); return; }
      if (this.special) return;
      let done = true;
      if (!this.skipping) {
        if ("say" in s) done = this.stepT > 90 || (this.stepT >= (this.line?.long ?? 0) && (!this.busy() || this.stepT > (this.line?.long ?? 0) + 5));
        else if ("wait" in s) done = this.stepT >= s.wait;
        else if ("walk" in s && !s.go) done = s.walk === "lulu" ? this.lulu.to === null : !this.who(s.walk)?.to || this.stepT > 9;
        else if ("call" in s) done = s.call !== "blown" || this.stepT > 1.1;
      }
      if (!done) return;
      this.advance();
    }
  }
  private call(what: Extract<Step, { call: string }>["call"]) {
    const j = this.who("jakho"), me = this.me;
    if (what === "jakhoTurns" && j) { j.team = "foe"; j.mad = true; j.power = 1.45; j.hp = j.max = j.ghost = 100; j.xp = 0; j.owes = 1; j.due = this.life + 9; }
    if (what === "jakhoReturns" && j) { j.team = "ally"; j.mad = false; j.owes = 0; j.power = 1; j.hp = j.ghost = 100; j.act = null; j.down = 0; j.stun = 0; j.base = 0; j.y = 0; j.climb = null; me.base = 0; me.y = 0; me.climb = null; if (abs(j.x - me.x) > 5 || abs(j.x - me.x) < 1.6) j.x = me.x + 2.2; j.face = j.x > me.x ? -1 : 1; me.face = j.face === 1 ? -1 : 1; }
    if (what === "jakhoFalls" && j) {
      j.base = 0; j.climb = null; j.y = 0.01; j.vy = 5; j.vx = -3; j.down = 99; j.taken += 1; j.hp = 1;
      for (let i = 0; i < 5; i += 1) this.emit({ e: "shoot", x: j.x + 6, y: 1.5, dir: -1 });
      this.emit({ e: "beat", who: j, i: 0, last: true }); this.emit({ e: "down", who: j });
    }
    if (what === "tidy") this.tidy = true;
    if (what === "rage") { me.xp = XP; me.hot = 10; me.hp = me.max; this.emit({ e: "full", who: me }); }
    const t = this.who("time");
    if (what === "fuse" && t) {
      const grow = () => { t.scale = 1.6; t.grow = 0.6; t.max = t.hp = t.ghost = 270; t.power = 1.15; t.flees = 0; t.brain = { ...SLOW, move: 1.2, rest: 0.6 }; };
      if (this.skipping) { grow(); return; }
      this.stage(t, me, "time", true);
      this.special!.dur = 8.55;
      this.curtain = () => { t.x = this.special!.at - t.face * 1.65; grow(); };
    }
    if (what === "blown" && j) {
      if (this.skipping) { this.remove(j); return; }
      j.team = "none"; j.climb = null; j.y = max(0.1, j.y); j.vy = 11; j.vx = -13; j.down = 99; j.leaving = true; this.emit({ e: "beat", who: j, i: 0, last: true });
      if (t) this.emit({ e: "vape", who: t });
    }
  }
  private curtain: (() => void) | null = null;
  private remove(a: Actor) { this.all = this.all.filter((q) => q !== a); if (this.me.mate === a) { this.me.mate = null; this.me.grab = this.me.held = null; } }

  /* --- blows ------------------------------------------------------------------------------------------------ */

  private swing(f: Actor, a: AttackId) {
    f.act = a; f.actT = 0; f.acts += 1; f.landed = false; f.still = 0; f.kneel = false;
    if (a !== "air") f.vx = ATTACKS[a].step * f.face * (a === "sig" ? (f.kit.sig.step ?? ATTACKS.sig.step) / ATTACKS.sig.step : 1) * 2;
    this.emit({ e: "swing", who: f, a });
    if (r1() < (f.team === "me" ? 0.1 : 0.16)) this.emit({ e: "say", who: f, text: f.kit.taunts[floor(r1() * f.kit.taunts.length)], long: 0.9, small: true });
  }
  private inReach(f: Actor, v: Actor, a: AttackId, pad = 0) {
    const at = ATTACKS[a];
    const reach = (a === "sig" ? (f.kit.sig.reach ?? at.reach) : at.reach) * f.kit.reach * (f.team === "me" ? 1.08 : 1) + (f.scale - 1) * 1.3 + (v.scale - 1) * 0.7 + pad;
    const d = (v.x - f.x) * f.face;
    if (d < -0.35 || d > reach) return false;
    const h = this.up(f), w = this.up(v);
    return h < w + (this.giant(v) ? 3 : a === "upper" ? 2 : 1.5) && h > w - (this.giant(f) ? 1.2 : a === "upper" ? 2.3 : 1.5);
  }
  private strike(f: Actor) {
    const a = f.act;
    if (!a || f.landed) return;
    const at = ATTACKS[a];
    if (f.actT < at.from || f.actT > at.to) return;
    const near = this.all.filter((v) => this.hostile(f, v) && v.down <= 0 && v.safe <= 0 && !v.held && this.inReach(f, v, a) && !(at.high && v.crouch && !v.block) && !(at.low && v.y > 0.45)).sort((p, q) => abs(p.x - f.x) - abs(q.x - f.x));
    if (!near.length) return;
    f.landed = true;
    // The quick ones are for one person. Anything with a swing to it is for everybody standing there.
    const grabs = a === "fin" || (a === "sig" && f.kit.sig.grab);
    const hit = f.team === "me" && !grabs && a !== "p1" && a !== "p2" ? near.slice(0, 4) : near.slice(0, 1);
    for (const v of hit) {
      const base = (a === "sig" ? (f.kit.sig.dmg ?? at.dmg) : at.dmg) * f.kit.power * f.power * (f.hot > 0 ? 1.4 : 1);
      const dmg = floor(base * (f.team === "foe" ? 0.5 + this.level.keen * 0.4 : 1) * 10) / 10;
      if (f.team === "me") { this.earn(f, dmg * 0.95 * (v.block ? 0.4 : 1)); }
      else if (f.special) this.earn(f, dmg * 0.9);
      this.take(v, f, a, dmg);
    }
  }
  private earn(f: Actor, n: number) {
    const was = f.xp;
    f.xp = min(XP, f.xp + n);
    if (was < XP && f.xp >= XP) this.emit({ e: "full", who: f });
  }
  /** What one blow does to one person. */
  private take(v: Actor, by: Actor, a: AttackId, dmg: number) {
    if (v.key === "pleeboo" && v.team === "none") return this.disturb(v, by);
    const at = ATTACKS[a], heavy = Boolean(at.heavy);
    v.taken += 1;
    v.climb = null;
    if (v.charm) { v.charm = false; this.hold = 0.08; v.safe = 0.5; this.emit({ e: "hit", who: v, by, a, dmg: 0, blocked: true, saved: true }); return; }
    const blocked = v.block && !(at.low && !v.crouch);
    const rock = this.giant(v) || v.mad;
    v.hurtBy = a; v.still = 0;
    this.hold = max(this.hold, blocked ? 0.03 : heavy ? 0.09 : 0.045);
    this.emit({ e: "hit", who: v, by, a, dmg: blocked ? dmg * 0.15 : dmg, blocked });
    if (rock) {
      // It lands. He just has other things on his mind.
      this.hurt(v, v.mad ? 0 : blocked ? dmg * 0.15 : dmg);
      if (v.mad && heavy && r1() < 0.4) { v.act = null; v.stun = 0.35; v.vx = by.face * 2.5; }
      return;
    }
    v.act = null; v.move = null; v.kneel = false; v.brain.aim = 0;
    v.vx = (at.push * (blocked ? 0.7 : 1) * by.face) / v.kit.weight;
    v.stun = blocked ? 0.08 : at.stun;
    if (v.grab && v.mate) { v.mate.held = null; v.mate.mate = null; v.grab = null; v.mate = null; }
    const grab = blocked ? undefined : a === "fin" ? "fin" : a === "sig" ? by.kit.sig.grab : undefined;
    if (grab) {
      const h: Hold = { t: 0, k: grab, look: by.look, at: by.x };
      by.grab = h; v.held = { ...h }; by.mate = v; v.mate = by; by.act = null; by.vx = by.vy = by.y = 0;
      v.base = by.base; v.face = by.face === 1 ? -1 : 1; v.vx = v.vy = v.y = 0; v.stun = 0;
      v.down = (grab === "fin" ? finOf(by.look).land : GRAB * THUD) + 1.2;
      if (by.team === "me") by.safe = max(by.safe, grab === "fin" ? finOf(by.look).dur : GRAB);
      if (grab === "fin") this.emit({ e: "finisher", who: by });
    } else if (!blocked && (at.fells || (v.y > 0.3 && heavy))) { v.down = 1.35; v.vy = a === "upper" ? 8.4 : a === "low" ? 2.6 : 4.6; v.y = max(v.y, 0.01); this.emit({ e: "down", who: v }); }
    this.hurt(v, blocked ? dmg * 0.15 : dmg);
  }
  private hurt(v: Actor, n: number) {
    if (v.hp <= 0) return;
    // A friend can be hurt, but only the script can lose him.
    v.hp = max(v.team === "ally" ? 30 : v.owes ? 12 : this.booked(v) ? 1 : 0, v.hp - n);
    // Half way through what they have left to show, it is time to show it.
    if (v.owes && v.hp <= max((v.max * v.owes) / 3, v.max * v.flees)) v.due = min(v.due, this.life);
    if (v.team === "me") this.earn(v, n * 0.7);
    if (v.hp <= 0) return v.team === "me" ? this.fall() : this.beaten(v);
    if (v.flees && !v.owes && v.hp < v.max * v.flees && !v.held) this.flee(v);
  }
  /** Still has a scene to play when they are nearly done for. However hard the blow, nobody goes down before it. */
  private booked(v: Actor) { return this.mids.some((m) => !m.done && "key" in m.when && m.when.key === v.key); }
  private beaten(v: Actor) {
    v.hp = 0; v.out = 0.01; v.down = 99; v.act = null; v.move = null; v.climb = null; v.block = false;
    if (!v.held) { v.vy = 6; v.y = max(0.01, v.y); v.vx = -v.face * 3; }
    this.emit({ e: "ko", who: v });
    this.earn(this.me, 6);
    if (v.key === "pleeboo") { this.live = false; this.drop("biryani", v.x, v.base); }
    else if (r1() < 0.42 || castOf(v.look).id !== "soldier") { const r = r1(); this.drop(r < 0.5 ? "chai" : r < 0.72 ? "mirchi" : r < 0.88 ? "nazar" : "biryani", v.x, v.base); }
    if (!this.left) { this.slow = 0.3; this.hold = 0.16; }
  }
  private drop(kind: DropId, x: number, y: number) {
    this.ids += 1;
    this.loot.push({ kind, x, y: y + 1, id: 1000 + this.ids, age: 0, fell: true, vy: 5 });
  }
  private flee(v: Actor) {
    v.leaving = true; v.team = "none"; v.act = null; v.stun = 0; v.down = 0; v.face = 1; v.pose = null; v.climb = null;
    this.emit({ e: "flee", who: v });
    this.emit({ e: "say", who: v, text: { nada: "Bye! This never happened!", aasiya: "This isn't over. My scarf is.", time: "I have another appointment, por favor!" }[v.look] ?? "Bye!", long: 1.6 });
  }
  /** Enough biryani is a life. With all of them still there, it is kept warm until one is missing. */
  private feast() {
    if (this.plates < PLATES || this.lives >= LIVES) return;
    this.plates = 0;
    this.lives += 1;
    this.emit({ e: "life", left: this.lives, got: true });
  }
  /** Out of life. One fewer to go round. */
  private fall() {
    const me = this.me;
    this.lives -= 1;
    me.hp = 0; me.down = 99; me.vy = 6; me.y = max(0.01, me.y); me.climb = null; me.act = null; me.block = false;
    this.slow = 0.25; this.hold = 0.2;
    this.emit({ e: "ko", who: me });
    this.emit({ e: "life", left: this.lives, got: false });
    this.fell = 1.7;
  }
  private fell = 0;
  private rise() {
    const me = this.me;
    if (this.lives <= 0) { this.mode = "over"; this.emit({ e: "over" }); return; }
    Object.assign(me, { hp: me.max, ghost: me.max, down: 0, stun: 0, safe: 3, held: null, grab: null, mate: null } satisfies Partial<Actor>);
    this.shots = []; this.gases = [];
    // A little room to breathe.
    for (const f of this.foes()) if (abs(f.x - me.x) < 4 && !this.giant(f)) { f.vx = sign(f.x - me.x || 1) * 9; f.stun = 0.6; f.act = null; }
    this.emit({ e: "rise", who: me });
    this.emit({ e: "poof", who: me });
    this.feast();
  }
  /** He was streaming. He was minding his own business. */
  private disturb(p: Actor, by: Actor) {
    p.team = "foe"; p.pose = null; p.stun = 0.5; p.vx = by.face * 1.5; p.hurtBy = "p2"; p.taken += 1; p.safe = 0.8; p.brain.rest = 1.6;
    this.live = true; this.liveFor = 0; this.hold = 0.12;
    this.emit({ e: "hit", who: p, by, a: "p2", dmg: 0, blocked: false });
    this.emit({ e: "live", who: p });
    this.emit({ e: "say", who: p, text: "Hey yo, what's up gang! This dumbass just hit me LIVE!", long: 2.6 });
  }

  /* --- power ups ---------------------------------------------------------------------------------------------- */

  private stage(by: Actor, to: Actor, id: string, show = false) {
    const face: 1 | -1 = by.x <= to.x ? 1 : -1;
    const x = max(this.walls[0] + 2.8, min(this.walls[1] - 2.8, (by.x + to.x) / 2));
    // A lecture is for the whole room. Fire spreads. Everything else is personal.
    const all = by.team === "me" ? [to, ...this.foes().filter((f) => f !== to && abs(f.x - x) < 11).sort((p, q) => abs(p.x - x) - abs(q.x - x))].slice(0, 9) : [to];
    this.special = { by, to, all, t: 0, dur: superOf(id).dur, at: x, next: 0, said: 0, id, show };
    for (const q of this.all) {
      if (q.out > 0 || q.leaving) continue;
      Object.assign(q, { act: null, stun: 0, down: 0, block: false, crouch: false, vx: 0, vy: 0, prep: 0, climb: null, move: null, kneel: false, held: null, grab: null, mate: null } satisfies Partial<Actor>);
      if (q === by || all.includes(q)) { q.base = 0; q.y = 0; }
    }
    by.face = face;
    for (const v of all) v.face = face === 1 ? -1 : 1;
    this.shots = [];
    this.emit({ e: "super", who: by, id });
  }
  private power(f: Actor) {
    if (f.xp < XP || this.special || f.down > 0 || f.climb) return false;
    const near = this.all.filter((v) => this.hostile(f, v) && v.team !== "none" && !v.mad && v.down <= 0.4 && abs(v.x - f.x) < (f.team === "me" ? 9 : 4)).sort((a, b) => abs(a.x - f.x) - abs(b.x - f.x));
    const v = near[0];
    if (!v) return false;
    const id = this.aceOf(f);
    if (v.block && f.team === "foe") {
      f.xp = 0; f.stun = 0.6; f.vx = -f.face * 3; this.hold = 0.12;
      this.owed(f);
      this.emit({ e: "foil", who: v, by: f });
      return true;
    }
    f.xp = 0;
    if (!this.owed(f)) f.ace += 1;
    if (f.team === "me") try { localStorage.setItem("play:ace:story", String(f.ace)); } catch { /* then it starts over next time */ }
    this.encore = ENCORE;
    this.stage(f, v, id);
    return true;
  }
  /** One fewer to show, blocked or not. */
  private owed(f: Actor) {
    if (!f.owes) return false;
    f.due = this.life + superOf(this.aceOf(f)).dur + 7; f.owes -= 1; f.ace += 1;
    return true;
  }
  private stepSpecial(dt: number) {
    const s = this.special!;
    s.t += dt;
    const { hits, lines } = superOf(s.id);
    const k = 1 - Math.exp(-dt * 7);
    s.by.x += (s.at - s.by.face * 1.3 - s.by.x) * k;
    s.all.forEach((v, i) => {
      // One in the hot seat; the rest in rows behind.
      const to = s.at + s.by.face * (1.3 + (i ? 0.9 + i * 0.85 : 0));
      v.x += (to - v.x) * k;
    });
    for (const q of this.all) if (q !== s.by && !s.all.includes(q) && q.out <= 0 && !q.leaving && q.team !== "none" && abs(q.x - s.at) < 3.4) q.x += (s.at + sign(q.x - s.at || 1) * 3.6 - q.x) * k;
    while (s.said < lines.length && s.t >= lines[s.said][0]) {
      const [at, who, text, lang] = lines[s.said];
      const until = lines[s.said + 1]?.[0] ?? Infinity;
      s.said += 1;
      const long = min(until - at - 0.05, 1.3 + text.length * 0.045);
      if (who !== "b") this.emit({ e: "say", who: who === "v" ? s.to : s.by, text, long, lang, room: until - at });
      if (who.includes("b")) this.emit({ e: "say", who: s.by, text, long, lang, double: true, room: until - at });
      // Everybody has eaten the same thing.
      if (who === "v" && s.id === "biryani") for (const q of s.all.slice(1, 3)) this.emit({ e: "say", who: q, text, long, lang, quiet: true });
    }
    while (!s.show && s.next < hits.length && s.t >= hits[s.next][0]) {
      const last = s.next === hits.length - 1;
      s.next += 1;
      this.hold = last ? 0.14 : 0.05;
      s.all.forEach((v, i) => {
        const mine = s.by.team === "me";
        const n = hits[s.next - 1][1] * (mine ? (s.id === "saddy" ? 1.55 : 1.35) : 0.55);
        v.taken += 1;
        if (!v.mad) v.hp = max(0, v.hp - n);
        if (i < 3 || s.id === "biryani") this.emit({ e: "beat", who: v, i: s.next - 1, last });
      });
    }
    if (s.t < s.dur) return;
    this.curtain?.();
    this.curtain = null;
    this.special = null;
    if (s.show) return;
    for (const v of s.all) {
      v.down = 1; v.safe = 1.1; v.vx = s.by.face * 2;
      if (v.hp <= 0) { v.hp = 0.01; this.hurt(v, 1); }
    }
    s.by.safe = 0.6;
  }

  /* --- where the floor is ---------------------------------------------------------------------------------------- */

  /** The highest thing under somebody at this height. */
  private under(x: number, y: number, but = -1): number {
    let best = 0;
    for (const q of this.level.plats) if (abs(x - q.x) <= q.w / 2 + 0.12 && q.y <= y + 0.02 && q.y > best && abs(q.y - but) > 0.05) best = q.y;
    return best;
  }
  private platAt(x: number, y: number): Plat | null { return this.level.plats.find((q) => abs(q.y - y) < 0.05 && abs(x - q.x) <= q.w / 2 + 0.2) ?? null; }
  /** Something overhead to get hold of. */
  private ledge(f: Actor): Plat | null {
    const h = this.up(f);
    return this.level.plats.filter((q) => q.y > h + 0.35 && q.y < h + GRIP && abs(f.x - q.x) < q.w / 2 + 0.35 && abs(q.y - f.through) > 0.05).sort((a, b) => b.y - a.y)[0] ?? null;
  }
  private ladder(f: Actor, down = false) {
    const h = this.up(f);
    return this.level.ladders.find((l) => abs(l.x - f.x) < 0.65 && (down ? h > l.y0 + 0.3 && h <= l.y1 + 0.1 : h < l.y1 - 0.25 && h >= l.y0 - 0.1)) ?? null;
  }
  private hang(f: Actor, q: Plat) {
    const h = this.up(f);
    f.climb = { kind: "ledge", t: 0, x: max(q.x - q.w / 2 + 0.3, min(q.x + q.w / 2 - 0.3, f.x)), from: h, top: q.y, bottom: h };
    f.vx = f.vy = 0; f.act = null;
    this.emit({ e: "climb", who: f });
  }
  private climbing(f: Actor, pad: Pad, dt: number) {
    const c = f.climb!;
    c.t += dt;
    if (c.kind === "ledge") {
      const u = min(1, c.t / 0.42);
      f.y = c.from + (c.top - c.from) * u * u * (3 - 2 * u) - f.base;
      f.x += (c.x - f.x) * min(1, dt * 12);
      if (u >= 1) { f.base = c.top; f.y = 0; f.climb = null; this.emit({ e: "land", who: f }); }
      return;
    }
    const v = pad.y * -3.4;
    f.x += (c.x - f.x) * min(1, dt * 14);
    f.y += v * dt; f.vy = 0;
    c.t += abs(v) * dt;
    const h = this.up(f);
    if (h >= c.top) { f.base = c.top; f.y = 0; f.climb = null; this.emit({ e: "land", who: f }); }
    else if (h <= c.bottom + 0.02) { f.base = c.bottom; f.y = 0; f.climb = null; }
  }

  /* --- you ------------------------------------------------------------------------------------------------------------ */

  private free(f: Actor) { return f.stun <= 0 && f.down <= 0 && !f.act && !f.grab && !f.held && !f.climb && !f.move; }
  private drive(pad: Pad) {
    const f = this.me;
    if (f.down > 0) { this.fingers.clear(); this.run.n = 0; }
    this.presses = this.presses.filter((p) => this.life - p.at < patience(p.step) && !(p.step && f.down > 0));
    // The last of a combo is kept for when there is somebody standing to do it to.
    const wait = f.y > 0 || (this.presses.some((q) => q.step === 4) && !this.aimAt(f));
    const p = this.presses.find((q) => !(q.step === 4 && wait));
    if (f.climb) {
      // Leaning out for long enough is letting go as well.
      this.lean = f.climb.kind === "ladder" && pad.x && !pad.y ? this.lean + 0.016 : 0;
      if (this.lean > 0.28) { this.lean = 0; f.climb = null; f.vy = 0; f.vx = pad.x * 4; f.y = max(f.y, 0.01); return; }
      if (f.climb.kind === "ladder" && p) {
        this.presses = [];
        // Up is up. Anything else is letting go.
        if (p.what !== "jump" || pad.x) { f.climb = null; f.vy = p.what === "jump" ? 6 : 0; f.vx = pad.x * 4; f.y = max(f.y, 0.01); }
      }
      return;
    }
    if (p) {
      const chain = ((f.act === "p1" || f.act === "p2") && f.actT > ATTACKS[f.act].to && p.what !== "power" && p.what !== "jump" && p.what !== this.hand) || (p.step > 1 && Boolean(f.act && f.y <= 0 && f.actT > ATTACKS[f.act].to));
      if ((this.free(f) || chain) && this.command(p.what, p.step > 1 ? { ...pad, y: 0 } : pad, p.step)) this.presses.splice(this.presses.indexOf(p), 1);
    }
    if (!this.free(f)) { f.block = f.block && f.stun > 0; return; }
    if (f.y > 0) {
      // Steering in the air, and reaching for the edge of things.
      f.vx += (pad.x * this.pace(f) - f.vx) * 0.12;
      if (pad.x) f.face = pad.x;
      if (pad.y < 0 && f.vy < 5.5) { const l = this.ladder(f); if (l) { this.grip(f, l); return; } const q = this.ledge(f); if (q && f.vy < 3.5) this.hang(f, q); }
      return;
    }
    if (pad.y < 0) { const l = this.ladder(f); if (l) { this.grip(f, l); return; } }
    if (pad.y > 0) { const l = f.base > 0 ? this.ladder(f, true) : null; if (l && !pad.x) { this.grip(f, l); f.y -= 0.05; return; } }
    f.block = pad.block;
    f.crouch = pad.y > 0;
    if (pad.x && !f.block) f.face = pad.x;
    f.vx = f.crouch || f.block ? 0 : pad.x * this.pace(f);
    // Held down on a ledge: through it.
    this.ducked = f.crouch && f.base > 0 ? this.ducked + 0.016 : 0;
  }
  private ducked = 0;
  private lean = 0;
  private grip(f: Actor, l: { x: number; y0: number; y1: number }) { f.climb = { kind: "ladder", t: 0, x: l.x, from: this.up(f), top: l.y1, bottom: l.y0 }; f.vx = f.vy = 0; f.y = this.up(f) - f.base + 0.02; }
  private letGo(f: Actor) { if (f.base <= 0) return; f.through = f.base; f.y = 0.01; f.vy = -1; f.crouch = false; }
  private pace(f: Actor) { return f.kit.speed * (f.team === "me" ? 1.3 : 1) * (f.hot > 0 ? 1.12 : 1); }
  /** Whoever they most likely mean. */
  private aimAt(f: Actor, back = 2.4): Actor | null {
    return this.all.filter((v) => this.hostile(f, v) && v.down <= 0 && abs(this.up(v) - this.up(f)) < 2.4 && ((v.x - f.x) * f.face > -0.3 || abs(v.x - f.x) < back)).sort((a, b) => abs(a.x - f.x) + ((a.x - f.x) * f.face < 0 ? 1.4 : 0) + (a.team === "none" ? 3 : 0) - abs(b.x - f.x) - ((b.x - f.x) * f.face < 0 ? 1.4 : 0) - (b.team === "none" ? 3 : 0))[0] ?? null;
  }
  private command(what: Press, pad: Pad, n = 0): boolean {
    const f = this.me;
    if (what === "power") return this.power(f);
    if (what === "jump") {
      if (f.y > 0 || f.prep > 0) return false;
      if (pad.y > 0 && f.base > 0) { this.letGo(f); return true; }
      if (this.ladder(f) && pad.x === 0) return true;
      f.prep = 0.05; f.toward = pad.x; f.block = f.crouch = false; f.still = 0;
      return true;
    }
    f.block = false;
    const v = this.aimAt(f);
    if (v && !pad.x) f.face = v.x >= f.x ? 1 : -1;
    f.target = v;
    if (f.y > 0) { this.swing(f, "air"); return true; }
    // Nobody throws somebody twice his size.
    if (n === 4 && v && !this.giant(v) && !v.mad) { this.hand = "jump"; f.combo = 0; this.swing(f, "fin"); return true; }
    const last = this.hand;
    this.hand = what;
    if (what === "lp" || what === "rp") {
      if (pad.y > 0) { this.swing(f, "upper"); f.crouch = false; return true; }
      f.combo = f.comboT > 0 && last !== what && (last === "lp" || last === "rp") ? f.combo + 1 : 1;
      f.comboT = 0.75;
      if (n > 1) f.combo = Math.min(f.combo, 2);
      this.swing(f, f.combo > 2 ? "p3" : what === "lp" ? "p1" : "p2");
      if (f.combo > 2) { f.combo = 0; this.hand = "jump"; }
      return true;
    }
    this.swing(f, pad.y > 0 ? "low" : what === "lk" ? "kick" : pad.x === f.face && n < 2 ? "sig" : "kick2");
    f.crouch = false;
    return true;
  }

  /* --- everybody else ------------------------------------------------------------------------------------------------------ */

  private think(f: Actor, dt: number) {
    const b = f.brain;
    b.think -= dt; b.rest -= dt; b.guard -= dt; b.hop -= dt; b.turn -= dt; b.move -= dt; f.shot += dt;
    if (f.climb) return this.climbing(f, { x: 0, y: -1, block: false }, dt);
    if (f.move) return this.moves(f, dt);
    const due = f.owes > 0 && this.life >= f.due && this.encore <= ENCORE - BREATH;
    // Cannot be punched out of it for ever.
    if (due && f.stun > 0 && !f.held) { f.stun = 0; f.safe = max(f.safe, 0.6); }
    if (!this.free(f)) { f.block = false; return; }
    // This one is for him, whoever else is in the way.
    const v = due ? this.me : this.pick(f);
    f.target = v;
    f.block = false;
    if (!v) { f.vx = 0; if (f.team === "ally" && this.mode === "play") this.follow(f); return; }
    if (f.y > 0) { f.vx += (sign(v.x - f.x) * f.kit.speed - f.vx) * 0.04; return; }
    const dx = v.x - f.x, gap = abs(dx), high = this.up(v) - f.base;
    if (this.giant(f)) return this.loom(f, v, gap);
    if (f.look === "soldier") return this.soldier(f, v, dt);
    if (abs(high) > 1.1 && v.y < 0.4) return this.chase(f, v, high);
    if (f.base > 0 && gap > 1.5 && this.under(f.x + sign(dx) * 0.8, f.base) < f.base - 0.5 && v.base < f.base - 0.5) { this.letGo(f); return; }
    f.face = dx >= 0 ? 1 : -1;
    if (due && v === this.me) {
      f.xp = XP;
      if (gap < 3.4 && v.y <= 0 && v.safe <= 0 && this.power(f)) return;
      f.vx = gap > 1.6 ? f.face * f.kit.speed * 1.15 : 0;
      return;
    }
    const keen = this.level.keen + (f.mad ? 0.35 : 0) + (f.special ? 0.12 : 0);
    // Only so many at once. The others make a face and wait their turn.
    if (f.team === "foe" && b.turn <= 0 && b.rest <= 0) {
      const busy = this.foes().filter((q) => q !== f && q.brain.turn > 0 && q.look !== "soldier").length;
      if (busy < (keen > 0.32 ? 2 : 1)) b.turn = 2.4 + r1() * 1.4;
    }
    const mine = f.team === "ally" ? b.rest <= 0 : b.turn > 0;
    if (f.look === "mujahid" && b.move <= 0 && gap < 5 && this.up(f) === f.base) { b.move = 6 + r1() * 5; f.move = { k: "fart", t: 0, done: false }; f.vx = 0; return; }
    if (v.act && v.actT < 0.07 && gap < 2.3 && r1() < keen * 0.35) b.guard = 0.3 + r1() * 0.3;
    if (b.guard > 0) { f.block = true; f.vx = 0; return; }
    if (mine) {
      if (f.special && f.xp >= XP && this.encore <= 0 && gap < 3.4 && v === this.me && v.y <= 0 && r1() < dt * 1.4 && this.power(f)) return;
      if (gap > 1.45 + (f.kit.reach - 1) * 2) { f.vx = f.face * f.kit.speed * (f.look === "mujahid" ? 1.05 : 0.95); if (gap < 2.6 && r1() < dt * 0.35) this.leap(f, 0.6); return; }
      f.vx = 0;
      if (b.think > 0) return;
      if (b.string <= 0) b.string = 1 + floor(r1() * (1.6 + keen * 3));
      b.string -= 1;
      const r = r1();
      const a: AttackId = f.look === "mujahid" ? (r < 0.4 ? "p1" : r < 0.65 ? "p2" : r < 0.85 ? "p3" : "upper")
        : b.string <= 0 && r < 0.22 + keen * 0.2 ? "sig" : r < 0.35 ? "p1" : r < 0.6 ? "p2" : r < 0.72 ? "kick" : r < 0.84 ? "kick2" : r < 0.93 ? "p3" : "low";
      this.swing(f, a);
      b.think = b.string > 0 ? ATTACKS[a].dur + 0.02 : ATTACKS[a].dur + 0.35 + r1() * (0.8 - keen * 0.5);
      if (b.string <= 0) { b.turn = 0; b.rest = (f.team === "ally" ? 0.9 : f.mad ? 0.5 : 1.3 - keen) + r1() * 1.1; }
      return;
    }
    // Waiting: at arm's length and a bit, on whichever side there is room.
    const want = v.x + b.side * (2.5 + (f.n % 3) * 0.75), off = want - f.x;
    if (want < this.walls[0] + 0.6 || want > this.walls[1] - 0.6) b.side *= -1;
    f.vx = abs(off) > 0.35 ? sign(off) * f.kit.speed * 0.7 : 0;
  }
  private pick(f: Actor): Actor | null {
    const list = this.all.filter((v) => this.hostile(f, v) && v.team !== "none" && !(f.team === "ally" && v.mad));
    if (!list.length) return null;
    const cost = (v: Actor) => abs(v.x - f.x) + abs(this.up(v) - this.up(f)) * 1.5 + (v.down > 0 ? 3 : 0) + (f.team === "foe" && v.team === "ally" ? (f.n % 3 === 0 ? -2 : 3) : 0);
    if (f.target && list.includes(f.target) && f.brain.plan > this.life) return f.target;
    f.brain.plan = this.life + 1.2;
    return list.sort((a, b) => cost(a) - cost(b))[0];
  }
  private follow(f: Actor) {
    const want = this.me.x - this.me.face * 2.1, off = want - f.x;
    if (abs(off) > 14) { f.x = want; return; }
    if (f.base > 0 && this.me.base < f.base) return this.letGo(f);
    f.vx = abs(off) > 0.7 ? sign(off) * f.kit.speed * (abs(off) > 4 ? 1.45 : 1) : 0;
    f.face = abs(off) > 0.7 ? (off > 0 ? 1 : -1) : this.me.face;
  }
  /** Up after somebody, or down after them. */
  private chase(f: Actor, v: Actor, high: number) {
    const b = f.brain, dx = v.x - f.x;
    f.face = dx >= 0 ? 1 : -1;
    if (high < 0) { f.vx = f.face * f.kit.speed; if (abs(dx) < 4 && b.hop <= 0) { b.hop = 0.8; this.letGo(f); } return; }
    // The next step up on the way there.
    const steps = this.level.plats.filter((q) => q.y > f.base + 0.4 && q.y <= f.base + 2.9 && q.y <= v.base + 0.1 && abs(q.x - v.x) < 14 && q.x > this.walls[0] && q.x < this.walls[1]);
    const q = steps.sort((p, w) => abs(p.x - f.x) + abs(p.x - v.x) * 0.8 - (p.y === v.base ? 2 : 0) - abs(w.x - f.x) - abs(w.x - v.x) * 0.8 + (w.y === v.base ? 2 : 0))[0];
    if (!q) { f.vx = abs(dx) > 2.5 ? f.face * f.kit.speed * 0.8 : 0; return; }
    const to = max(q.x - q.w / 2 + 0.4, min(q.x + q.w / 2 - 0.4, v.x));
    const off = to - f.x;
    f.face = off >= 0 ? 1 : -1;
    if (abs(off) > 0.5) { f.vx = f.face * f.kit.speed; return; }
    f.vx = 0;
    if (b.hop <= 0) { b.hop = 1 + r1() * (1.2 - this.level.keen); this.leap(f, q.y - f.base + 0.35); f.vx = 0; }
  }
  private leap(f: Actor, high: number) { f.vy = Math.sqrt(2 * GRAVITY * high); f.y = 0.01; f.vx = f.face * f.kit.speed * 0.9; this.emit({ e: "jump", who: f }); }

  private soldier(f: Actor, v: Actor, dt: number) {
    const b = f.brain, dx = v.x - f.x, gap = abs(dx);
    f.face = dx >= 0 ? 1 : -1;
    if (b.aim > 0) {
      f.vx = 0;
      b.aim -= dt;
      if (b.aim > 0) return;
      const y = this.up(f) + (f.kneel ? 1.02 : 1.72), x = f.x + f.face * 1.15, v0 = 10.5;
      this.shots.push({ x, y, vx: f.face * v0, vy: f.slope * v0, age: 0 });
      f.shot = 0; b.shots -= 1;
      this.emit({ e: "shoot", x, y, dir: f.face });
      if (b.shots > 0) b.aim = 0.24;
      else { b.rest = 1.1 + r1() * (2 - this.level.keen); f.kneel = false; }
      return;
    }
    if (gap < 1.6 && abs(this.up(v) - f.base) < 1.2) {
      f.vx = 0;
      if (b.think <= 0) { b.think = 1.1 + r1(); this.swing(f, r1() < 0.5 ? "p2" : "kick"); }
      return;
    }
    const high = this.up(v) + (v.crouch ? 0.8 : 1.4) - this.up(f) - 1.65;
    const busy = this.foes().filter((q) => q !== f && q.brain.aim > 0).length;
    if (b.rest <= 0 && gap > 2.2 && gap < 11 && abs(high) < gap * 0.62 && busy < 3) {
      f.kneel = v.crouch && f.base === 0 && r1() < 0.35;
      f.slope = max(-0.65, min(0.65, abs(high) < 0.9 ? 0 : high / gap));
      b.shots = 1 + floor(r1() * (1.3 + this.level.keen * 2));
      b.aim = 0.95 - this.level.keen * 0.4;
      f.vx = 0;
      return;
    }
    // Keeps his distance, but keeps coming.
    const want = 5 + (f.n % 4) * 0.9;
    if (abs(this.up(v) - f.base) > 2.2 && gap < 6 && b.hop <= 0 && f.base === 0 && r1() < 0.02) return this.chase(f, v, this.up(v) - f.base);
    f.vx = f.base > 0 ? 0 : gap > want + 1 ? f.face * f.kit.speed : gap < want - 2 ? -f.face * f.kit.speed * 0.7 : 0;
    if (f.base > 0 && gap > 9) this.letGo(f);
  }

  /** Twice the size, twice the vape. */
  private loom(f: Actor, v: Actor, gap: number) {
    const b = f.brain;
    f.face = v.x >= f.x ? 1 : -1;
    if (b.move <= 0) {
      const near = gap < 3.4, k = !near && gap < 8.5 ? "vape" : near && r1() < 0.55 ? "stomp" : gap < 8.5 ? "vape" : null;
      if (k) { f.move = { k, t: 0, done: false }; f.vx = 0; b.move = 2.9 - this.level.keen + r1() * 1.2; return; }
    }
    if (gap > 2.3) { f.vx = f.face * 2.5; return; }
    f.vx = 0;
    if (b.think <= 0 && this.up(v) < 2.6) { this.swing(f, r1() < 0.5 ? "p2" : r1() < 0.5 ? "p3" : "kick2"); b.think = 1.5 + r1() * 0.8; }
  }
  private moves(f: Actor, dt: number) {
    const m = f.move!, me = this.me;
    m.t += dt; f.vx = 0;
    if (m.k === "fart") {
      if (!m.done && m.t > 0.55) { m.done = true; this.gases.push({ x: f.x - f.face * 0.9, y: f.base + 0.9, r: 1.25, age: 0, life: 4.2 }); this.emit({ e: "gas", who: f }); }
      if (m.t > 1) f.move = null;
      return;
    }
    if (m.k === "stomp") {
      if (!m.done && m.t > 0.75) { m.done = true; this.shocks.push({ x: f.x, y: f.base, r: 0.8, hit: false }); this.emit({ e: "stomp", who: f }); }
      if (m.t > 1.35) f.move = null;
      return;
    }
    // A long breath in, and a longer one out.
    if (!m.done && m.t > 1) { m.done = true; this.emit({ e: "vape", who: f }); }
    if (m.t > 1 && m.t < 2.7) {
      const dx = (me.x - f.x) * f.face;
      this.vapeT -= dt;
      if (dx > 0.3 && dx < 1.5 + (m.t - 1) * 9 && dx < 8.5 && this.up(me) < 2.1 && me.safe <= 0 && me.down <= 0) {
        if (me.y <= 0 && !me.climb) me.x = max(this.walls[0], min(this.walls[1], me.x + f.face * dt * (me.block ? 1.6 : 4.6)));
        if (this.vapeT <= 0) { this.vapeT = 0.26; me.taken += 1; this.stir(me, "disgusted", 0.8); this.hurt(me, (me.block ? 0.7 : 3.4) * f.power); this.emit({ e: "beat", who: me, i: 0, last: false, soft: true }); }
      }
    }
    if (m.t > 3) f.move = null;
  }

  /* --- everything that flies, hangs or lies about ------------------------------------------------------------------------------ */

  private world(dt: number) {
    const me = this.me;
    const inside = (x: number, y: number, v: Actor) => abs(x - v.x) < 0.42 && y > this.up(v) && y < this.up(v) + (v.crouch ? 1.32 : 2.25);
    for (const s of this.shots) {
      s.x += s.vx * dt; s.y += s.vy * dt; s.age += dt;
      for (const v of this.all) {
        if ((v.team !== "me" && v.team !== "ally") || v.safe > 0 || v.down > 0 || !inside(s.x, s.y, v)) continue;
        s.age = 99;
        this.emit({ e: "ping", x: s.x, y: s.y, blocked: v.block });
        if (v.charm) { v.charm = false; break; }
        v.taken += 1;
        this.stir(v, "hurt", 0.6);
        if (!v.block) { v.stun = 0.18; v.hurtBy = "p1"; v.vx = sign(s.vx) * 2; v.act = null; v.climb = null; if (v.base === 0 && v.y > 0) v.vy = min(v.vy, 0); }
        this.hurt(v, v.block ? 1 : 8 + this.level.keen * 5);
        break;
      }
    }
    this.shots = this.shots.filter((s) => s.age < 1.9 && s.y > 0);
    this.gasT -= dt;
    for (const g of this.gases) {
      g.age += dt; g.x += (me.x > g.x ? 1 : -1) * dt * 0.22;
      if (this.gasT <= 0 && abs(me.x - g.x) < g.r && abs(this.up(me) + 0.8 - g.y) < 1.4 && me.safe <= 0 && me.down <= 0) {
        this.gasT = 0.45; this.stir(me, "disgusted", 1); this.hurt(me, 2);
        if (!this.smelt) { this.smelt = true; this.emit({ e: "say", who: me, text: "Did you just FART?!", long: 1.6 }); }
      }
    }
    this.gases = this.gases.filter((g) => g.age < g.life);
    for (const s of this.shocks) {
      s.r += dt * 10;
      if (!s.hit && me.safe <= 0 && me.down <= 0 && me.y < 0.35 && !me.climb && abs(me.base - s.y) < 0.4 && abs(abs(me.x - s.x) - s.r) < 0.5) {
        s.hit = true;
        if (me.block) this.hurt(me, 3); else { me.down = 1.1; me.y = 0.01; me.vy = 6; me.act = null; this.emit({ e: "down", who: me }); this.hurt(me, 12); }
      }
    }
    this.shocks = this.shocks.filter((s) => s.r < 7);
    for (const q of this.level.swings ?? []) {
      const [x, y] = this.blade(q);
      if (me.safe <= 0 && me.down <= 0 && abs(me.x - x) < 0.75 && y < this.up(me) + 2.1 && y > this.up(me) - 0.4) {
        me.climb = null; me.down = 1.1; me.y = max(0.01, me.y); me.vy = 5; me.vx = (me.x >= x ? 1 : -1) * 6; me.act = null; me.taken += 1;
        this.emit({ e: "blade", x }); this.emit({ e: "down", who: me }); this.hurt(me, 14);
      }
    }
    for (const l of this.loot) {
      l.age += dt;
      if (l.fell) { const f = this.under(l.x, l.y - 0.01); l.vy -= 18 * dt; l.y += l.vy * dt; if (l.y <= f + 0.02 && l.vy < 0) { l.y = f; l.fell = false; } }
      if (l.age > 0.35 && me.down <= 0 && abs(l.x - me.x) < 0.8 && abs(l.y - this.up(me)) < 1.3) { l.age = -1; this.collect(l.kind); }
    }
    this.loot = this.loot.filter((l) => l.age >= 0);
  }
  /** Where the end of a pendulum is. */
  blade(q: { x: number; long: number; every: number; at?: number }): [number, number] {
    const a = Math.sin(((this.life + (q.at ?? 0)) / q.every) * Math.PI * 2) * 0.72;
    return [q.x + Math.sin(a) * q.long, q.long + 1.1 - Math.cos(a) * q.long];
  }
  private collect(k: DropId) {
    const me = this.me;
    if (k === "chai") me.hp = min(me.max, me.hp + 30);
    if (k === "mirchi") me.hot = 10;
    if (k === "nazar") me.charm = true;
    this.emit({ e: "pick", who: me, kind: k });
    if (k !== "biryani") return;
    me.hp = min(me.max, me.hp + 12);
    this.earn(me, 30);
    this.plates = min(PLATES, this.plates + 1);
    this.emit({ e: "plate", n: this.plates });
    this.feast();
  }

  /* --- moving --------------------------------------------------------------------------------------------------------------------- */

  private finish(f: Actor, h: Hold, dt: number) {
    const fin = finOf(h.look), by = f.grab ? f : f.mate, v = f.grab ? f.mate : f, was = h.t;
    h.t += dt;
    f.vx = f.vy = 0; f.stun = 0; f.act = null; f.block = f.crouch = false; f.prep = 0;
    if (!by || !v) { f.grab = f.held = null; f.mate = null; f.y = max(0, f.y); return; }
    if (f.grab) {
      const [x, y] = meAt(fin, h.t);
      f.x = h.at + f.face * x; f.y = y;
      fin.beats.forEach(([t, , spot], i) => { if (was < t && h.t >= t) { const last = i === fin.beats.length - 1; this.hold = max(this.hold, last ? 0.08 : 0.03); this.emit({ e: "knock", who: v, by: f, spot, last }); } });
      for (const t of fin.smoke ?? []) if (was < t && h.t >= t) this.emit({ e: "smoke", who: f });
      if (h.t >= fin.dur) { f.grab = null; f.mate = null; f.y = 0; }
      return;
    }
    f.down -= f.out > 0 ? 0 : dt;
    const p = themAt(fin, h.t), k = min(1, h.t / 0.12);
    f.x += (h.at + by.face * p.x - f.x) * k; f.y = p.y * k;
    if (h.t >= fin.land) { f.held = null; f.mate = null; f.y = 0; this.hold = 0.09; this.emit({ e: "down", who: f }); this.emit({ e: "thud", who: f }); this.splash(f, by); }
  }
  /** Whoever a flying person lands on. */
  private splash(f: Actor, by: Actor) {
    if (by.team !== "me") return;
    for (const v of this.foes()) if (v !== f && v.down <= 0 && abs(v.x - f.x) < 1.5 && abs(this.up(v) - this.up(f)) < 1) { if (this.giant(v) || v.mad) continue; v.down = 1.2; v.y = 0.01; v.vy = 4; v.act = null; this.emit({ e: "down", who: v }); this.hurt(v, 8); }
  }
  private motion(f: Actor, dt: number) {
    if (f.held?.k === "fin") return this.finish(f, f.held, dt);
    if (f.grab?.k === "fin") return this.finish(f, f.grab, dt);
    if (f.grab) { f.grab.t += dt / GRAB; f.vx = 0; if (f.grab.t >= 1 || f.down > 0) { f.grab = null; f.mate = null; } }
    if (f.held) {
      const h = f.held, by = f.mate;
      if (!by) { f.held = null; f.y = max(0, f.y); return; }
      h.t += dt / GRAB; if (f.out <= 0) f.down -= dt;
      const [x, y] = carried(h.k, h.t);
      f.x += (by.x + by.face * x - f.x) * min(1, dt * 22); f.y = y; f.vx = f.vy = 0;
      if (h.t >= THUD) { f.held = null; f.mate = null; f.y = 0.01; f.vy = 1.9; f.vx = by.face * 1.5; this.hold = 0.09; this.emit({ e: "down", who: f }); this.emit({ e: "thud", who: f }); this.splash(f, by); }
      return;
    }
    if (f.climb) { f.safe -= dt; f.hot = max(0, f.hot - dt); return; }
    f.comboT -= dt; f.safe -= dt; f.hot = max(0, f.hot - dt); f.still += dt; f.grow = max(0, f.grow - dt);
    if (f.out > 0) f.out += dt;
    const air = f.y > 0 || f.vy > 0;
    if (f.prep > 0) {
      f.prep -= dt;
      if (f.act || f.stun > 0 || f.down > 0) f.prep = 0;
      else if (f.prep <= 0) { f.prep = 0; f.vy = f.kit.jump; f.y = 0.01; f.vx = f.toward * this.pace(f); this.emit({ e: "jump", who: f }); }
    }
    if (f.act) {
      f.actT += dt;
      if (!air && f.act !== "air") f.vx *= Math.exp(-dt * 7);
      if (f.actT >= ATTACKS[f.act].dur || (f.act === "air" && f.y <= 0 && f.actT > 0.08)) f.act = null;
    }
    if (f.stun > 0) { f.stun -= dt; if (!air) f.vx *= Math.exp(-dt * 8); }
    if (f.down > 0) {
      if (!air) f.vx *= Math.exp(-dt * 6);
      if (f.out <= 0 && f.hp > 0 && f.pose !== "dead") f.down -= dt;
      if (f.down <= 0) { f.down = 0; f.safe = max(f.safe, 0.45); this.emit({ e: "rise", who: f }); }
    }
    f.x += f.vx * dt;
    if (air) {
      f.vy -= GRAVITY * dt;
      const h = this.up(f);
      f.y += f.vy * dt;
      if (f.vy <= 0) {
        // Whatever is below now is what they are going to land on.
        const to = this.under(f.x, h, f.through), now = this.up(f);
        if (to !== f.base) { f.y = now - to; f.base = to; }
        if (f.y <= 0) { f.y = 0; f.vy = 0; f.through = -1; if (!f.leaving) this.emit({ e: "land", who: f }); }
      }
    } else if (f.base > 0 && !this.platAt(f.x, f.base)) {
      const to = this.under(f.x, f.base);
      f.y = max(0.01, f.base - to); f.base = to; f.vy = -0.5;
    }
    // Whoever is waiting further on for their scene is not in this fight.
    if (!f.leaving && !f.to && this.mode === "play" && f.team !== "none") {
      const [a, b] = f.team === "me" ? this.walls : [this.walls[0] - 1.4, this.walls[1] + 1.4];
      // Those who come in from the side come in from the side.
      if (f.team === "me" || (f.x > a - 6 && f.x < b + 6)) f.x = max(min(a, max(f.x, a - 6)), min(max(b, f.x), f.x < a ? a : f.x > b ? b : f.x));
    }
    const before = floor(f.walk);
    if (f.y <= 0 && !f.act && f.stun <= 0 && f.down <= 0) f.walk += abs(f.vx) * dt * 1.15;
    if (floor(f.walk) !== before) this.emit({ e: "step", who: f });
  }
  private apart() {
    const up = this.all.filter((a) => a.down <= 0 && !a.leaving && a.team !== "none" && !a.held && !a.grab && !a.climb && a.y < 0.6);
    for (let i = 0; i < up.length; i += 1) for (let j = i + 1; j < up.length; j += 1) {
      const a = up[i], b = up[j];
      if (abs(a.base - b.base) > 0.6 || (a.team === "ally" && b.team === "me") || (a.team === "me" && b.team === "ally")) continue;
      const d = b.x - a.x, gap = (a.team === b.team ? 0.75 : 0.86) * (1 + (a.scale + b.scale - 2) * 0.6);
      if (abs(d) >= gap) continue;
      const push = (gap - abs(d)) * (d >= 0 ? 1 : -1) * 0.35;
      const A = this.giant(a) ? 0.1 : a.act ? 0.2 : 1, B = this.giant(b) ? 0.1 : b.act ? 0.2 : 1;
      a.x -= push * (A / (A + B)); b.x += push * (B / (A + B));
    }
  }
  private stroll(dt: number) {
    for (const a of this.all) {
      if (!a.to) continue;
      const off = a.to.x - a.x, v = a.kit.speed * (a.to.fast ? 1.35 : 0.75);
      if (abs(off) < v * dt * 1.5) { a.x = a.to.x; a.vx = 0; a.to = null; continue; }
      a.face = off > 0 ? 1 : -1; a.vx = a.face * v; a.act = null; a.stun = 0;
    }
    const l = this.lulu;
    if (l.to === null) return;
    const off = l.to - l.x, v = l.fast ? 5.5 : 1.7;
    l.face = off > 0 ? 1 : -1;
    if (abs(off) <= v * dt) { l.x = l.to; l.to = null; } else l.x += l.face * v * dt;
  }

  /* --- time -------------------------------------------------------------------------------------------------------------------------- */

  step(real: number) {
    this.life += real;
    if (this.mode === "over" || this.mode === "clear") return;
    if (this.hold > 0) { this.hold -= real; return; }
    this.slow += (1 - this.slow) * min(1, real * (this.slow < 0.5 ? 1.2 : 4));
    const dt = real * this.slow;
    for (const a of this.all) a.ghost += (a.hp - a.ghost) * min(1, dt * (a.ghost > a.hp ? 2.2 : 20));
    if (this.special) { this.stepSpecial(dt); return; }
    this.stroll(dt);
    if (this.mode === "talk") {
      for (const a of this.all) this.motion(a, dt);
      this.stepTalk(dt);
      return;
    }
    this.encore -= dt;
    if (this.live) this.liveFor += dt;
    if (this.fell > 0) { this.fell -= real; if (this.fell <= 0) this.rise(); }
    this.drive(this.pad);
    if (this.special) return;
    if (this.me.climb) this.climbing(this.me, this.pad, dt);
    for (const a of [...this.all]) {
      if (a === this.me || a.out > 0) continue;
      if (a.leaving) { if (a.down <= 0) { a.face = 1; a.vx = a.kit.speed * 1.9; } else if (a.y <= 0) { a.y = 0.01; a.vy = 8; a.vx = -13; } if (a.x > this.me.x + 16 || a.x < this.me.x - 18) this.remove(a); continue; }
      if (a.team === "foe" || a.team === "ally") this.think(a, dt);
      if (this.special) return;
    }
    for (const a of [...this.all]) this.motion(a, dt);
    for (const a of [...this.all]) if (a.out <= 0 && !a.leaving) this.strike(a);
    this.apart();
    this.world(dt);
    if (this.ducked > 0.7) { this.ducked = 0; this.letGo(this.me); }
    // The beaten make room, except at the very end, where they are the point.
    if (this.n < LEVELS.length - 1) for (const a of [...this.all]) if (a.out > (a.look === "soldier" || a.look === "mujahid" ? 2.6 : 14) && a.key !== "jakho") this.remove(a);
    this.story(dt);
  }
  private story(dt: number) {
    if (this.mode !== "play" || this.fell > 0) return;
    if (this.goal) { if (this.me.x >= this.goal.x && this.me.y <= 0 && !this.me.climb && this.me.down <= 0) { this.walls = [this.walls[0], this.level.long + 20]; this.next(); } return; }
    if (!this.wave) return;
    this.fightT += dt;
    this.release();
    for (const m of this.mids) {
      if (m.done) continue;
      const w = m.when, a = "key" in w ? this.who(w.key) : null;
      const now = "after" in w ? this.fightT >= w.after : "beaten" in w ? this.wave.keys.length - this.left >= w.beaten : Boolean(a && a.hp > 0 && a.hp <= a.max * w.hp && !a.held);
      if (!now) continue;
      m.done = true;
      const f = this.wave, p = this.pending, t = this.fightT;
      this.talk(m.talk, () => { this.mode = "play"; this.wave = f; this.pending = p; this.fightT = t; for (const k of f.keys) { const q = this.who(k); if (q && q.hp > 0) q.team = "foe"; } });
      return;
    }
    if (this.left) return;
    // A breath, so that the last one can hit the floor.
    this.rest_ += dt;
    if (this.rest_ < 1.3 || this.me.y > 0 || this.me.down > 0) return;
    this.rest_ = 0;
    this.wave = null;
    this.walls = [max(0.4, this.walls[0]), this.level.long + 20];
    this.next();
  }
  private rest_ = 0;
}
