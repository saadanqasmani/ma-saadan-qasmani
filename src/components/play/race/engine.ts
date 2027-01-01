import { TRIVIA } from "@/content/play/trivia";
import { castOf } from "@/lib/play/race/cast";
import type { Mood } from "@/lib/play/race/moods";
import type { Lines, RaceView } from "@/lib/play/types";
import {
  bailFor, crateLoot, distAt, DUR, entZ, FINISH, HEARTS, headStart, ITEMS, PLATES_FOR_TREAT, rng, RUNNER, speedAt, Street, thinkTime, THROWABLE,
  startTrack, timeAt, TRACK, tracksFor, watchmanAt, xOf, type Ent, type ItemId,
} from "@/lib/play/race/sim";

/*
 * One phone's race. It owns its own runner outright, keeps a best guess of
 * everybody else's, and knows nothing about pixels: the world draws it, the
 * HUD reads it, the sound listens to what it says happened.
 *
 * Phones talk rarely (the free realtime allowance is small) and predict the
 * rest, which works because the road and the speed are the same for all.
 */

export type Racer = { id: string; name: string; color: number; look: string; lines?: Lines };

type StateMsg = { k: "s"; i: string; t: number; d: number; v: number; x: number; j: number; p: number; f: number; h: number; c: number };
type ThrowMsg = { k: "th"; id: string; i: string; to: string; it: ItemId };
/** Someone changing track into me. */
type ShoveMsg = { k: "sh"; i: string; to: string; dir: -1 | 1; hard: boolean };
type HitMsg = { k: "hit"; id: string; i: string; from: string; it: ItemId; r: HitResult };
/** One of SHOUTS, over their head and next to their face at the top. */
type SayMsg = { k: "say"; i: string; n: number };
/** A slap, and what it knocked out of them. Whoever was slapped decides. */
type SlapMsg = { k: "sl"; i: string; to: string };
type LootMsg = { k: "lo"; i: string; to: string; p: number; it?: ItemId };
/** The question somebody is being asked, and a whisper about it. */
type AskMsg = { k: "q"; i: string; q: string; o: [string, string]; s: number };
type TipMsg = { k: "tip"; i: string; to: string; n: 0 | 1 };
/** From the back of the police van. */
type VanMsg = { k: "van"; i: string; to: string; g: Parcel };
export type Parcel = "chili" | "soap";
export type Msg = StateMsg | ThrowMsg | HitMsg | ShoveMsg | SayMsg | SlapMsg | LootMsg | AskMsg | TipMsg | VanMsg;

export const SHOUTS = [["😂", "HAHAHA!"], ["🫵", "You're next!"], ["😤", "Get out of my way!"], ["❤️", "Run, habibi, run!"]] as const;
/** Seconds between slaps, between shouts, and between parcels from the van. */
const WAIT = { slap: 3.5, shout: 1.6, van: 10 };
export type Plea = { id: string; name: string; q: string; o: [string, string]; until: number };
export type HitResult = "hit" | "dodged" | "blocked" | "batted";

/** What goes up comes down this fast. */
export const GRAVITY = 36;
const F = { slide: 1, boost: 2, drink: 4, trip: 8, shield: 16, stumble: 32, quiz: 64, smoke: 128, reverse: 256, slow: 512, slip: 1024 };

export type Runner = Racer & {
  /** Place on the starting line. */
  seat: number;
  me: boolean;
  d: number;
  v: number;
  track: number;
  x: number;
  y: number;
  vy: number;
  stride: number;
  spin: number;
  hearts: number;
  /** Where the watchman after them is. */
  chaser: number;
  out: boolean;
  outAt: number;
  slide: number;
  boost: number;
  drink: number;
  trip: number;
  shield: boolean;
  stumble: number;
  quiz: boolean;
  smoke: number;
  reverse: number;
  slow: number;
  slip: number;
  saying: { emoji: string; text: string; until: number } | null;
  heard: number;
};

export type Quiz = {
  question: string;
  options: [string, string];
  right: 0 | 1;
  /** Something to say about it afterwards. */
  note?: string;
  /** Race time when he runs out of patience. */
  until: number;
  think: number;
  picked: 0 | 1 | null;
  result: "right" | "wrong" | null;
  resolveAt: number;
  /** What friends whispered. They may be lying. */
  tips: { name: string; n: 0 | 1 }[];
};

export type Flight = { id: string; from: string; to: string; item: ItemId; t0: number; track: number; done: boolean };

export type GameEvent =
  | { e: "jump" | "land" | "slide" | "spin" | "move" | "plate" | "pad" | "treat" | "caught" | "right" | "wrong" | "arrested" | "go" | "tick" | "shove" | "shout"; who: Runner }
  | { e: "crash" | "smash" | "boom"; who: Runner; ent: Ent; z: number }
  | { e: "pick"; who: Runner; item: ItemId; held: boolean }
  | { e: "throw"; flight: Flight; who: Runner }
  | { e: "hit"; who: Runner; item: ItemId; result: HitResult; from?: Runner }
  | { e: "win"; who: Runner };

export type Note = { id: number; text: string; tone: "good" | "bad" | "info"; at: number };

export type Options = {
  racers: Racer[];
  asks: RaceView["asks"];
  meId: string;
  seed: number;
  /** Milliseconds, on this phone's clock. */
  startAt: number;
  round: number;
  saveKey: string;
  outs: string[];
  send: (m: Msg) => void;
  onOut: (dist: number) => void;
  /** I am at the biryani. Where everybody else was when I got there. */
  onMade: (dists: Record<string, number>) => void;
  onMissing: (id: string, dist: number) => void;
};

