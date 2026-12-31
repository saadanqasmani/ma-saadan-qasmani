import { finOf, spinAt, themAt } from "./finishers";
import * as THREE from "three";
import { ATTACKS, ENTRANCE, type AttackId, type Grab } from "@/lib/play/fight/rules";
import { castOf, SCALE } from "@/lib/play/race/cast";
import { MOODS, type Feeling, type Mood } from "@/lib/play/race/moods";
import { bobble, setFace, type Rig } from "../race/people";
import { arc, bodyOf, forgetBody, type Drive } from "../race/motion";
import { clipOf, cycleOf, frame, put, sample, sway, type Parts } from "../race/moves";
import { GRAVITY, WALL, type Fighter } from "./engine";
import { OPEN, schoolOf } from "./styles";

/*
 * How everybody moves. A pose is a handful of angles; a move is a few poses
 * and the time between them; a person is a stance, a walk, a way in, three
 * punches, a kick and a party piece. Feet find the floor by themselves.
 *
 * Positive swings a limb forward, turns the chest to its left, leans ahead.
 */

export type P = {
  bow: number; twist: number; roll: number; nod: number; tilt: number; look: number;
  /** Shoulders: forward, out to the side. Elbows: up, and across. */
  aL: number; aR: number; oL: number; oR: number; eL: number; eR: number; hL: number; hR: number;
  /** Hips, knees (negative bends), feet, and how far apart they stand. */
  lL: number; lR: number; kL: number; kR: number; fL: number; fR: number; split: number;
  /** Off the ground, turned round, tipped over backwards, leaning sideways. */
  lift: number; spin: number; pitch: number; lean: number;
};
/** `ph`: they are walking, and this is how far through a step. */
export type Q = Partial<P> & { ph?: number };

const REST: P = { bow: 0, twist: 0, roll: 0, nod: 0, tilt: 0, look: 0, aL: 0, aR: 0, oL: 0.08, oR: 0.08, eL: 0.2, eR: 0.2, hL: 0, hR: 0, lL: 0, lR: 0, kL: -0.05, kR: -0.05, fL: 0, fR: 0, split: 0.05, lift: 0, spin: 0, pitch: 0, lean: 0 };
const KEYS = Object.keys(REST) as (keyof P)[];
const full = (q: Q, base: P = REST): P => ({ ...base, ...q });
const mix = (a: P, b: P, k: number): P => {
  const out = {} as P;
  for (const n of KEYS) out[n] = a[n] + (b[n] - a[n]) * k;
  return out;
};
const smooth = (x: number) => { const v = Math.max(0, Math.min(1, x)); return v * v * (3 - 2 * v); };
const { sin, cos, abs, max, min, PI } = Math;
/** Between poses at given moments. */
function along(t: number, keys: [number, P][]): P {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i += 1) if (t < keys[i][0]) return mix(keys[i - 1][1], keys[i][1], smooth((t - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0])));
  return keys[keys.length - 1][1];
}

/* --- the moves, to be handed out ------------------------------------------------------------ */

type Move = { w: Q; s: Q };
const LUNGE: Q = { lL: 0.65, kL: -0.55, lR: -0.6, kR: -0.15, fR: -0.35 };
const side = (l: boolean, q: { a?: number; o?: number; e?: number; h?: number }): Q => (l ? { aL: q.a, oL: q.o, eL: q.e, hL: q.h } : { aR: q.a, oR: q.o, eR: q.e, hR: q.h });
const clean = (q: Q): Q => Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined));
const m = (w: Q[], s: Q[]): Move => ({ w: clean(Object.assign({}, ...w)), s: clean(Object.assign({}, ...s)) });

const jab = (l: boolean, a = 1.52): Move => m([side(l, { a: 0.5, e: 2.3, o: 0.15 }), { twist: l ? 0.35 : -0.35 }], [side(l, { a, e: 0.05, o: -0.08, h: 0 }), LUNGE, { twist: l ? -0.6 : 0.6, bow: 0.16 }]);
const hook = (l: boolean): Move => m([side(l, { a: 0.9, o: 1.1, e: 0.7, h: 0 }), { twist: l ? 0.7 : -0.7 }], [side(l, { a: 1.5, o: 0.25, e: 0.35, h: -1.1 }), LUNGE, { twist: l ? -0.85 : 0.85, bow: 0.2, roll: l ? 0.15 : -0.15 }]);
const slap = (l: boolean): Move => m([side(l, { a: 1.1, o: 1.35, e: 0.35 }), { twist: l ? 0.6 : -0.6 }], [side(l, { a: 1.55, o: -0.45, e: 0.2 }), { twist: l ? -0.55 : 0.55, bow: 0.1, lL: 0.35, lR: -0.35, kL: -0.25 }]);
const back = (l: boolean): Move => m([side(l, { a: 1.35, o: -0.7, e: 1.5 }), { twist: l ? -0.5 : 0.5 }], [side(l, { a: 1.55, o: 0.35, e: 0.05 }), LUNGE, { twist: l ? 0.35 : -0.35, tilt: 0.1 }]);
const palm = (l: boolean): Move => m([side(l, { a: 0.2, o: 0.2, e: 2.1 }), { bow: -0.05 }], [side(l, { a: 1.5, o: -0.05, e: 0 }), { bow: 0.05, twist: l ? -0.4 : 0.4, lL: 0.4, kL: -0.3, lR: -0.35 }]);
const BOTH: Move = m([{ aL: 0.2, aR: 0.2, eL: 2.2, eR: 2.2, bow: -0.15 }], [{ aL: 1.5, aR: 1.5, eL: 0, eR: 0, oL: -0.05, oR: -0.05, bow: 0.25 }, LUNGE]);
const SLAM: Move = m([{ aL: 2.9, aR: 2.9, eL: 0.5, eR: 0.5, oL: -0.1, oR: -0.1, bow: -0.3, nod: -0.2 }], [{ aL: 0.95, aR: 0.95, eL: 0.15, eR: 0.15, oL: -0.15, oR: -0.15, bow: 0.65 }, LUNGE]);
const elbow = (l: boolean): Move => m([side(l, { a: 0.8, o: 0.9, e: 2.4 }), { twist: l ? 0.6 : -0.6 }], [side(l, { a: 1.6, o: 0.1, e: 2.5, h: -0.3 }), LUNGE, { twist: l ? -1 : 1, bow: 0.15 }]);
const CHOP: Move = m([{ aR: 2.8, eR: 1.1, oR: 0.4, twist: -0.4 }], [{ aR: 1.15, eR: 0.1, oR: -0.1, twist: 0.5, bow: 0.3 }, LUNGE]);
const POINT: Move = m([{ aR: 0.8, eR: 2.2, twist: -0.2, nod: -0.1 }], [{ aR: 1.6, eR: 0, oR: -0.05, twist: 0.5, bow: 0.2, nod: -0.05, aL: -0.4, eL: 0.6 }, LUNGE]);

const front = (h: number): Move => m([{ lR: 1.35, kR: -2, bow: -0.1 }], [{ lR: h, kR: -0.05, fR: 0.5, bow: -0.42 - max(0, h - 1.6) * 0.5, lL: -0.12, kL: -0.12, aL: 0.5, aR: -0.5, eL: 1, eR: 0.6, oL: 0.5, oR: 0.5, nod: 0.25 }]);
const knee = m([{ lR: -0.5, kR: -0.8, aL: 1.6, aR: 1.6, eL: 0.4, eR: 0.4 }], [{ lR: 1.75, kR: -2.1, bow: 0.25, aL: 0.6, aR: 0.6, eL: 1.3, eR: 1.3, lift: 0.12 }]);
const STOMP: Move = m([{ lR: 1.55, kR: -1.7, aL: 0.6, aR: 0.6, oL: 0.9, oR: 0.9, bow: -0.15 }], [{ lR: 0.95, kR: -0.15, bow: 0.35, aL: 0.4, aR: 0.4, oL: 0.9, oR: 0.9, lL: -0.35, kL: -0.6 }]);
const LOW: Move = m([{ lL: 1.45, kL: -2.2, lR: 1.05, kR: -2, bow: 0.5 }], [{ lL: 1.6, kL: -2.4, lR: 1.45, kR: -0.05, fR: 0.4, bow: 0.55, aL: 0.2, aR: -0.4, oL: 0.8, oR: 0.8, nod: -0.3 }]);
const UPPER = (l: boolean): Move => m([side(l, { a: -0.5, e: 1.7 }), { lL: 1.2, kL: -1.9, lR: 0.5, kR: -1.4, bow: 0.55, twist: l ? 0.5 : -0.5 }], [side(l, { a: 2.65, e: 0.55, o: -0.1 }), { lL: 0.15, kL: -0.1, lR: -0.35, kR: -0.2, bow: -0.22, nod: -0.35, twist: l ? -0.5 : 0.5, lift: 0.18 }]);
const FLY: Move = m([{ lR: 1.2, kR: -1.7, lL: 0.8, kL: -1.8 }], [{ lR: 1.1, kR: -0.05, fR: 0.4, lL: 0.7, kL: -2, bow: -0.15, aL: 0.8, aR: -0.6, eL: 1.2, eR: 0.7, oL: 0.6, oR: 0.6 }]);
const with_ = (a: Move, w: Q, s: Q = w): Move => ({ w: { ...a.w, ...w }, s: { ...a.s, ...s } });