export class Engine {
  runners: Runner[];
  /** One road, everybody on it. */
  street: Street;
  me: Runner | null;
  t = -99;
  items: ItemId[] = [];
  plates = 0;
  flights: Flight[] = [];
  notes: Note[] = [];
  quiz: Quiz | null = null;
  caught = 0;
  target: string | null = null;
  winner: Runner | null = null;
  /** Things of mine that are gone from the street. */
  gone = new Set<number>();
  /** Whom the camera follows once I am out. */
  watching: string | null = null;
  raita = 0;
  safe = 0;

  private listeners = new Set<(e: GameEvent) => void>();
  private bail = 0;
  /** I have crossed the line, and am waiting to hear whether I was first. */
  made = false;
  private told = 0;
  private spinCd = 0;
  private jumps = 0;
  private spins = 0;
  private drinkFor = 0;
  private lastSend = 0;
  private lastSave = 0;
  private dirty = false;
  private asked = new Map<string, number>();
  private noteId = 0;
  private deck: number[];
  private coin: () => number;
  private lastTick = 9;
  private lastFrame = 0;

  constructor(private o: Options) {
    const n = o.racers.length;
    this.street = new Street(o.seed, tracksFor(n));
    this.runners = o.racers.map((r, seat) => ({
      ...r, seat, me: r.id === o.meId,
      d: 0, v: 0, track: startTrack(seat, n), x: xOf(startTrack(seat, n), tracksFor(n)), y: 0, vy: 0, stride: seat, spin: 0, hearts: HEARTS, chaser: -80,
      out: o.outs.includes(r.id), outAt: 0, slide: 0, boost: 0, drink: 0, trip: 0, shield: false, stumble: 0, quiz: false, smoke: 0, reverse: 0, slow: 0, slip: 0, saying: null, heard: 0,
    }));
    this.me = this.runners.find((r) => r.me) ?? null;
    this.coin = rng(o.seed ^ Math.imul((this.me?.seat ?? 0) + 3, 0x51ed27));
    this.deck = TRIVIA.map((_, i) => i);
    for (let i = this.deck.length - 1; i > 0; i -= 1) {
      const j = Math.floor(this.coin() * (i + 1));
      [this.deck[i], this.deck[j]] = [this.deck[j], this.deck[i]];
    }
    this.resume();
  }

  on(fn: (e: GameEvent) => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }
  /** Feelings that pass: what somebody is going through, and until when. */
  private stirred = new Map<string, { mood: Mood; until: number }>();
  private stir(r: Runner, mood: Mood, seconds: number) {
    this.stirred.set(r.id, { mood, until: this.t + seconds });
  }
  private react(e: GameEvent) {
    switch (e.e) {
      case "smash": return this.stir(e.who, "fierce", 0.8);
      case "crash": return this.stir(e.who, "hurt", 1.8);
      case "boom": return this.stir(e.who, "shocked", 2);
      case "treat": case "pad": return this.stir(e.who, "happy", 2);
      case "pick": return this.stir(e.who, ITEMS[e.item].kind === "bad" ? "disgusted" : "happy", 1.6);
      case "throw": return this.stir(e.who, "smug", 1.5);
      case "shove": return this.stir(e.who, "fierce", 0.9);
      case "caught": return this.stir(e.who, "shocked", 0.9);
      case "right": return this.stir(e.who, "proud", 2.4);
      case "wrong": return this.stir(e.who, "shocked", 1.5);
      case "hit": {
        if (e.result === "batted" || e.result === "blocked") return this.stir(e.who, "smug", 1.6);
        if (e.result === "dodged") return this.stir(e.who, "happy", 1);
        if (e.from && e.from !== e.who) this.stir(e.from, "happy", 2.2);
        // Drink and smoke wear off slowly.
        return this.stir(e.who, e.item === "beer" ? "drunk" : e.item === "smoke" ? "high" : e.item === "raita" ? "disgusted" : "dizzy", e.item === "beer" ? DUR.drink + 3 : e.item === "smoke" ? DUR.trip + 1.5 : 3);
      }
    }
  }
  /** What is written on their face right now. */
  mood(r: Runner): Mood {
    if (this.winner) return this.winner === r ? (castOf(r.look).sad ? "smug" : "happy") : this.t - r.outAt < 4 ? "crying" : "sad";
    if (r.out) return this.t - r.outAt < 3 ? "crying" : "sad";
    if (r.drink > 0) return "drunk";
    const now = this.stirred.get(r.id);
    const passing = now && now.until > this.t ? now.mood : null;
    if (r.quiz) return passing === "shocked" || passing === "proud" ? passing : "scared";
    if (r.stumble > 0) return "hurt";
    if (r.slip > 0 || r.reverse > 0) return "dizzy";
    if (r.trip > 0) return "high";
    if (passing) return passing;
    if (r.slow > 0) return "sleepy";
    if (r.boost > 0) return "fierce";
    if (this.t > 3 && r.d - r.chaser < 8) return "scared";
    if (r.shield) return "proud";
    if (r.hearts === 1) return "tired";
    if (this.t > 8 && this.alive.length > 1 && this.alive.every((o) => o === r || o.d < r.d - 6)) return "proud";
    return this.t > 40 && Math.sin(this.t * 0.3 + r.seat) > 0.6 ? "tired" : castOf(r.look).rests;
  }

  private emit(e: GameEvent) {
    this.react(e);
    this.listeners.forEach((fn) => fn(e));
  }
  private note(text: string, tone: Note["tone"] = "info") {
    this.notes = [...this.notes.slice(-2), { id: ++this.noteId, text, tone, at: this.t }];
  }

  get alive() {
    return this.runners.filter((r) => !r.out);
  }
  byId(id: string | null | undefined) {
    return this.runners.find((r) => r.id === id) ?? null;
  }
  /** Whoever the camera is on. */
  get focus(): Runner {
    if (this.winner) return this.winner;
    if (this.me && !this.me.out) return this.me;
    if (this.me && this.t - this.me.outAt < 3.2) return this.me;
    const w = this.byId(this.watching);
    if (w && !w.out) return w;
    return [...this.alive].sort((a, b) => b.d - a.d)[0] ?? this.me ?? this.runners[0];
  }
  watchNext() {
    const live = this.alive;
    if (!live.length) return;
    const i = live.findIndex((r) => r.id === this.focus.id);
    this.watching = live[(i + 1) % live.length].id;
  }

  /** Who a throw would go to: my pick, or the nearest one ahead, or behind. */
  get aim(): Runner | null {
    const me = this.me;
    if (!me) return null;
    const rivals = this.alive.filter((r) => !r.me);
    const picked = rivals.find((r) => r.id === this.target);
    if (picked) return picked;
    const ahead = rivals.filter((r) => r.d >= me.d).sort((a, b) => a.d - b.d);
    return ahead[0] ?? rivals.sort((a, b) => b.d - a.d)[0] ?? null;
  }
  cycleAim() {
    const rivals = this.alive.filter((r) => !r.me);
    if (!rivals.length) return;
    const i = rivals.findIndex((r) => r.id === this.aim?.id);
    this.target = rivals[(i + 1) % rivals.length].id;
  }

  /* --- the runner's hands ------------------------------------------------------ */

  private get free() {
    const m = this.me;
    return Boolean(m && !m.out && !this.quiz && !this.winner && this.t > -3);
  }

  move(dir: -1 | 1) {
    const m = this.me;
    if (!m || !this.free || m.drink > 0 || m.slip > 0) return;
    const to = Math.max(0, Math.min(this.street.tracks - 1, m.track + (m.reverse > 0 ? -dir : dir)));
    if (to === m.track) return;
    const from = m.track;
    m.track = to;
    this.dirty = true;
    this.emit({ e: "move", who: m });
    if (this.t > 1 && this.t > this.shoveAt) this.shove(m, (to - from) as -1 | 1);
  }
  private shoveAt = 0;
  /** Changing track into somebody pushes them out of it. Spinning, it hurts. */
  private shove(m: Runner, dir: -1 | 1) {
    const hit = this.alive.find((r) => !r.me && !r.quiz && r.track === m.track && Math.abs(r.d - m.d) < 1.9 && Math.abs(r.y - m.y) < 1);
    if (!hit) return;
    this.shoveAt = this.t + 0.7;
    const hard = m.spin > 0 || m.boost > 0;
    this.o.send({ k: "sh", i: m.id, to: hit.id, dir, hard });
    this.spend(1);
    hit.track = Math.max(0, Math.min(this.street.tracks - 1, hit.track + dir));
    this.emit({ e: "shove", who: hit });
    this.emit({ e: "shove", who: m });
    this.note(`Shoved ${hit.name}!`, "good");
  }
  private shoved(m: ShoveMsg) {
    const me = this.me;
    const by = this.byId(m.i);
    if (!by || by.me) return;
    const who = this.byId(m.to);
    if (who) this.emit({ e: "shove", who });
    if (!me || who !== me || me.out || this.quiz || this.winner || me.drink > 0 || this.safe > 0) return;
    if (me.shield) return this.note(`${by.name} bounced off your nazar.`, "good");
    const to = me.track + m.dir;
    const wall = to < 0 || to >= this.street.tracks;
    if (!wall) me.track = to;
    if (wall || m.hard) me.stumble = Math.max(me.stumble, 0.4);
    this.dirty = true;
    this.note(`${by.name} shoved you!`, "bad");
  }
  /* --- each other ------------------------------------------------------------------ */

  private slapAt = 0;
  private shoutAt = -9;
  private vanAt = 0;
  private pleas: Plea[] = [];
  private tipped = new Set<string>();

  shout(n: number) {
    const m = this.me;
    if (!m || !SHOUTS[n] || this.t - this.shoutAt < WAIT.shout) return;
    this.shoutAt = this.t;
    this.say(m, n);
    this.o.send({ k: "say", i: m.id, n });
    this.spend(1);
  }
  private say(r: Runner, n: number) {
    const [emoji, text] = SHOUTS[n] ?? SHOUTS[0];
    r.saying = { emoji, text: `${emoji} ${text}`, until: this.t + 2.4 };
    // Too far off to read it over their head.
    if (!r.me && (r.out || Math.abs(r.d - this.focus.d) > 30)) this.note(`${r.name}: ${emoji} ${text}`, "info");
    this.emit({ e: "shout", who: r });
  }