type Style = {
  /** Standing ready. */
  guard: Q;
  /** Breathing, bouncing, posing: added on top. */
  idle: (t: number) => Q;
  walk: (s: number, back: boolean) => Q;
  moves: Partial<Record<AttackId, Move>>;
  intro: (t: number) => Q & { x?: number };
  win: (t: number) => Q;
};

const BOX: Q = { twist: -0.35, lL: 0.32, kL: -0.4, lR: -0.38, kR: -0.3, fR: -0.15, aL: 1, eL: 1.75, aR: 0.7, eR: 2.05, oL: 0.05, oR: 0.12, bow: 0.12, split: 0.1 };
const bob = (t: number, f: number, k: number): Q => ({ kL: -0.4 - abs(sin(t * f)) * k, kR: -0.3 - abs(sin(t * f)) * k, eL: 1.75 + sin(t * f * 2) * 0.05 });
const stride = (s: number, big = 0.5, lift = 0.9): Q => ({ ph: s, lL: sin(s) * big + 0.05, lR: -sin(s) * big + 0.05, kL: -max(0, cos(s)) * lift - 0.12, kR: -max(0, -cos(s)) * lift - 0.12 });
const swing = (s: number, k = 0.45): Q => ({ aL: -sin(s) * k, aR: sin(s) * k, eL: 0.35, eR: 0.35, twist: sin(s) * 0.12 });
/** Walks from outside to their mark in `d` seconds, then does `then`. */
const arrive = (t: number, d: number, from: number, walk: Q, then: Q) => ({ ...(t < d ? walk : then), x: from * (1 - min(1, t / d)) });
const hop = (t: number, f: number) => abs(sin(t * f));