  /** Whoever is within reach of a hand. */
  get near(): Runner | null {
    const m = this.me;
    if (!m || !this.free || m.drink > 0 || this.t < 1 || this.t < this.slapAt) return null;
    return this.alive.filter((r) => !r.me && !r.quiz && Math.abs(r.d - m.d) < 4.5 && Math.abs(r.track - m.track) <= 1).sort((a, b) => Math.abs(a.d - m.d) - Math.abs(b.d - m.d))[0] ?? null;
  }
  slap() {
    const m = this.me, to = this.near;
    if (!m || !to) return;
    this.slapAt = this.t + WAIT.slap;
    this.o.send({ k: "sl", i: m.id, to: to.id });
    this.spend(1);
    this.emit({ e: "shove", who: to });
    this.note(`You slapped ${to.name}!`, "good");
  }
  private slapped(by: Runner, me: Runner) {
    if (me.out || this.quiz || this.winner || me.drink > 0 || this.safe > 0) return;
    if (me.shield) { me.shield = false; this.dirty = true; this.note(`Your nazar took ${by.name}'s slap.`, "good"); return; }
    const it = this.items.at(-1);
    const p = it ? 0 : Math.min(6, this.plates);
    if (it) this.items = this.items.slice(0, -1);
    this.plates -= p;
    me.stumble = Math.max(me.stumble, 0.35);
    this.safe = Math.max(this.safe, 1);
    this.dirty = true;
    this.note(it ? `${by.name} slapped you and took your ${ITEMS[it].name.toLowerCase()}!` : p ? `${by.name} slapped ${p} plates out of you!` : `${by.name} slapped you!`, "bad");
    this.o.send({ k: "lo", i: me.id, to: by.id, p, ...(it ? { it } : {}) });
    this.spend(1);
  }
  private loot(from: Runner, m: LootMsg) {
    const me = this.me!;
    if (me.out) return;
    if (m.it && THROWABLE.includes(m.it) && this.items.length < 2) { this.items = [...this.items, m.it]; this.note(`Stole ${from.name}'s ${ITEMS[m.it].name.toLowerCase()}!`, "good"); }
    else if (m.p > 0) { this.plates = Math.min(PLATES_FOR_TREAT - 1, this.plates + Math.min(6, m.p)); this.note(`+${Math.min(6, m.p)} of ${from.name}'s plates!`, "good"); }
  }

  /** A friend with a hand on their collar, who could do with an answer. True or not. */
  get plea(): Plea | null {
    if (!this.me || this.quiz || this.winner) return null;
    return this.pleas.find((p) => p.until > this.t && !this.tipped.has(p.id) && !this.byId(p.id)?.out) ?? null;
  }
  whisper(n: 0 | 1) {
    const p = this.plea;
    if (!p || !this.me) return;
    this.tipped.add(p.id);
    this.o.send({ k: "tip", i: this.me.id, to: p.id, n });
    this.spend(1);
    this.note(`You whispered "${p.o[n]}" to ${p.name}.`, "info");
  }

  /** Seconds until the van has something to send again. Null for anybody still running. */
  get van(): number | null {
    return this.me?.out && !this.winner && this.t - this.me.outAt > 3.2 && !this.focus.out ? Math.max(0, this.vanAt - this.t) : null;
  }
  parcel(g: Parcel) {
    const to = this.focus;
    if (this.van !== 0 || to.me || !this.me) return;
    this.vanAt = this.t + WAIT.van;
    this.o.send({ k: "van", i: this.me.id, to: to.id, g });
    this.note(g === "chili" ? `Turbo on its way to ${to.name}!` : `Soap under ${to.name}'s feet!`, "good");
  }

  /** What the others have to say to me, or about me. */
  private contact(m: SayMsg | SlapMsg | LootMsg | AskMsg | TipMsg | VanMsg) {
    const by = this.byId(m.i), me = this.me;
    if (!by || by.me) return;
    if (m.k === "say") return this.say(by, m.n);
    if (m.k === "q") {
      this.tipped.delete(by.id);
      this.pleas = [...this.pleas.filter((p) => p.id !== by.id && p.until > this.t), { id: by.id, name: by.name, q: String(m.q), o: m.o, until: this.t + Math.min(12, m.s) }];
      return;
    }
    const to = this.byId(m.to);
    if (m.k === "sl" && to) this.emit({ e: "shove", who: to });
    if (!me || to !== me) return;
    if (m.k === "sl") this.slapped(by, me);
    else if (m.k === "lo") this.loot(by, m);
    else if (m.k === "tip") { if (this.quiz && !this.quiz.result && !this.quiz.tips.some((q) => q.name === by.name)) this.quiz.tips.push({ name: by.name, n: m.n }); }
    else if (!me.out && !this.quiz && !this.winner) {
      if (m.g === "chili") { me.boost = Math.max(me.boost, DUR.boost); this.note(`${by.name} sent you turbo from the van!`, "good"); }
      else if (me.shield) { me.shield = false; this.note(`Your nazar stopped ${by.name}'s soap.`, "good"); }
      else if (this.safe <= 0) { me.slip = DUR.slip; this.note(`${by.name} threw soap from the van!`, "bad"); }
      this.dirty = true;
    }
  }

  jump() {
    const m = this.me;
    if (!m || !this.free || m.drink > 0 || this.t < 0) return;
    if (m.y > 0.05) return;
    m.vy = 11.4;
    m.y = 0.06;
    m.slide = 0;
    this.jumps += 1;
    this.dirty = true;
    this.emit({ e: "jump", who: m });
  }
  slide() {
    const m = this.me;
    if (!m || !this.free || m.drink > 0 || this.t < 0) return;
    if (m.y > 0.05) m.vy = -26;
    m.slide = DUR.slide;
    this.dirty = true;
    this.emit({ e: "slide", who: m });
  }
  /** A tap: spin through a crate, or drink faster if there is a beer in it. */
  tap() {
    const m = this.me;
    if (!m || !this.free) return;
    if (m.drink > 0) {
      const done = this.drinkFor - m.drink;
      m.drink = Math.max(DUR.drinkMin - done, m.drink - 0.12, 0.01);
      return;
    }
    if (this.t < 0 || this.spinCd > 0) return;
    m.spin = DUR.spin;
    m.slide = 0;
    this.spinCd = DUR.spin + 0.22;
    this.spins += 1;
    this.dirty = true;
    this.emit({ e: "spin", who: m });
  }
  use(slot: number) {
    const m = this.me;
    const item = this.items[slot];
    const to = this.aim;
    if (!m || !item || !to || !this.free || m.drink > 0 || this.t < 0) return;
    this.items = this.items.filter((_, i) => i !== slot);
    const id = `${m.seat}-${Math.round(this.t * 1000)}`;
    if (item === "smoke") m.smoke = 0.9;
    this.launch({ k: "th", id, i: m.id, to: to.id, it: item });
    this.o.send({ k: "th", id, i: m.id, to: to.id, it: item });
    this.spend(1);
    this.note(`${ITEMS[item].name} → ${to.name}`, "good");
  }
  answer(pick: 0 | 1 | null) {
    const q = this.quiz;
    const m = this.me;
    if (!q || q.result || !m) return;
    q.picked = pick;
    q.result = pick === q.right ? "right" : "wrong";
    q.resolveAt = this.t + (q.result === "right" ? 0.75 : 1.5);
    this.emit({ e: q.result, who: m });
  }

  /* --- the wire ------------------------------------------------------------------- */

  private launch(m: ThrowMsg) {
    const to = this.byId(m.to);
    const from = this.byId(m.i);
    if (!to || !from || this.flights.some((f) => f.id === m.id)) return;
    const flight: Flight = { id: m.id, from: m.i, to: m.to, item: m.it, t0: this.t, track: to.track, done: false };
    this.flights.push(flight);
    if (!from.me && m.it === "smoke") from.smoke = 0.9;
    this.emit({ e: "throw", flight, who: from });
  }

  receive(m: Msg) {
    if (m.k === "s") {
      const r = this.byId(m.i);
      if (!r || r.me || r.out) return;
      const first = r.heard === 0;
      r.heard = this.lastFrame;
      this.asked.delete(r.id);
      const lag = Math.max(0, Math.min(1.5, this.t - m.t));
      const d = m.d + m.v * lag;
      // Close enough is eased in by step(); a real jump is taken at once.
      if (first || Math.abs(d - r.d) > 22) r.d = d;
      this.net.set(r.id, { d, v: m.v, at: this.t, gap: m.c });
      r.v = m.v;
      r.track = m.x;
      r.hearts = m.h;
      const seen = this.counts.get(r.id) ?? { j: m.j, p: m.p };
      if (m.j !== seen.j) { r.vy = 11.4; r.y = 0.06; }
      if (m.p !== seen.p) r.spin = DUR.spin;
      this.counts.set(r.id, { j: m.j, p: m.p });
      const on = (bit: number, cur: number, len = 1) => (m.f & bit ? Math.max(cur, len) : 0);
      r.slide = m.f & F.slide ? Math.max(r.slide, 0.4) : r.slide;
      r.boost = on(F.boost, r.boost);
      r.drink = on(F.drink, r.drink);
      r.trip = on(F.trip, r.trip);
      r.stumble = on(F.stumble, r.stumble, 0.6);
      r.reverse = on(F.reverse, r.reverse);
      r.slow = on(F.slow, r.slow);
      r.slip = on(F.slip, r.slip, 0.6);
      r.shield = Boolean(m.f & F.shield);
      // Let go: nobody needs to whisper any more.
      if (r.quiz && !(m.f & F.quiz)) this.pleas = this.pleas.filter((p) => p.id !== r.id);
      r.quiz = Boolean(m.f & F.quiz);
    } else if (m.k === "sh") {
      this.shoved(m);
    } else if (m.k === "say" || m.k === "sl" || m.k === "lo" || m.k === "q" || m.k === "tip" || m.k === "van") {
      this.contact(m);
    } else if (m.k === "th") {
      if (this.byId(m.i)?.me) return;
      this.launch(m);
      const to = this.byId(m.to);
      if (to?.me && !to.out) this.note(`${this.byId(m.i)?.name ?? "Someone"} sent you ${ITEMS[m.it].name.toLowerCase()}!`, "bad");
    } else if (m.k === "hit") {
      const who = this.byId(m.i);
      const from = this.byId(m.from);
      if (!who || who.me) return;
      this.emit({ e: "hit", who, item: m.it, result: m.r, from: from ?? undefined });
      if (from?.me) {
        const what = ITEMS[m.it].name.toLowerCase();
        this.note(m.r === "hit" ? `Got ${who.name} with the ${what}!` : m.r === "dodged" ? `${who.name} dodged it.` : m.r === "batted" ? `${who.name} spun it away!` : `${who.name}'s nazar blocked it.`, m.r === "hit" ? "good" : "info");
      }
    }
  }
  private net = new Map<string, { d: number; v: number; at: number; gap: number }>();
  private counts = new Map<string, { j: number; p: number }>();

  /*
   * The free realtime allowance is a hundred messages a second for the whole
   * project, and one phone's news to n phones counts n times. So each phone
   * earns its share, saves up a few, and spends them when something happens.
   */
  private purse = Math.random();
  private lastEarn = Date.now();
  private get wage() {
    return Math.min(7, 72 / (this.runners.length * Math.max(1, this.alive.length)));
  }
  private spend(n: number) {
    this.purse -= n;
  }

  private broadcast(now: number) {
    const m = this.me;
    if (!m || m.out || this.winner) return;
    // News goes at once, routine as the budget allows.
    const since = now - this.lastSend;
    // The bigger the field, the less anyone may save up, or ten could spend at once.
    const most = Math.max(1.2, Math.min(3, this.wage));
    this.purse = Math.min(most, this.purse + ((now - this.lastEarn) / 1000) * this.wage);
    this.lastEarn = now;
    if (this.dirty ? this.purse < 1 || since < 90 : this.purse < Math.min(2, most) || since < 130) return;
    this.spend(1);
    this.lastSend = now;
    this.dirty = false;
    const f =
      (m.slide > 0 ? F.slide : 0) | (m.boost > 0 ? F.boost : 0) | (m.drink > 0 ? F.drink : 0) | (m.trip > 0 ? F.trip : 0) | (m.shield ? F.shield : 0) |
      (m.stumble > 0 ? F.stumble : 0) | (this.quiz ? F.quiz : 0) | (m.reverse > 0 ? F.reverse : 0) | (m.slow > 0 ? F.slow : 0) | (m.slip > 0 ? F.slip : 0);
    const r2 = (x: number) => Math.round(x * 100) / 100;
    this.o.send({ k: "s", i: m.id, t: r2(this.t), d: r2(m.d), v: r2(m.v), x: m.track, j: this.jumps, p: this.spins, f, h: m.hearts, c: r2(m.d - m.chaser) });
  }