const STYLES: Record<string, Style> = {
  lilichka: {
    guard: { twist: -0.45, lL: 0.28, kL: -0.12, lR: -0.2, kR: -0.05, aL: 0.7, eL: 1.9, hL: 0.4, aR: -0.35, oR: 0.75, eR: 1.05, hR: -0.6, roll: -0.08, tilt: 0.1, nod: -0.06 },
    idle: (t) => ({ roll: -0.08 + sin(t * 2) * 0.05, tilt: 0.1 + sin(t * 1.1) * 0.05, eL: 1.9 + sin(t * 2.4) * 0.12 }),
    walk: (s) => ({ ...stride(s, 0.55, 0.7), split: -0.06, roll: sin(s) * 0.12, twist: sin(s) * 0.22, aL: -sin(s) * 0.5, eL: 0.4, aR: -0.35, oR: 0.75, eR: 1.05, nod: -0.1 }),
    moves: { p1: slap(true), p2: slap(false), p3: with_(back(false), { spin: 0 }, { spin: 2 * PI }), kick: front(1.55), upper: UPPER(true), sig: with_(front(1.75), { spin: PI * 0.5 }, { spin: 2 * PI, lift: 0.15 }) },
    intro: (t) => arrive(t, 1.7, -4.2, { ...stride(t * 6.5, 0.55, 0.7), split: -0.08, roll: sin(t * 6.5) * 0.14, twist: sin(t * 6.5) * 0.25, aL: -sin(t * 6.5) * 0.5, eL: 0.4, aR: -0.35, oR: 0.75, eR: 1.05, nod: -0.1 },
      t < 2.3 ? { aL: 2.5, eL: 1.9, oL: 0.5, tilt: -0.3, twist: 0.5, roll: 0.12, aR: -0.35, oR: 0.75, eR: 1.05 } : { aR: -0.35, oR: 0.75, eR: 1.05, roll: -0.12, tilt: 0.16, twist: -0.5, spin: -0.5, aL: 0.9, eL: 2.1, hL: 0.6, nod: -0.05 }),
    win: (t) => ({ aR: -0.35, oR: 0.75, eR: 1.05, roll: -0.12 + sin(t * 2) * 0.05, tilt: 0.14, spin: -0.6 + sin(t * 0.8) * 0.3, aL: 1.6 + sin(t * 9) * 0.1, eL: 1.5, oL: 0.3, hL: 0.3 + sin(t * 9) * 0.35 }),
  },
  jakho: {
    guard: { twist: -0.2, bow: 0.12, aL: 1.15, aR: 0.95, oL: 0.22, oR: 0.24, eL: 0.6, eR: 0.75, hL: -0.1, hR: -0.1, lL: 0.12, lR: -0.12, kL: -0.08, nod: 0.02, split: 0.14 },
    idle: (t) => ({ lift: 0.05 + sin(t * 1.6) * 0.035, nod: 0.16 + sin(t * 0.7) * 0.03, eL: 0.25 + sin(t * 1.6) * 0.06, eR: 0.25 + sin(t * 1.6) * 0.06 }),
    walk: (s, b) => ({ lL: b ? -0.1 : 0.2, lR: -0.25, kL: -0.25, kR: -0.35, fL: -0.4, fR: -0.5, bow: b ? -0.1 : 0.18, lift: 0.14 + sin(s) * 0.02, aL: -0.35, aR: -0.35, eL: 0.2, eR: 0.2, nod: 0.05 }),
    moves: { p1: palm(true), p2: palm(false), p3: BOTH, kick: front(1.25), upper: UPPER(false), sig: with_(BOTH, { lift: 0.25, nod: 0.2 }, { lift: 0.1, bow: 0.1 }) },
    intro: (t) => ({ lift: max(0, 4.2 * (1 - smooth(t / 2.1))) + 0.05, fL: -0.6 * (1 - smooth(t / 2.1)), fR: -0.6 * (1 - smooth(t / 2.1)), aL: 0.95, aR: 0.95, eL: 1.75, eR: 1.75, oL: 0.05, oR: 0.05, hL: -1.15, hR: -1.15, nod: t < 2.2 ? 0.3 : 0.05, spin: -0.3 }),
    // Mewing: tongue up, lips shut, chin out, and a finger along the jaw so nobody misses it.
    win: (t) => ({ aL: 0.3, eL: 1.5, oL: -0.1, aR: 1.0, oR: -0.1, eR: 2.3 + sin(t * 1.6) * 0.07, hR: -0.2, tilt: 0.1, look: sin(t * 0.9) * 0.35, nod: -0.14 + sin(t) * 0.04, lift: 0.25 + sin(t * 1.5) * 0.08, fL: -0.5, fR: -0.5, spin: -0.5 }),
  },
  pleeboo: {
    guard: { twist: -0.25, lL: 0.35, kL: -0.5, lR: -0.35, kR: -0.4, split: 0.2, aL: 0.85, eL: 1.5, aR: 0.6, eR: 1.7, oL: 0.35, oR: 0.4, bow: 0.15 },
    idle: (t) => ({ roll: sin(t * 2.6) * 0.1, bow: 0.15 + sin(t * 5.2) * 0.025, kL: -0.5 + sin(t * 2.6) * 0.1, kR: -0.4 - sin(t * 2.6) * 0.1 }),
    walk: (s) => ({ ...stride(s, 0.42, 0.7), split: 0.22, roll: sin(s) * 0.2, oL: 0.6, oR: 0.6, aL: 0.3, aR: 0.3, eL: 0.9, eR: 0.9, bow: 0.05 }),
    moves: { p1: CHOP, p2: hook(true), p3: SLAM, kick: STOMP, upper: UPPER(false), sig: m([{ bow: 0.25, twist: 0.5, aL: 0.5, eL: 2.3, oL: 0.3, aR: -0.5, eR: 1.2, lL: 0.8, kL: -1.3, lR: 0.1, kR: -1 }], [{ bow: 0.5, twist: -0.95, aL: 0.9, eL: 2.5, oL: 0.75, hL: -0.3, aR: -0.7, eR: 0.8, oR: 0.4, nod: -0.2 }, LUNGE]) },
    intro: (t) => arrive(t, 1.9, -4, { ...stride(t * 5, 0.42, 0.8), split: 0.24, roll: sin(t * 5) * 0.22, aR: 1.5, eR: 0.9, oR: 0.1, oL: 0.5, eL: 0.6, nod: -0.05 }, { aR: 1.55, eR: 0.85, oR: -0.1, aL: 1.9 + sin(t * 10) * 0.12, oL: 0.8, eL: 1.2, split: 0.2, tilt: 0.12, nod: -0.08, spin: -0.4 }),
    win: (t) => ({ aR: 1.6, eR: 0.7, oR: -0.05, aL: 2.4, oL: 0.6 + sin(t * 8) * 0.15, eL: 0.7, split: 0.22, roll: sin(t * 5) * 0.12, spin: -0.5, kL: -0.2 - hop(t, 5) * 0.3, kR: -0.2 - hop(t, 5) * 0.3 }),
  },
  nada: {
    guard: { ...BOX, aL: 1.15, eL: 2, aR: 0.95, eR: 2.2, bow: 0.02 },
    idle: (t) => ({ lift: hop(t, 6.4) * 0.09, kL: -0.55 + hop(t, 6.4) * 0.3, kR: -0.5 + hop(t, 6.4) * 0.3, tilt: sin(t * 3.2) * 0.08 }),
    walk: (s) => ({ ...stride(s * 1.2, 0.55, 1.2), lift: hop(s * 1.2, 1) * 0.16, aL: 1.1, aR: 0.9, eL: 1.9, eR: 2 }),
    moves: { p1: with_(jab(true), {}, { lift: 0.06 }), p2: with_(jab(false), {}, { lift: 0.06 }), p3: with_(hook(false), {}, { lift: 0.25, spin: 2 * PI }), kick: with_(front(1.3), { lift: 0.2 }, { lift: 0.3, lL: 0.5, kL: -1.4 }), upper: UPPER(false), sig: m([{ aL: 1.4, aR: 1.4, oL: 0.2, oR: 0.2, bow: 0.1 }], [{ spin: 6 * PI, aL: 0.2, aR: 0.2, oL: 1.5, oR: 1.5, eL: 0.05, eR: 0.05, lift: 0.2, lL: 0.3, kL: -1 }]) },
    intro: (t) => arrive(t, 1.6, -4.4, { ...stride(t * 9, 0.7, 1.4), lift: hop(t, 9) * 0.35, ...swing(t * 9, 1), tilt: sin(t * 9) * 0.12 }, { aL: 2.6, oL: 0.35, eL: 0.35 + sin(t * 16) * 0.3, aR: 2.6, oR: 0.35, eR: 0.35 - sin(t * 16) * 0.3, lift: hop(t, 8) * 0.25, spin: -0.4 }),
    win: (t) => ({ lift: hop(t, 7) * 0.5, aL: 2.7, aR: 2.7, oL: 0.4, oR: 0.4, eL: 0.3, eR: 0.3, spin: -0.4 + sin(t * 3.5) * 0.4, kL: -0.6, kR: -0.6, tilt: sin(t * 7) * 0.12 }),
  },
  time: {
    guard: { twist: -0.15, lL: 0.25, kL: -0.2, lR: -0.25, kR: -0.12, aL: 1.25, eL: 0.75, aR: 1.15, eR: 0.8, oL: 0.5, oR: 0.5, bow: 0.05, nod: 0 },
    // Old school: the fists go round and round.
    idle: (t) => ({ aL: 0.95 + sin(t * 5) * 0.16, eL: 1.7 + cos(t * 5) * 0.2, aR: 1.05 - sin(t * 5) * 0.16, eR: 1.65 - cos(t * 5) * 0.2, bow: -0.08 + sin(t * 2.5) * 0.03 }),
    walk: (s) => ({ ...stride(s, 0.4, 0.8), aL: 0.95 + sin(s * 2) * 0.12, aR: 1.05 - sin(s * 2) * 0.12, eL: 1.7, eR: 1.65, bow: -0.06 }),
    moves: { p1: back(false), p2: jab(false), p3: with_(CHOP, {}, { bow: 0.35 }), kick: front(1.35), upper: UPPER(false), sig: m([{ aL: -1.2, eL: 0.2, oL: 0.6, twist: 0.8, bow: 0.1 }], [{ aL: 2.9, eL: 0.1, oL: 0, twist: -0.8, bow: 0.05 }, LUNGE]) },
    intro: (t) => arrive(t, 2, -3.6, { ...stride(t * 5.6, 0.5, 0.9), aL: 0.7, eL: 1.75, hL: -0.35, nod: 0.3, look: 0.15, aR: sin(t * 5.6) * 0.4 }, { aL: 1.35, eL: 1.1, oL: 0.1, aR: 1.3, eR: 1.5, hR: -0.5, nod: -0.02, tilt: 0.1, spin: -0.3, twist: 0.15 }),
    win: (t) => ({ aL: 1.5, eL: 1.2, oL: 0.05, aR: 0.4 + hop(t, 4) * 0.2, eR: 1.4, hR: -0.8, nod: 0.05, bow: -0.08, spin: -0.5, kL: -0.05 - hop(t, 2) * 0.15 }),
  },
  moses: {
    guard: { twist: -0.45, lL: 0.4, kL: -0.45, lR: -0.45, kR: -0.3, aL: 1.05, eL: 1.05, aR: 0.5, eR: 1.5, oL: 0.1, oR: 0.25, bow: 0.05, tilt: 0.06 },
    idle: (t) => ({ aL: 1.05 + sin(t * 1.8) * 0.14, eL: 1.05 + sin(t * 1.8 + 1) * 0.2, bow: 0.05 + sin(t * 1.8) * 0.05, roll: sin(t * 0.9) * 0.06 }),
    walk: (s) => ({ ...stride(s * 0.8, 0.75, 1), ...swing(s * 0.8, 0.6), bow: 0.08, nod: sin(s * 1.6) * 0.06 }),
    moves: { p1: jab(true, 1.6), p2: jab(false, 1.6), p3: elbow(false), kick: front(1.75), upper: with_(knee, {}, {}), sig: with_(front(1.5), { bow: 0.1 }, { bow: -0.75, lL: -0.3, lift: 0.04 }) },
    intro: (t) => arrive(t, 1.7, -4.6, { ...stride(t * 4.4, 0.9, 1.5), ...swing(t * 4.4, 0.7), bow: 0.1, nod: 0.1 }, t < 2.5 ? { aR: 1.5, eR: 1.7, hR: 0.1, twist: 0.1, spin: -0.4, tilt: 0.12, aL: 0.1 } : { aL: 0.2, aR: 0.2, oL: 0.7, oR: 0.7, eL: 1.2, eR: 1.2, bow: 0.12, nod: 0.1, spin: -0.3 }),
    win: (t) => ({ aR: 1.4 + sin(t * 3) * 0.06, eR: 1.6, hR: 0.1, tilt: 0.14, spin: -0.5, roll: sin(t * 2) * 0.05, aL: 0, lR: 0.35, kR: -0.3 }),
  },
  assel: {
    guard: { twist: -0.35, lL: 0.2, kL: -0.3, lR: -0.1, kR: -0.3, aL: 1.3, eL: 0.55, oL: -0.08, aR: 1.0, eR: 1.35, oR: -0.05, hR: -0.3 },
    idle: (t) => ({ aL: 1.6 + sin(t * 1.7) * 0.1, aR: 2.2 + cos(t * 1.7) * 0.1, lL: 0.95 + sin(t * 1.7) * 0.08, kR: -0.3 + sin(t * 1.7) * 0.05 }),
    walk: (s) => ({ ...stride(s * 1.1, 0.6, 1), aL: 1.5, eL: 0.7, aR: 1.9, eR: 1.2, oR: 0.4, bow: 0.12 }),
    moves: { p1: palm(true), p2: CHOP, p3: with_(back(true), {}, { spin: 2 * PI }), kick: with_(front(1.6), {}, { spin: -2 * PI }), upper: UPPER(true), sig: m([{ lL: 0.8, kL: -1.6, lR: 0.4, kR: -1.4, bow: 0.4, aL: -0.4, aR: -0.4 }], [{ lR: 1.5, kR: 0, fR: 0.5, lL: 0.9, kL: -2.2, bow: -0.2, aL: 1.6, eL: 0.1, aR: -0.8, oR: 0.6, lift: 0.75 }]) },
    intro: (t) => arrive(t, 1.3, -4.6, { spin: t < 1.2 ? -t * PI * 3.1 : 0, lift: 1.1 * sin(min(1, t / 1.3) * PI), lL: 1.1, kL: -1.7, lR: 0.7, kR: -1.7, aL: 1.2, aR: 1.2, bow: 0.5 }, t < 2.2 ? { bow: 0.75, nod: 0.25, aL: 0.9, aR: 0.9, eL: 1.7, eR: 1.7, hL: -0.75, hR: -0.75, spin: -0.2 } : { lL: 0.95, kL: -1.4, fL: -0.5, aL: 1.6, eL: 0.6, aR: 2.4, eR: 1.4, oR: 0.5, twist: -0.4 }),
    win: (t) => ({ aL: 0.9, aR: 0.9, eL: 1.7, eR: 1.7, hL: -0.75, hR: -0.75, bow: t % 4 < 1.4 ? 0.6 * sin((t % 4) / 1.4 * PI) : 0, spin: -0.5, tilt: 0.1 }),
  },
  mujahid: {
    guard: { bow: 0.3, nod: 0.12, aL: 0.25, aR: 0.15, eL: 0.4, eR: 0.35, oL: 0.05, oR: 0.05, lL: 0.2, kL: -0.25, lR: -0.2, kR: -0.2, twist: -0.2, tilt: -0.08 },
    idle: (t) => ({ bow: 0.3 + sin(t * 1.1) * 0.04, roll: sin(t * 0.8) * 0.05, aL: 0.25 + sin(t * 0.9) * 0.05, aR: 0.15 + cos(t * 0.9) * 0.05 }),
    walk: (s) => ({ ...stride(s * 0.85, 0.38, 0.45), bow: 0.34, nod: 0.2, aL: 0.2 + sin(s) * 0.08, aR: 0.2 - sin(s) * 0.08, eL: 0.2, eR: 0.2, roll: sin(s * 0.85) * 0.08 }),
    moves: { p1: back(false), p2: slap(true), p3: with_(hook(false), {}, { bow: 0.45 }), kick: front(1.2), upper: elbow(true), sig: with_(STOMP, { lR: 1.7, bow: -0.3 }, { lR: 1.4, kR: 0, bow: -0.4, fR: 0.5 }) },
    intro: (t) => arrive(t, 2.3, -3.2, { ...stride(t * 4, 0.35, 0.4), bow: 0.38, nod: 0.3, aL: 0.15, aR: 0.15, eL: 0.15, eR: 0.15 }, { bow: 0.12, nod: -0.25, tilt: 0.2, aL: 0.2, aR: 0.2, oL: 0.35, oR: 0.35, eL: 0.9, eR: 0.9, spin: -0.4 }),
    win: (t) => ({ bow: 0.18, nod: 0.05, tilt: 0.12, aL: 0.95, aR: 0.95, eL: 1.75, eR: 1.75, hL: -1.15, hR: -1.15, spin: -0.7, roll: sin(t * 0.8) * 0.03 }),
  },
  saddy: {
    // One hand behind the back, the other making a point.
    guard: { twist: -0.35, lL: 0.28, kL: -0.25, lR: -0.3, kR: -0.15, aL: 1.2, eL: 1.35, oL: 0.05, aR: -0.45, eR: 0.9, hR: -0.7, oR: 0.1, bow: -0.02 },
    idle: (t) => ({ eL: 1.35 + sin(t * 3.4) * 0.16, aL: 1.2 + sin(t * 1.7) * 0.06, nod: sin(t * 1.7) * 0.06, roll: sin(t * 1.1) * 0.03 }),
    walk: (s) => ({ ...stride(s, 0.45, 0.8), aL: 1.15, eL: 1.3 + sin(s * 2) * 0.1, aR: -0.45, eR: 0.9, hR: -0.7, nod: 0.02 }),
    moves: { p1: with_(POINT, {}, {}), p2: slap(true), p3: with_(CHOP, {}, { nod: 0.1 }), kick: front(1.4), upper: UPPER(false), sig: m([{ lL: 0.9, kL: -1.4, lR: 0.2, kR: -1, bow: 0.2, aR: 1.8, eR: 1.5 }], [{ pitch: 0.75, lR: 0.75, kR: 0, fR: 0.4, lL: 0.9, kL: -1.7, bow: 0.3, nod: 0.3, aR: 1.7, eR: 0.3, aL: -0.6 }]) },
    intro: (t) => arrive(t, 2, -3.8, { ...stride(t * 5.4, 0.45, 0.8), aL: 0.85, eL: 1.7, hL: -0.3, nod: 0.28, aR: -0.45, eR: 0.9, hR: -0.7 }, { aL: 1.5, eL: 1.7 + sin(t * 7) * 0.12, oL: 0.2, aR: -0.45, eR: 0.9, hR: -0.7, nod: -0.05, spin: -0.35, tilt: 0.06 }),
    win: (t) => ({ aL: 0.5, aR: 0.5, oL: 0.8, oR: 0.8, eL: 1, eR: 1, hL: 0.4, hR: 0.4, bow: -0.06, nod: -0.05 + sin(t * 2) * 0.05, spin: -0.5, tilt: sin(t * 1.4) * 0.08 }),
  },
  aasiya: {
    guard: { ...BOX, split: 0.12, aL: 1.45, eL: 1.15, oL: 0.3, hL: 0, aR: 1.3, eR: 1.4, oR: 0.32, hR: 0 },
    idle: (t) => bob(t, 3.6, 0.12),
    walk: (s) => ({ ...stride(s * 1.1, 0.42, 0.7), aL: 1, eL: 1.8, aR: 0.75, eR: 2, bow: 0.1 }),
    moves: { p1: jab(true), p2: jab(false), p3: elbow(false), kick: with_(front(1.4), {}, { spin: 2 * PI }), upper: UPPER(false), sig: m([{ aR: 2.4, eR: 1.4, oR: 0.7, twist: -0.8 }], [{ aR: 1.5, eR: 0, oR: -0.2, twist: 0.8, bow: 0.2 }, LUNGE]) },
    intro: (t) => arrive(t, 1.2, -5, { ...stride(t * 11, 0.85, 1.5), ...swing(t * 11, 0.9), eL: 1.4, eR: 1.4, bow: 0.25 }, t < 1.8 ? { pitch: 0.25, lL: 0.7, kL: -0.2, lR: -0.1, kR: -0.9, aL: 0.8, aR: -0.8, oL: 0.6, oR: 0.6 } : t < 2.7 ? { aL: 1.9, eL: 2.2, hL: -0.2, aR: 1.9, eR: 2.2, hR: -0.2, nod: 0.08, tilt: sin(t * 8) * 0.08, spin: -0.4 } : BOX),
    win: (t) => ({ aL: 1.9, eL: 2.1, hL: -0.2, aR: -0.35, oR: 0.75, eR: 1.05, hR: -0.6, spin: -0.5, tilt: 0.08 + sin(t * 1.6) * 0.05, nod: -0.08 }),
  },
  basim: {
    // Tall, square, gloves at the temples, weight on the back foot.
    guard: { twist: -0.25, lL: 0.35, kL: -0.4, lR: -0.25, kR: -0.15, aL: 1.45, eL: 1.75, oL: 0.12, hL: -0.1, aR: 1.25, eR: 2.05, oR: 0.12, hR: -0.1, bow: 0.02, nod: 0.08 },
    idle: (t) => ({ kL: -0.4 - max(0, sin(t * 4.2)) * 0.25, eL: 1.75 + sin(t * 4.2) * 0.1 }),
    walk: (s) => ({ ...stride(s, 0.5, 0.95), aL: 1.4, eL: 1.75, aR: 1.2, eR: 2, bow: 0.04 }),
    moves: { p1: jab(true), p2: jab(false), p3: elbow(false), kick: front(1.35), upper: with_(knee, {}, {}), sig: with_(elbow(false), { twist: 0.9, bow: 0.1 }, { spin: 2 * PI, twist: 1, lift: 0.1 }) },
    // Strolls in, puts his palms together, bows, and is still hungry.
    intro: (t) => arrive(t, 1.8, -4, { ...stride(t * 5.4, 0.5, 0.9), ...swing(t * 5.4, 0.4) }, t < 2.6 ? { aL: 1.15, aR: 1.15, eL: 1.75, eR: 1.75, hL: -0.7, hR: -0.7, bow: 0.4 * sin(min(1, max(0, t - 1.8) / 0.8) * PI), nod: 0.15, spin: -0.3 } : { aL: 0.75, aR: 0.75, oL: 0.25, oR: 0.25, eL: 1.2, eR: 1.2, hL: 0.3, hR: 0.3, spin: -0.4 }),
    win: (t) => ({ aL: 0.9, aR: 0.9, oL: 0.35, oR: 0.35, eL: 1.2 + sin(t * 3) * 0.1, eR: 1.2 - sin(t * 3) * 0.1, hL: 0.35, hR: 0.35, spin: -0.5 }),
  },
};
export const styleOf = (id: string): Style => STYLES[id] ?? STYLES[castOf(id).model ?? ""] ?? STYLES.saddy;