  /* --- what the server says ----------------------------------------------------------- */

  sync(outs: string[], winnerId: string | null) {
    for (const id of outs) {
      const r = this.byId(id);
      if (r && !r.out) this.fall(r);
    }
    if (winnerId && !this.winner) {
      const w = this.byId(winnerId);
      if (w) {
        this.winner = w;
        w.out = false;
        this.quiz = null;
        w.quiz = false;
        this.emit({ e: "win", who: w });
      }
    }
  }

  private fall(r: Runner) {
    const first = this.runners.every((o) => !o.out);
    r.out = true;
    r.outAt = this.t;
    r.quiz = false;
    r.v = 0;
    if (r.me) this.quiz = null;
    else this.note((first && r.lines?.first) || r.lines?.out || `${r.name} got arrested.`, "info");
    this.emit({ e: "arrested", who: r });
  }

  /* --- time ------------------------------------------------------------------------------ */

  step(now: number, dt: number) {
    this.lastFrame = now;
    const before = this.t;
    this.t = (now - this.o.startAt) / 1000;
    if (this.t < 0) {
      const tick = Math.ceil(-this.t);
      if (tick < this.lastTick && tick <= 3) this.emit({ e: "tick", who: this.runners[0] });
      this.lastTick = tick;
    } else if (before < 0 && before > -90) this.emit({ e: "go", who: this.runners[0] });

    for (const r of this.runners) {
      if (r.saying && r.saying.until < this.t) r.saying = null;
      if (r.me) this.stepMe(r, dt);
      else this.stepOther(r, dt, now);
      r.stride += dt * (7 + r.v * 0.4) * (r.v > 0.5 ? 1 : 0);
    }
    this.stepFlights();
    this.broadcast(now);
    if (this.notes.length && this.t - this.notes[0].at > 2.4) this.notes = this.notes.filter((n) => this.t - n.at <= 2.4);
    if (now - this.lastSave > 1000) this.save(now);
  }

  private stepOther(r: Runner, dt: number, now: number) {
    for (const k of ["slide", "spin", "smoke"] as const) r[k] = Math.max(0, r[k] - dt);
    this.air(r, dt);
    this.shift(r, dt);
    if (this.winner || r.out) {
      if (r === this.winner) {
        r.v += (9 - r.v) * Math.min(1, dt * 2);
        r.d += r.v * dt;
        r.chaser -= dt * 8;
      }
      return;
    }
    const m = this.net.get(r.id);
    if (!m) {
      // Not a word yet: assume a clean run until told otherwise.
      r.v = this.t > 0 ? speedAt(this.t) * RUNNER : 0;
      r.d = Math.max(0, distAt(this.t) * RUNNER);
      r.chaser = watchmanAt(this.t, 0);
    } else {
      const age = this.t - m.at;
      const v = age < 2.5 ? m.v : 0;
      const guess = m.d + m.v * Math.min(age, 2.5);
      r.d += v * dt + (guess - r.d) * Math.min(1, dt * 5);
      const gap = Math.max(0.9, m.gap);
      r.chaser += (r.d - gap - r.chaser) * Math.min(1, dt * 6);
    }
    // Silence for a while: ask the server to ask them.
    const since = now - (r.heard || this.o.startAt + 4000);
    if (this.t > 6 && since > 8000 && now - (this.asked.get(r.id) ?? 0) > 4000) {
      this.asked.set(r.id, now);
      this.o.onMissing(r.id, r.d);
    }
  }

  private air(r: Runner, dt: number) {
    if (r.y <= 0 && r.vy <= 0) return;
    r.vy -= GRAVITY * dt;
    r.y += r.vy * dt;
    if (r.y <= 0) {
      r.y = 0;
      r.vy = 0;
      this.emit({ e: "land", who: r });
    }
  }
  private shift(r: Runner, dt: number) {
    let to = xOf(r.track, this.street.tracks);
    if (!r.me && !r.out) {
      // Two in one track run shoulder to shoulder, not through each other.
      const mate = this.runners.find((o) => o !== r && !o.out && o.track === r.track && Math.abs(o.d - r.d) < 1.5 && (o.me || o.seat < r.seat));
      if (mate) to += r.seat < mate.seat ? -0.6 : 0.6;
    }
    const step = 15 * dt;
    r.x += Math.max(-step, Math.min(step, to - r.x));
  }