const DEFAULTS: Record<AttackId, Move> = { p1: jab(true), p2: jab(false), p3: hook(false), kick: front(1.4), kick2: front(1.6), low: LOW, upper: UPPER(false), air: FLY, sig: front(1.6), fin: m([{ bow: 0.25, aL: 0.6, aR: 0.6, eL: 1.6, eR: 1.6, lL: 0.5, kL: -0.7, lR: -0.2, kR: -0.6 }], [{ bow: 0.4, aL: 1.55, aR: 1.55, eL: 0.2, eR: 0.2, lL: 0.7, kL: -0.9, lR: -0.4, kR: -0.4 }]) };

/* --- which one now ------------------------------------------------------------------------------- */

const CROUCH: Q = { lL: 1.25, kL: -2.1, lR: 0.75, kR: -1.9, bow: 0.5, aL: 1.2, aR: 1.1, eL: 1.9, eR: 1.9, nod: -0.25 };
const BLOCK: Q = { aL: 1.35, aR: 1.35, eL: 2, eR: 2, oL: -0.1, oR: -0.1, bow: 0.22, nod: 0.18, kL: -0.55, kR: -0.45, lL: 0.4, lR: -0.35, hL: -0.25, hR: -0.25 };
export const LYING: Q = { pitch: PI / 2 - 0.06, lL: 0.12, lR: 0.3, kL: -0.15, kR: -0.65, aL: 0.5, aR: 0.2, oL: 1.1, oR: 1.2, eL: 0.3, eR: 0.5, nod: 0.1, tilt: 0.3, lift: 0.1 };