  private stepMe(m: Runner, dt: number) {
    for (const k of ["slide", "spin", "boost", "drink", "trip", "stumble", "smoke", "reverse", "slow", "slip"] as const) {
      const was = m[k];
      m[k] = Math.max(0, was - dt);
      if (was > 0 && m[k] === 0) this.dirty = true;
    }
    this.spinCd = Math.max(0, this.spinCd - dt);
    this.raita = Math.max(0, this.raita - dt);
    this.safe = Math.max(0, this.safe - dt);
    this.air(m, dt);
    this.shift(m, dt);

    if (this.winner) {
      if (this.winner === m) {
        m.v += (9 - m.v) * Math.min(1, dt * 2);
        m.d += m.v * dt;
        m.chaser -= dt * 8;
      }
      return;
    }
    if (m.out || this.t < 0) return;
    if (this.made) {
      m.v += (9 - m.v) * Math.min(1, dt * 2);
      m.d += m.v * dt;
      return;
    }

    if (this.quiz) return this.stepQuiz(m, dt);

    // Slipstream: a little faster the further back you are, so the pack stays in sight of itself.
    const first = Math.max(m.d, ...this.alive.map((r) => r.d));
    const base = speedAt(this.t) * RUNNER * (1 + 0.09 * Math.max(0, Math.min(1, (first - m.d - 4) / 50)));
    let want = base;
    if (m.drink > 0) want = 0;
    else if (m.boost > 0) want = base * 1.55;
    else if (m.stumble > 0) want = base * 0.38;
    else if (m.slip > 0) want = base * 0.55;
    else if (m.slow > 0) want = base * 0.68;
    m.v += (want - m.v) * Math.min(1, dt * (want < m.v ? 12 : 5));
    const from = m.d;
    m.d += m.v * dt;
    this.touch(m, from, m.d);
    if (m.d >= FINISH) {
      this.made = true;
      this.o.onMade(Object.fromEntries(this.alive.filter((r) => r !== m).map((r) => [r.id, Math.round(r.d)])));
      return;
    }
    // How far it still is, said at the moments that matter.
    const signs: [number, string][] = [[FINISH / 2, "Halfway to the biryani!"], [1000, "1 km to go!"], [400, "You can smell it. 400 m!"]];
    for (let i = signs.length - 1; i >= 0; i -= 1) if (FINISH - m.d <= signs[i][0] && this.told <= i) { if (FINISH - from > signs[i][0]) this.note(signs[i][1], "good"); this.told = i + 1; break; }

    m.chaser = watchmanAt(this.t, this.bail);
    if (m.hearts <= 0 || m.chaser >= m.d - 0.9) this.stop(m);
  }

  /** Two about your friends, then one about the world, for as long as the friends last. */
  private nextAsk(n: number): RaceView["asks"][number] {
    const world = Math.floor(n / 3);
    const friend = this.o.asks[n - world];
    if (n % 3 !== 2 && friend) return friend;
    const [q, right, wrong] = TRIVIA[this.deck[n % this.deck.length]];
    return { q, right, wrong };
  }

  /** He has you by the collar. */
  private stop(m: Runner) {
    this.caught += 1;
    const { q: question, right, wrong, note } = this.nextAsk(this.caught - 1);
    const side = this.coin() < 0.5 ? 0 : 1;
    const think = thinkTime(this.caught - 1);
    this.quiz = { question, options: side === 0 ? [right, wrong] : [wrong, right], right: side, note, until: this.t + 0.7 + think, think, picked: null, result: null, resolveAt: 0, tips: [] };
    this.o.send({ k: "q", i: m.id, q: question, o: this.quiz.options, s: 0.7 + think });
    this.spend(1);
    m.v = 0;
    m.quiz = true;
    m.drink = m.boost = m.trip = m.reverse = m.slip = m.slow = m.stumble = 0;
    this.raita = 0;
    this.dirty = true;
    this.emit({ e: "caught", who: m });
  }

  private stepQuiz(m: Runner, dt: number) {
    const q = this.quiz!;
    m.v = 0;
    m.chaser += (m.d - 1.1 - m.chaser) * Math.min(1, dt * 7);
    if (!q.result) {
      if (this.t > q.until) this.answer(null);
      return;
    }
    if (this.t < q.resolveAt) return;
    if (q.result === "right") {
      this.quiz = null;
      m.quiz = false;
      m.hearts = Math.max(1, m.hearts);
      this.bail = bailFor(this.t, m.d, headStart(this.caught));
      this.safe = 2.6;
      this.dirty = true;
      this.note(q.note ? `Correct. ${q.note}` : "Correct. He lets you go. RUN!", "good");
    } else {
      const d = Math.round(m.d);
      this.fall(m);
      this.o.onOut(d);
    }
  }

  /** Everything between where I was and where I am. */
  private touch(m: Runner, from: number, to: number) {
    for (const e of this.street.window(from - 14, to + 8)) {
      if (this.gone.has(e.id)) continue;
      const z = entZ(e, this.t);
      if (z - e.half > to + 0.3 || z + e.half < from - 0.3) continue;
      if (Math.abs(m.x - xOf(e.track, this.street.tracks)) > (e.kind === "plate" ? 1.2 : 1.05)) continue;

      if (e.kind === "plate") {
        if (m.y > 1.7) continue;
        this.gone.add(e.id);
        this.plates += 1;
        this.emit({ e: "plate", who: m });
        if (this.plates >= PLATES_FOR_TREAT) {
          this.plates = 0;
          this.emit({ e: "treat", who: m });
          if (m.hearts < HEARTS) {
            m.hearts += 1;
            this.note("Full plate! +1 heart", "good");
          } else {
            m.boost = DUR.boost;
            this.note("Full plate! Turbo!", "good");
          }
        }
      } else if (e.kind === "pad") {
        if (m.y > 0.6) continue;
        this.gone.add(e.id);
        m.boost = Math.max(m.boost, 1.5);
        this.dirty = true;
        this.emit({ e: "pad", who: m });
      } else if (e.kind === "pick") {
        if (m.y > 1.9) continue;
        this.gone.add(e.id);
        this.take(m, e.item!);
      } else if (e.kind === "crate") {
        if (m.y > 1.0) continue;
        this.gone.add(e.id);
        const smashed = m.spin > 0 || m.boost > 0;
        this.emit({ e: "smash", who: m, ent: e, z });
        if (smashed) this.take(m, crateLoot(this.o.seed ^ m.seat, e));
        else if (this.safe <= 0) {
          m.stumble = 0.45;
          this.dirty = true;
          this.note("Tap to spin through crates!", "info");
        }
      } else {
        if (e.kind === "jump" && m.y > 0.8) continue;
        if (e.kind === "gas" && m.y > 1.0) continue;
        if (e.kind === "slide" && m.slide > 0 && m.y < 0.6) continue;
        this.crash(m, e, z);
      }
    }
  }

  private crash(m: Runner, e: Ent, z: number) {
    if (this.safe > 0 && e.kind !== "gas") {
      // Just been hit or just been let go: pass through, once.
      return;
    }
    this.gone.add(e.id);
    this.dirty = true;
    this.emit({ e: e.kind === "gas" ? "boom" : "crash", who: m, ent: e, z });
    if (m.boost > 0) return;
    if (m.shield) {
      m.shield = false;
      this.safe = 1;
      this.note("The nazar took that one.", "good");
      return;
    }
    m.hearts -= 1;
    m.stumble = DUR.stumble;
    m.v *= 0.25;
    this.safe = 1.9;
  }

  private take(m: Runner, item: ItemId) {
    this.dirty = true;
    const info = ITEMS[item];
    if (info.kind === "throw") {
      const held = this.items.length < 2;
      if (held) this.items = [...this.items, item];
      this.emit({ e: "pick", who: m, item, held });
      if (!held) this.note("Hands full! Throw something.", "info");
      return;
    }
    this.emit({ e: "pick", who: m, item, held: false });
    if (info.kind === "bad" && m.shield) {
      m.shield = false;
      this.note(`Nazar blocked the ${info.name.toLowerCase()}.`, "good");
      return;
    }
    this.note(`${info.name}: ${info.does}`, info.kind === "good" ? "good" : "bad");
    if (item === "chili") m.boost = DUR.boost;
    if (item === "nazar") m.shield = true;
    if (item === "pickle") m.slow = DUR.slow;
    if (item === "brownie") m.trip = Math.max(m.trip, DUR.brownie);
    if (item === "soap") {
      m.slip = DUR.slip;
      const side = this.coin() < 0.5 ? -1 : 1;
      const to = m.track + side;
      m.track = to < 0 || to >= this.street.tracks ? m.track - side : to;
    }
  }

  private stepFlights() {
    for (const f of this.flights) {
      if (f.done || this.t < f.t0 + DUR.flight) continue;
      f.done = true;
      const to = this.byId(f.to);
      if (!to?.me || to.out || this.winner || this.made) continue;
      let r: HitResult = "hit";
      if (this.quiz) r = "dodged";
      else if (ITEMS[f.item].dodge && to.spin > 0) r = "batted";
      else if (ITEMS[f.item].dodge && (Math.abs(to.x - xOf(f.track, this.street.tracks)) > TRACK * 0.54 || to.y > 1.1)) r = "dodged";
      else if (f.item === "beer" && to.drink > 0) r = "dodged";
      else if (to.shield) {
        r = "blocked";
        to.shield = false;
      }
      if (r === "hit") {
        if (f.item === "beer") {
          to.drink = this.drinkFor = DUR.drink;
          to.slide = 0;
          this.safe = Math.max(this.safe, DUR.drink + 0.8);
        }
        if (f.item === "smoke") to.trip = DUR.trip;
        if (f.item === "elaichi") to.reverse = DUR.reverse;
        if (f.item === "raita") this.raita = DUR.raita;
      } else if (r === "batted") this.note("Spun it away!", "good");
      else if (r === "blocked") this.note("The nazar blocked it.", "good");
      else if (!this.quiz) this.note("Dodged!", "good");
      this.dirty = true;
      this.emit({ e: "hit", who: to, item: f.item, result: r, from: this.byId(f.from) ?? undefined });
      this.o.send({ k: "hit", id: f.id, i: to.id, from: f.from, it: f.item, r });
      this.spend(1);
    }
    this.flights = this.flights.filter((f) => this.t < f.t0 + DUR.flight + 0.4);
  }

  /** What is on its way to me right now. */
  get incoming(): Flight[] {
    return this.flights.filter((f) => !f.done && f.to === this.me?.id);
  }

  /* --- surviving a reload --------------------------------------------------------------- */

  private save(now: number) {
    this.lastSave = now;
    const m = this.me;
    if (!m || m.out || this.t < 0) return;
    try {
      sessionStorage.setItem(this.o.saveKey, JSON.stringify({ d: m.d, h: m.hearts, b: this.bail, c: this.caught, p: this.plates, i: this.items }));
    } catch {
      // private mode; a reload just starts level with the pack
    }
  }
  private resume() {
    const m = this.me;
    const t = (Date.now() - this.o.startAt) / 1000;
    if (!m || t <= 0.5) return;
    m.d = distAt(t);
    try {
      const s = JSON.parse(sessionStorage.getItem(this.o.saveKey) ?? "null");
      if (s) {
        m.d = Math.min(m.d * 1.3, Number(s.d) || 0);
        m.hearts = Math.max(1, Math.min(HEARTS, Number(s.h) || 1));
        this.bail = Number(s.b) || 0;
        this.caught = Number(s.c) || 0;
        this.plates = Number(s.p) || 0;
        this.items = (Array.isArray(s.i) ? s.i : []).filter((x: ItemId) => THROWABLE.includes(x)).slice(0, 2);
      }
    } catch {
      // as above
    }
    this.safe = 2.5;
  }

  /** For the danger meter: seconds between him and me. */
  get lead(): number {
    const m = this.me;
    if (!m || this.t < 0) return 9;
    return Math.max(0, timeAt(m.d) - timeAt(m.chaser));
  }
}