export type Show = {
  pose: P; x?: number; snap: number;
  /** What they are up to, so that momentum carries over when it changes. */
  key: string;
  /** Nearer the front row, or the railing. */
  z?: number;
  /** Sinks into it. */
  dip?: number;
  feet: Drive["feet"]; phase?: number; limp?: number;
  /** A recording to wear over the pose. `path` instead of `u`: metres walked, for legs that match the ground. */
  real?: { clip: string; u?: number; path?: number; flip?: boolean; parts?: Parts; still?: boolean };
};
/** How high they pick their feet up. */
const HIGH: Record<string, number> = { nada: 0.3, pleeboo: 0.15, mujahid: 0.07, moses: 0.24, lilichka: 0.14, assel: 0.24, aasiya: 0.18, basim: 0.2 };
export const highOf = (id: string) => HIGH[id] ?? 0.17;

/*
 * The kinetic chain. A blow starts in the ground: hips and trunk go first, the
 * shoulder is thrown by them, and the forearm and fist come last of all.
 */
const LEAD: Partial<Record<keyof P, number>> = { lL: 0.2, lR: 0.2, kL: 0.2, kR: 0.2, fL: 0.2, fR: 0.2, twist: 0.14, bow: 0.12, roll: 0.1, spin: 0.08, look: 0.25, nod: 0.1, eL: -0.07, eR: -0.07, hL: -0.1, hR: -0.1 };
function chain(t: number, keys: [number, P][], from: number): P {
  const out = {} as P;
  const got = new Map<number, P>();
  for (const n of KEYS) {
    const lead = (LEAD[n] ?? 0) * from;
    let p = got.get(lead);
    if (!p) { p = along(t + lead, keys); got.set(lead, p); }
    out[n] = p[n];
  }
  return out;
}

/** What a blow lands with: a fist, a foot, or the point of an elbow ("fore") or a knee ("shin"). */
export type Limb = "handL" | "handR" | "footL" | "footR" | "foreL" | "foreR" | "shinL" | "shinR";
const LANDS: Record<string, Limb[]> = { jab: ["handL"], cross: ["handR"], jab2: ["handL"], cross2: ["handR"], hay: ["handR"], lunge: ["handR"], front: ["footR"], snap: ["footR"], round: ["footR"], high: ["footR"], side: ["footR"], mid: ["footR"], low: ["footL"], axe: ["handL", "handR"], swat: ["handR"], claw: ["handR"], knife: ["handL"],
  upcut: ["handR"], dig: ["handR"], lhook: ["handL"], straight: ["handR"], gyaku: ["handL"], chainL: ["handL"], chainR: ["handR"], chop: ["handR"], slam: ["handL", "handR"], knee: ["shinR"], push: ["footR"], teep: ["footR"], face: ["footR"] };
const other = (l: Limb) => (l.endsWith("L") ? l.replace(/L$/, "R") : l.replace(/R$/, "L")) as Limb;
const LIMBS = new Map<string, Limb[]>();
/** One of a string of blows: how long each takes, so that one of them lands exactly when it counts. */
function split(act: AttackId, n: number) {
  const at = ATTACKS[act];
  if (n < 2) return at.dur;
  return at.from / (Math.ceil(at.from / ((at.dur * 0.92) / n) - 0.4) + 0.4);
}
/** What they are hitting with at this moment, from when to when, and whether it is meant for the legs. */
export function aimOf(f: Fighter): { limbs: Limb[]; t: number; from: number; to: number; dur: number; low: boolean; more: boolean } | null {
  const act = f.act;
  if (!act) return null;
  const at = ATTACKS[act];
  const blow = schoolOf(f.look).blows[act];
  if (blow) {
    const parts: [string, boolean?][] = [[blow.clip, blow.flip], ...(blow.then ?? [])];
    const n = parts.length;
    const long = split(act, n);
    const i = min(n - 1, Math.floor(f.actT / long));
    const [clip, flip] = parts[i];
    const limbs = LANDS[clip] ?? [];
    return { limbs: flip ? limbs.map(other) : limbs, t: f.actT - i * long, from: n > 1 ? long * 0.4 : at.from, to: n > 1 ? long * 0.6 : at.to, dur: long, low: clip === "low", more: n > 1 && f.actT < long * (n - 1) + long * 0.6 };
  }
  const id = `${f.look}${act}`;
  let limbs = LIMBS.get(id);
  if (!limbs) {
    const guard = full(styleOf(f.look).guard);
    const mv = styleOf(f.look).moves[act] ?? DEFAULTS[act];
    const w = full(mv.w, guard), s = full(mv.s, guard);
    const l = s.aL > 0.5 ? abs(s.aL - w.aL) + abs(s.eL - w.eL) : 0, r = s.aR > 0.5 ? abs(s.aR - w.aR) + abs(s.eR - w.eR) : 0;
    const hand = (left: boolean): Limb => ((left ? s.eL : s.eR) > 2 ? (left ? "foreL" : "foreR") : left ? "handL" : "handR");
    limbs = s.lR > 0.7 && s.kR > -0.6 ? ["footR"] : s.lR > 0.9 ? ["shinR"] : abs(l - r) < 0.35 ? [hand(true), hand(false)] : [hand(l > r)];
    LIMBS.set(id, limbs);
  }
  return { limbs, t: f.actT, from: at.from, to: at.to, dur: at.dur, low: Boolean(at.low), more: false };
}

export function poseOf(f: Fighter, g: { stage: string; t: number; st: number }, time: number): Show {
  const s = styleOf(f.look);
  const guard = full(s.guard);
  const own = time + f.seat * 1.3;
  if (g.stage === "enter") {
    const t = g.t - f.seat * ENTRANCE;
    const q = s.intro(Math.max(0, t));
    const at = q.x ?? 0;
    delete q.x;
    // The moment before the bell, everybody finds their stance.
    const pose = t > ENTRANCE - 0.35 ? guard : full(q);
    const real: Show["real"] = t > ENTRANCE - 0.35 ? stance(f, own) : q.ph !== undefined ? { clip: schoolOf(f.look).walk, path: f.x * f.face + at, parts: { armL: 0.35, armR: 0.35 } } : undefined;
    return { real, pose, x: at * f.face, snap: 13, key: t > ENTRANCE - 0.35 ? "guard" : `in${q.ph !== undefined}${Math.floor(t * 1.4)}`, feet: q.ph !== undefined && t <= ENTRANCE - 0.35 ? "gait" : "plant", phase: q.ph };
  }
  if ((f.held ?? f.grab)?.k === "fin") return finPose(f, guard);
  if ((g.stage === "over" || g.stage === "done") && f.down <= 0 && g.st > 1.4) {
    const w = schoolOf(f.look).win;
    // Who floats, floats.
    const real: Show["real"] = w && !w.clip.startsWith("w_") && w.clip !== "teach" ? { clip: w.clip, u: sway(w.clip, own, w.pace), parts: w.parts } : undefined;
    return { pose: full({ ...s.win(own), lift: 0, spin: -0.45 }), real, snap: 9, key: "win", feet: "plant" };
  }
  if (f.held && f.held.k !== "fin") return { pose: heldPose(f.held.k, f.held.t), snap: 22, key: "held", feet: "free", limp: 0.35 };
  if (f.grab && f.grab.k !== "fin") return { pose: grabPose(f.grab.k, f.grab.t, guard), snap: 24, key: "grab", feet: "plant" };
  if (f.down > 0) {
    if (f.y > 0.05) return { pose: full({ pitch: 1.1, bow: 0.3, aL: 1.6, aR: 1.4, oL: 0.8, oR: 0.8, lL: 0.7, lR: 0.9, kL: -0.4, kR: -0.7, nod: 0.5 }), snap: 16, key: "fall", feet: "free", limp: 0.9 };
    // On the back, then up by way of one knee.
    if (f.down < 0.85) return { pose: { ...guard, lift: 0 }, real: { clip: "rise", u: 0.1 + (1 - f.down / 0.85) * 0.9, still: true }, snap: 30, key: "up", feet: "plant" };
    return { pose: full(LYING), snap: 18, key: "lie", feet: "free", limp: 0.95 };
  }
  const school = schoolOf(f.look);
  const blow = f.act && school.blows[f.act];
  if (f.act && blow) {
    const at = ATTACKS[f.act];
    const parts: [string, boolean?][] = [[blow.clip, blow.flip], ...(blow.then ?? [])];
    // One blow, or as many as fit, each a real one from start to finish.
    const n = parts.length;
    const long = split(f.act, n);
    const i = min(n - 1, Math.floor(f.actT / long));
    const t = f.actT - i * long;
    const [clip, flip] = parts[i];
    const hit = HITS[clip] ?? 0.5;
    const from = n > 1 ? long * 0.4 : at.from, to = n > 1 ? long * 0.6 : at.to;
    // Winds up, snaps out, hangs there while it counts, comes back.
    const u = t < from ? 0.04 + (hit - 0.04) * (t / from) ** 0.85 : t < to ? hit + ((t - from) / (to - from)) * 0.07 : min(1, hit + 0.07 + ((t - to) / max(0.05, long - to)) * (0.93 - hit));
    const low = f.act === "sig" && f.kit.sig.grab ? (f.kit.sig.grab === "legs" ? 0.9 : 0.45) : 0;
    return { pose: guard, real: { clip, flip: Boolean(flip), u, parts: blow.parts, still: true }, snap: 60, key: `act${f.acts}.${i}`, feet: "plant", dip: low };
  }
  if (f.act) {
    const at = ATTACKS[f.act];
    const mv = s.moves[f.act] ?? DEFAULTS[f.act];
    const w = full(mv.w, guard);
    const st = full(mv.s, guard);
    // Whole turns are the same as none, once the blow is done.
    const rest = { ...guard, spin: st.spin };
    return { pose: chain(f.actT, [[0, guard], [at.from * 0.58, w], [at.from * 0.94, st], [at.to, st], [at.dur, rest]], at.from), snap: 60, key: `act${f.acts}`, feet: f.act === "air" ? "free" : "plant" };
  }
  if (f.stun > 0 && !f.block) {
    const low = f.hurtBy === "low" || f.hurtBy === "kick" || f.hurtBy === "sig";
    const k = min(1, f.stun * 4);
    const q: Q = low ? { bow: 0.72, nod: 0.25, twist: 0.3 * f.side, aL: 0.8, aR: 0.8, eL: 1.8, eR: 1.8, hL: -0.7, hR: -0.7, lL: 0.3, kL: -0.7, lR: -0.3, kR: -0.6 } : { bow: -0.4, nod: -0.55, twist: 0.55 * f.side, tilt: -0.3 * f.side, aL: 0.5, aR: 0.4, oL: 0.7, oR: 0.7, eL: 0.8, eR: 0.8, lL: 0.5, kL: -0.3, lR: -0.4, kR: -0.4 };
    return { pose: mix(guard, full(q), k), snap: 34, key: `hurt${f.taken}`, feet: "plant", limp: f.hurtBy && ATTACKS[f.hurtBy].heavy ? (low ? 0 : 0.6) * smooth(f.stun * 5 - 0.3) : 0 };
  }
  if (f.prep > 0) return { pose: full({ ...CROUCH, aL: -0.7, aR: -0.7, eL: 0.4, eR: 0.4, bow: 0.6 }, guard), snap: 40, key: "prep", feet: "plant" };
  if (f.y > 0.05) {
    // Throws itself up, hangs with everything tucked, then opens to meet the ground.
    const go = arc(f.y, f.vy, GRAVITY);
    const top: P = full({ lL: 1.45, kL: -2.1, lR: 0.9, kR: -1.9, fL: -0.3, fR: -0.3, aL: 1.2, aR: 1.1, oL: 0.7, oR: 0.7, eL: 1, eR: 1, bow: 0.3 });
    const up: P = full({ lL: 0.5, kL: -0.9, lR: -0.2, kR: -0.3, fL: -0.5, fR: -0.8, aL: 2.4, aR: 2, oL: 0.35, oR: 0.35, eL: 0.6, eR: 0.8, bow: -0.05, nod: -0.15 });
    const down: P = full({ lL: 0.55, kL: -0.6, lR: -0.05, kR: -0.5, fL: 0.1, fR: -0.1, aL: 0.9, aR: 0.8, oL: 0.7, oR: 0.7, eL: 0.8, eR: 0.8, bow: 0.22, nod: 0.15 });
    return { pose: go > 0 ? mix(top, up, go) : mix(top, down, smooth(-go * 1.2)), snap: 18, key: "air", feet: "free" };
  }
  if (f.block && !f.crouch && f.stun <= 0 && abs(f.vx) > 0.35) {
    return { pose: full(BLOCK, guard), real: { clip: school.step, path: f.x * f.face, parts: { armL: 0, armR: 0, trunk: 0.2, head: 0 } }, snap: 24, key: `cover${Math.sign(f.vx) * f.face}`, feet: "plant" };
  }
  if (f.block) return { pose: full(f.crouch ? { ...CROUCH, aL: 1.5, aR: 1.5, eL: 2.1, eR: 2.1 } : BLOCK, guard), snap: 30, key: `block${f.crouch}`, feet: "plant" };
  if (f.crouch) return { pose: full(CROUCH, guard), snap: 22, key: "crouch", feet: "plant" };
  if (abs(f.vx) > 0.35) {
    return { pose: guard, real: { clip: school.step, path: f.x * f.face, parts: { armL: 0, armR: 0, trunk: 0.45, head: 0.2 } }, snap: 18, key: `walk${Math.sign(f.vx) * f.face}`, feet: "plant" };
  }
  const pose = { ...full(s.idle(own), guard), lift: 0 };
  if (school.stance.parts?.armL === 0) {
    // Hands of their own, never quite still.
    const w = sin(own * 2.3) * 0.09;
    Object.assign(pose, { aL: guard.aL + w, aR: guard.aR - w, oL: guard.oL, oR: guard.oR, eL: guard.eL - w, eR: guard.eR + w * 1.4, hL: guard.hL, hR: guard.hR });
  }
  return { pose, real: stance(f, own), snap: 14, key: "guard", feet: "plant" };
}
/** Share of each recording at which it lands. */
const HITS: Record<string, number> = { jab: 0.588, cross: 0.398, jab2: 0.5, cross2: 0.432, hay: 0.443, lunge: 0.554, front: 0.435, snap: 0.594, round: 0.554, high: 0.538, side: 0.56, mid: 0.493, low: 0.529, axe: 0.47, swat: 0.471, claw: 0.471, knife: 0.707 };
function stance(f: Fighter, time: number): NonNullable<Show["real"]> {
  const s = schoolOf(f.look).stance;
  return { clip: s.clip, u: sway(s.clip, time, s.pace), flip: s.flip, parts: s.parts };
}

/* --- throws: two people, one movement --------------------------------------------------------- */

const LIFT: Record<Exclude<Grab, "fin">, [number, Q][]> = {
  legs: [[0.16, { bow: 1.05, nod: -0.5, lL: 1.35, kL: -1.75, lR: -0.35, kR: -1.35, aL: 1.7, aR: 1.7, eL: 0.6, eR: 0.6, oL: 0.25, oR: 0.25, twist: 0 }], [0.42, { bow: 0.35, nod: -0.1, lL: 0.75, kL: -0.9, lR: -0.35, kR: -0.3, aL: 1.25, aR: 1.25, eL: 1.3, eR: 1.3, oL: 0, oR: 0, twist: 0.3 }], [0.72, { bow: 1.1, nod: -0.4, lL: 1.25, kL: -1.5, lR: -0.5, kR: -0.9, aL: 1.3, aR: 1.3, eL: 0.35, eR: 0.35, twist: 0 }]],
  hip: [[0.16, { bow: 0.35, lL: 0.6, kL: -0.8, lR: -0.2, kR: -0.6, aL: 1.5, aR: 1.6, eL: 0.5, eR: 0.5, twist: -0.3 }], [0.4, { spin: PI * 0.9, bow: 0.8, lL: 0.5, kL: -1.1, lR: 0.4, kR: -1.1, aL: 0.9, aR: 1.8, eL: 1.2, eR: 1.1, oR: 0.4, twist: 0.4 }], [0.72, { spin: PI * 1.25, bow: 1.25, lL: 0.7, kL: -0.6, lR: 0.2, kR: -0.4, aL: 0.6, aR: 0.9, eL: 0.4, eR: 0.3, twist: 0.7 }]],
  slam: [[0.16, { bow: 0.7, lL: 0.8, kL: -1.2, lR: 0.1, kR: -1.1, aL: 1.3, aR: 0.8, eL: 0.7, eR: 0.9, twist: 0 }], [0.36, { bow: -0.1, lL: 0.25, kL: -0.4, lR: -0.2, kR: -0.3, aL: 1.7, aR: 1.7, eL: 1.3, eR: 1.3 }], [0.54, { bow: -0.22, nod: -0.3, lL: 0.15, kL: -0.1, lR: -0.15, kR: -0.1, aL: 2.85, aR: 2.85, eL: 0.35, eR: 0.35, oL: 0.2, oR: 0.2 }], [0.72, { bow: 0.95, lL: 0.8, kL: -1.2, lR: -0.2, kR: -0.8, aL: 1.05, aR: 1.05, eL: 0.2, eR: 0.2 }]],
};
function grabPose(k: Exclude<Grab, "fin">, t: number, guard: P): P {
  const p = along(t, [[0, guard], ...LIFT[k].map(([at, q]) => [at, full(q)] as [number, P]), [1, { ...guard, spin: k === "hip" ? 2 * PI : 0 }]]);
  return p;
}
function heldPose(k: Exclude<Grab, "fin">, t: number): P {
  const from = full({ bow: 0.3, aL: 1.2, aR: 1.1, oL: 0.5, oR: 0.5, eL: 0.8, eR: 0.8, lL: 0.3, kL: -0.5, lR: -0.2, kR: -0.5 });
  const up = full({ pitch: k === "legs" ? 0.8 : 1.45, bow: k === "hip" ? 0.6 : 0.1, aL: 1.5, aR: 1.9, oL: 1, oR: 0.9, eL: 0.5, eR: 0.6, lL: 1.1, lR: 0.7, kL: -0.9, kR: -0.6, nod: 0.2 });
  const over = full({ pitch: k === "hip" ? 2.1 : PI / 2, aL: 0.9, aR: 1.2, oL: 1.1, oR: 1.1, eL: 0.4, eR: 0.4, lL: 0.8, lR: 1, kL: -0.7, kR: -0.5 });
  return along(t, [[0.08, from], [0.42, up], [0.66, over], [0.78, full(LYING)]]);
}
/** Both halves of a finisher. */
function finPose(f: Fighter, guard: P): Show {
  const h = (f.grab ?? f.held)!, fin = finOf(h.look), spin = spinAt(fin, h.t);
  if (f.grab) {
    const turned = fin.by[fin.by.length - 1][1].spin ?? 0;
    // Whatever way they were facing at the end is the way they stay.
    const p = along(h.t, [[0, guard], ...fin.by.map(([at, q]) => [at, full(q, guard)] as [number, P]), [fin.dur, { ...guard, spin: turned }]]);
    return { pose: { ...p, spin: p.spin + spin }, snap: 40, key: "fin", feet: fin.free ? "free" : "plant" };
  }
  const { pitch, z } = themAt(fin, h.t);
  const p = along(h.t, [[0, guard], ...fin.to.map(([at, q]) => [at, full(q)] as [number, P])]);
  // Turned with whoever has them. The other way about, since they face the other way.
  return { pose: { ...p, pitch, spin: -spin }, snap: 60, key: "finned", feet: "free", limp: 0.2, z };
}
const ramp = (x: number) => Math.max(0, Math.min(1, x));
/** Up to the glass and back: how far along the way (0 to 1), how far round, and what the rest of them is doing. */
export function wallShow(f: Fighter, t: number, far: number): { show: Show; z: number; turn: number } {
  const go = ramp((t - WALL.turn) / (WALL.there - WALL.turn)), ret = ramp((t - WALL.back - 0.4) / (WALL.end - WALL.back - 0.8));
  const walked = (go + ret) * far, z = (go - ret) * far;
  const moving = (go > 0 && go < 1) || (ret > 0 && ret < 1);
  // Face the glass, then the way back, then whoever is still waiting.
  const round = smooth(t / WALL.turn) * -1.15 + smooth((t - WALL.back) / 0.45) * 3.14 + smooth((t - WALL.end + 0.4) / 0.4) * -1.99;
  if (moving) { const q = stride(walked * 2.6, 0.5, 0.8); return { z, turn: round * f.face, show: { pose: full({ ...q, ...swing(walked * 2.6, 0.4), nod: 0.04 }), snap: 14, key: "in-wall", feet: "gait", phase: q.ph, real: { clip: "easy", path: walked, parts: { armL: 0.6, armR: 0.6 } } } }; }
  const lean = smooth((t - WALL.there) / 0.5) * (1 - smooth((t - WALL.back + 0.3) / 0.3));
  // A slow shake of the head at "really", and that is all they get.
  const no = sin((t - WALL.talk) * 4.2) * 0.13 * smooth((t - WALL.talk) / 0.3) * (1 - smooth((t - WALL.talk - 1.6) / 0.4));
  return { z, turn: round * f.face, show: { pose: full({ bow: 0.16 * lean, nod: -0.1 * lean, look: no, tilt: 0.09 * lean * smooth((t - 5.2) / 0.5), aL: 0.1, aR: 0.1, eL: 0.25, eR: 0.25 }), snap: 9, key: "in-stare", feet: "plant" } };
}
export const poseFrom = (q: Q): P => full(q);

const worn = frame(), hipAt = new THREE.Vector3();

/* --- onto the bones --------------------------------------------------------------------------------- */

const now = new WeakMap<Rig, P>();
const faced = new WeakMap<Rig, 1 | -1>();
const WHOLE = new Set<keyof P>(["lift", "spin", "pitch", "lean"]);

export function applyPose(rig: Rig, want: P, snap: number, dt: number, o: { mood: Mood; time: number; talk: boolean; face: 1 | -1; x: number; y: number; feel?: number; show?: Show; real?: Show["real"]; limp?: number; reach?: Drive["reach"]; z?: number; turn?: number }) {
  const b = rig.bones;
  const k = 1 - Math.exp(-dt * snap);
  let p = now.get(rig);
  if (!p) { p = { ...want }; now.set(rig, p); }
  // Facing the other way from one frame to the next: they turn round, from wherever they were turned to.
  const was = faced.get(rig) ?? o.face;
  if (was !== o.face) { const s = (-(PI + 0.84) - p.spin) % (2 * PI); p.spin = s < -PI ? s + 2 * PI : s > PI ? s - 2 * PI : s; }
  faced.set(rig, o.face);
  // Coming out of a spin, a whole turn is dropped rather than unwound.
  while (p.spin - want.spin > PI) p.spin -= 2 * PI;
  while (p.spin - want.spin < -PI && abs(want.spin) < 0.9) p.spin += 2 * PI;
  // All the way over is where they started.
  while (p.pitch - want.pitch > PI) p.pitch -= 2 * PI;
  while (p.pitch - want.pitch < -PI) p.pitch += 2 * PI;
  // With a key to go by, the Body blends the joints; only where the whole of them is gets eased here.
  for (const n of KEYS) p[n] += (want[n] - p[n]) * (n === "spin" && abs(want.spin) > 1.2 ? 1 - Math.exp(-dt * 80) : o.show && !WHOLE.has(n) ? 1 : k);

  if (o.show?.real?.clip === "rise") p.pitch = p.spin = p.lean = 0;
  const f: Feeling = MOODS[o.mood];
  const amount = o.feel ?? 1;
  const sway = f.sway ? sin(o.time * (f.pace ?? 2)) * f.sway * amount : 0;
  const shiver = f.shake ? sin(o.time * 47) * f.shake * amount : 0;
  const bow = p.bow + (f.bow ?? 0) * 0.6 * amount;
  const nod = p.nod + (f.nod ?? 0) * amount;
  const tilt = p.tilt + (f.tilt ?? 0) * amount + sway * 0.6;
  const roll = p.roll + sway * 0.7 + shiver;
  const extra = (f.out ?? 0) * amount;
  // Fists for those who punch, claws and palms for those who do not.
  rig.fist = o.show && !o.show.key.startsWith("win") && !o.show.key.startsWith("in") ? (OPEN.has(rig.look.id) ? 0.12 : 0.95) : 0.25;
  setFace(rig, o.mood, o.time, dt, o.talk);

  const root = rig.root;
  root.rotation.order = "YXZ";
  // Turned a little to the front row, so you can see who it is.
  root.rotation.set(p.pitch, (o.face === 1 ? -PI / 2 - 0.42 : PI / 2 + 0.42) - p.spin * o.face + (o.turn ?? 0), p.lean);
  root.position.set(o.x, o.y + p.lift, o.z ?? 0);
  if (!b) return;
  // Walking, the hips go with the leg and the shoulders go against it.
  const ph = o.show?.feet === "gait" ? o.show.phase : undefined;
  const hips = ph === undefined ? 0 : -sin(ph) * 0.13;
  const list = ph === undefined ? 0 : cos(ph) * 0.06;
  b.hips.rotation.set(0, p.twist * 0.35 + hips, list);
  b.spine.rotation.set(bow * 0.5, p.twist * 0.3 - hips * 0.9, -roll * 0.6 - list * 0.7);
  b.chest.rotation.set(bow * 0.5, p.twist * 0.35 - hips * 0.9, -roll * 0.4 - list * 0.4);
  b.neck.rotation.set(nod * 0.4 - bow * 0.25, -p.twist * 0.35 + p.look * 0.4, 0);
  b.head.rotation.set(nod * 0.6 - bow * 0.3, -p.twist * 0.35 + p.look * 0.6, tilt);
  b.hair.rotation.set(-bow * 0.6 + sin(o.time * 1.9) * 0.03 - p.pitch * 0.5, 0, 0);
  b.armL.rotation.set(-p.aL, 0, p.oL + extra);
  b.armR.rotation.set(-p.aR, 0, -p.oR - extra);
  b.foreL.rotation.set(-p.eL, 0, p.hL);
  b.foreR.rotation.set(-p.eR, 0, -p.hR);
  b.legL.rotation.set(-p.lL, -p.twist * 0.2, p.split);
  b.legR.rotation.set(-p.lR, -p.twist * 0.2, -p.split);
  b.shinL.rotation.set(-p.kL, 0, 0);
  b.shinR.rotation.set(-p.kR, 0, 0);
  // Soles stay flat on the ground unless told otherwise.
  b.footL.rotation.set(p.lL + p.kL - p.fL, 0, 0);
  b.footR.rotation.set(p.lR + p.kR - p.fR, 0, 0);
  const L1 = b.shinL.position.length();
  const L2 = b.footL.position.length();
  const deep = max(L1 * cos(p.lL) + L2 * cos(p.lL + p.kL), L1 * cos(p.lR) + L2 * cos(p.lR + p.kR)) * cos(p.split);
  b.hips.position.y = rig.hipY - (L1 + L2) + deep;
  // Lying down, it is the back that finds the floor.
  if (p.pitch > 0.5) root.position.y += (p.pitch - 0.5) * 0.12 * SCALE;
  else if (p.pitch < -PI) root.position.y += max(0, sin(p.pitch)) * 0.128 * SCALE;
  const off = o.y + p.lift;
  const r = o.show?.real ?? o.real;
  let real = false;
  if (r) {
    const long = cycleOf(r.clip, rig.look.tall / 1.8);
    real = sample(r.clip, r.path !== undefined ? r.path / long : r.u ?? 0, worn, r.flip);
    if (real) {
      put(rig, worn, { head: 0.75, ...r.parts }, hipAt);
      if (r.clip === "rise") {
        // Starts from where their back was, and ends on their feet.
        const u = ((r.u ?? 0) - 0.1) / 0.9;
        hipAt.set(hipAt.x * (1 - u), 0, -0.95 + hipAt.z * 1.53 * min(1, 0.6 + u * 0.4));
        hipAt.z *= 1 - smooth((u - 0.8) / 0.2);
      } else if (r.still) hipAt.multiplyScalar(0.55);
      if (o.show?.dip) { b.spine.rotateX(o.show.dip * 0.5); b.chest.rotateX(o.show.dip * 0.4); b.head.rotateX(-o.show.dip * 0.6); }
      b.chest.rotateX((f.bow ?? 0) * 0.3 * amount).rotateZ(sway * 0.3 + shiver * 0.5);
      b.head.rotateX((f.nod ?? 0) * 0.7 * amount).rotateZ((f.tilt ?? 0) * amount);
    }
  }
  if (abs(p.pitch) < 0.4 && !o.limp && !o.show?.limp) bobble(rig, o.time, o.talk ? 1.35 : 1);
  bodyOf(rig).tick({
    dt, key: o.show?.key ?? `scene${r?.clip ?? ""}`, air: o.y, limp: o.limp ?? o.show?.limp, reach: o.reach, lean: 0.8,
    ...(real ? { down: worn.down, hip: hipAt, still: clipOf(r!.clip)?.k === "hold" } : {}),
    feet: off > 0.04 || p.pitch > 0.3 ? "free" : real ? "real" : (o.show?.feet ?? "plant"),
    gait: ph === undefined ? undefined : { phase: ph, high: highOf(rig.look.id) },
  });
}

export const forget = (rig: Rig) => { now.delete(rig); forgetBody(rig); };
export const headOf = (rig: Rig, out: THREE.Vector3) => (rig.bones ? rig.bones.head.getWorldPosition(out) : out.copy(rig.root.position).setY(2));
