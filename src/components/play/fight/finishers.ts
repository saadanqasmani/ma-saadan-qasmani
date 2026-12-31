import type { Q } from "./poses";

/*
 * What a finished combo buys you: two people, one movement, and a different one
 * for every school. Times are in seconds from the grab. Where the other one is,
 * is the middle of their body: how far ahead of where it began, how high, and
 * how far over they have gone (a quarter turn is flat on their back, minus
 * three quarters is the same by way of the attacker's head).
 */

export type Limb = "handL" | "handR" | "footL" | "footR" | "shinR";
export type Spot = "head" | "chest" | "hips";
export type Fin = {
  dur: number;
  /** When they meet the ground. */
  land: number;
  by: [number, Q][];
  to: [number, Q][];
  path: [number, number, number, number][];
  /** Where the attacker goes meanwhile: ahead, up. */
  me?: [number, number, number][];
  /** From when to when both hands have hold of them, and where. */
  hold?: [number, number, Spot][];
  /** Every time something lands. */
  beats: [number, Limb | null, Spot][];
  /** Both of them, round and round. */
  spin?: [number, number][];
  /** Not on their own two feet for some of it. */
  free?: boolean;
  smoke?: number[];
};

const PI = Math.PI;
const ARMS: Q = { aL: 1.5, aR: 1.5, eL: 0.5, eR: 0.5, oL: 0.05, oR: 0.05 };
const HUNG: Q = { aL: 1.2, aR: 1.4, oL: 0.6, oR: 0.6, eL: 0.7, eR: 0.8, lL: 0.5, kL: -0.8, lR: 0.2, kR: -0.6, bow: 0.15 };
const LIMP: Q = { aL: 0.9, aR: 1.3, oL: 1, oR: 1, eL: 0.4, eR: 0.5, lL: 0.7, kL: -0.8, lR: 0.4, kR: -0.5, nod: 0.3 };
const OOF: Q = { bow: 0.65, nod: 0.3, aL: 0.8, aR: 0.8, eL: 1.7, eR: 1.7, lL: 0.3, kL: -0.6, lR: -0.2, kR: -0.5 };
const REEL: Q = { bow: -0.35, nod: -0.5, aL: 0.5, aR: 0.5, oL: 0.6, oR: 0.6, eL: 0.9, eR: 0.9, lL: 0.2, kL: -0.4, lR: -0.3, kR: -0.4 };
const punch = (left: boolean, a = 1.55, bow = 0.2): Q => ({ bow, twist: left ? -0.45 : 0.45, aL: left ? a : 0.6, eL: left ? 0.05 : 2.1, aR: left ? 0.6 : a, eR: left ? 2.1 : 0.05, lL: 0.4, kL: -0.55, lR: -0.35, kR: -0.4 });

/** Nine short ones down the middle, one hand after the other. */
const CHAIN = Array.from({ length: 9 }, (_, i) => 0.14 + i * 0.085);

export const FINS: Record<string, Fin> = {
  // Mixed martial arts: a suplex, all the way over.
  saddy: {
    dur: 1.85, land: 1.12, free: true, hold: [[0.12, 1.02, "chest"]], beats: [],
    by: [[0.2, { ...ARMS, bow: 0.5, lL: 0.7, kL: -1.1, lR: 0.1, kR: -1 }], [0.5, { ...ARMS, bow: -0.15, lL: 0.2, kL: -0.5, lR: 0, kR: -0.5, aL: 1.7, aR: 1.7 }], [0.85, { bow: -0.75, nod: -0.6, pitch: 0.55, aL: 2.5, aR: 2.5, eL: 0.4, eR: 0.4, lL: -0.1, kL: -0.7, lR: -0.1, kR: -0.7 }], [1.12, { bow: -0.4, nod: -0.4, pitch: 1.4, aL: 2.7, aR: 2.7, eL: 0.3, eR: 0.3, lL: 0.5, kL: -1.4, lR: 0.5, kR: -1.4 }], [1.35, { pitch: 1.3, bow: 0.3, aL: 1, aR: 1, eL: 0.6, eR: 0.6, lL: 1.1, kL: -1.9, lR: 1, kR: -1.9 }], [1.62, { pitch: 0.2, bow: 0.7, aL: 0.8, aR: 0.8, eL: 1, eR: 1, lL: 1.2, kL: -1.9, lR: 0.8, kR: -1.8 }]],
    to: [[0.1, HUNG], [0.5, { ...HUNG, bow: 0.3 }], [0.85, LIMP], [1.12, LIMP]],
    path: [[0, 0.85, 0.95, 0], [0.25, 0.6, 0.95, -0.1], [0.5, 0.4, 1.6, -0.9], [0.8, -0.1, 2.15, -PI], [1, -0.95, 1.2, -4.1], [1.12, -1.4, 0.1, -PI * 1.5]],
  },
  // The street: a hug nobody asked for, then back to the floor.
  pleeboo: {
    dur: 1.95, land: 1.52, hold: [[0.12, 1.34, "chest"]], beats: [[0.6, null, "chest"], [0.86, null, "chest"], [1.12, null, "chest"]],
    by: [[0.2, { ...ARMS, bow: 0.35, lL: 0.6, kL: -0.9, lR: 0, kR: -0.8 }], [0.45, { ...ARMS, aL: 1.3, aR: 1.3, eL: 1.3, eR: 1.3, bow: -0.18, lL: 0.2, kL: -0.2, lR: -0.2, kR: -0.2 }], [0.6, { ...ARMS, aL: 1.35, aR: 1.35, eL: 1.7, eR: 1.7, bow: -0.32 }], [0.73, { ...ARMS, aL: 1.3, aR: 1.3, eL: 1.3, eR: 1.3, bow: -0.1 }], [0.86, { ...ARMS, aL: 1.35, aR: 1.35, eL: 1.7, eR: 1.7, bow: -0.34 }], [0.99, { ...ARMS, aL: 1.3, aR: 1.3, eL: 1.3, eR: 1.3, bow: -0.1 }], [1.12, { ...ARMS, aL: 1.35, aR: 1.35, eL: 1.7, eR: 1.7, bow: -0.38 }], [1.32, { aL: 2.3, aR: 2.3, eL: 0.5, eR: 0.5, bow: -0.2, lL: 0.2, kL: -0.2, lR: -0.2, kR: -0.2 }], [1.52, { aL: 1, aR: 1, eL: 0.2, eR: 0.2, bow: 0.85, lL: 0.9, kL: -1.3, lR: -0.1, kR: -0.9 }]],
    to: [[0.1, HUNG], [0.6, { ...HUNG, nod: -0.4, kL: -1, kR: -0.9, aL: 0.3, aR: 0.3 }], [1.12, { ...HUNG, nod: -0.5, aL: 0.2, aR: 0.2, oL: 1, oR: 1 }], [1.35, LIMP]],
    path: [[0, 0.85, 0.95, 0], [0.2, 0.62, 0.95, 0], [0.45, 0.55, 1.18, 0.02], [1.12, 0.55, 1.22, 0.06], [1.32, 0.75, 1.75, 0.8], [1.52, 1.85, 0.1, PI / 2]],
  },
  // Jiu-jitsu: sits down under them, and lets a foot do the rest.
  jakho: {
    dur: 2, land: 1.14, free: true, hold: [[0.1, 0.86, "chest"]], beats: [[0.8, "footR", "hips"]],
    by: [[0.18, { ...ARMS, bow: 0.25, lL: 0.4, kL: -0.6, lR: 0, kR: -0.5 }], [0.42, { ...ARMS, pitch: 0.8, bow: 0.4, lR: 1.4, kR: -1.7, lL: 1, kL: -1.7 }], [0.62, { ...ARMS, pitch: 1.5, bow: 0.25, aL: 1.6, aR: 1.6, lR: 1.5, kR: -1.3, lL: 0.8, kL: -1.5 }], [0.86, { pitch: 1.52, aL: 2.3, aR: 2.3, eL: 0.3, eR: 0.3, lR: 1.9, kR: -0.15, lL: 0.9, kL: -1.5 }], [1.14, { pitch: 1.5, aL: 1.6, aR: 1.6, oL: 0.6, oR: 0.6, lR: 2, kR: -0.5, lL: 1.1, kL: -1.6 }], [1.45, { pitch: 1.1, bow: 0.5, aL: 0.7, aR: 0.7, eL: 0.6, eR: 0.6, lL: 1.4, kL: -2, lR: 1.2, kR: -2 }], [1.72, { pitch: 0.15, bow: 0.7, aL: 0.8, aR: 0.8, eL: 1, eR: 1, lL: 1.2, kL: -1.9, lR: 0.8, kR: -1.8 }]],
    me: [[0, 0, 0], [0.62, 0.62, 0], [1.3, 0.62, 0], [2, 0.2, 0]],
    to: [[0.1, HUNG], [0.6, { ...HUNG, bow: 0.4, aL: 1.6, aR: 1.6 }], [0.9, LIMP], [1.14, LIMP]],
    path: [[0, 0.85, 0.95, 0], [0.4, 0.72, 0.95, -0.35], [0.65, 0.35, 1.3, -1.3], [0.9, -0.6, 1.65, -2.9], [1.14, -1.75, 0.1, -PI * 1.5]],
  },
  // Karate: up with one foot, and away with the other before they are down again.
  lilichka: {
    dur: 1.95, land: 1.5, free: true, beats: [[0.27, "footR", "chest"], [0.92, "footR", "chest"]],
    by: [[0.15, { bow: -0.05, lR: 1, kR: -1.9, lL: 0.05, kL: -0.2, aL: 0.8, aR: 0.5, eL: 1.8, eR: 1.6 }], [0.27, { bow: -0.5, lR: 1.9, kR: -0.08, lL: -0.05, kL: -0.05, aL: 0.6, aR: -0.3, eL: 1.2, eR: 0.8 }], [0.52, { bow: 0.35, lL: 0.9, kL: -1.4, lR: 0.4, kR: -1.2, aL: -0.4, aR: -0.4, eL: 0.4, eR: 0.4 }], [0.74, { spin: PI, bow: 0.1, lL: 0.8, kL: -1.5, lR: 0.7, kR: -1.6, aL: 0.8, aR: 0.8, eL: 1.6, eR: 1.6 }], [0.92, { spin: 2 * PI, bow: -0.4, lR: 1.75, kR: -0.05, lL: 0.3, kL: -1.2, aL: 0.9, aR: -0.4, eL: 1.2, eR: 0.6 }], [1.18, { spin: 2 * PI, bow: 0.3, lL: 0.8, kL: -1.3, lR: 0.4, kR: -1.2, aL: 0.6, aR: 0.4, eL: 0.8, eR: 0.8 }]],
    me: [[0, 0, 0], [0.54, 0.1, 0], [0.86, 0.35, 0.85], [1.16, 0.5, 0], [1.95, 0.5, 0]],
    to: [[0.24, HUNG], [0.3, OOF], [0.6, LIMP], [0.92, { ...LIMP, bow: 0.8 }], [1.2, LIMP]],
    path: [[0, 0.95, 0.95, 0], [0.27, 0.98, 0.98, 0.1], [0.62, 1.15, 2, 0.8], [0.92, 1.3, 1.95, 1], [1.2, 2.2, 1.25, 1.35], [1.5, 3.1, 0.1, PI / 2]],
  },
  // A catfight: by both hands, round and round, and let go.
  aasiya: {
    dur: 2.1, land: 1.78, hold: [[0.1, 1.46, "head"]], beats: [],
    by: [[0.2, { ...ARMS, bow: 0.3, lL: 0.4, kL: -0.6, lR: -0.1, kR: -0.6 }], [0.5, { ...ARMS, eL: 0.15, eR: 0.15, bow: -0.2, lL: 0.35, kL: -0.6, lR: -0.2, kR: -0.6 }], [1.45, { ...ARMS, aL: 1.7, aR: 1.7, eL: 0.1, eR: 0.1, bow: -0.3, lL: 0.35, kL: -0.6, lR: -0.2, kR: -0.6 }], [1.62, { aL: 1.9, aR: 1.9, oL: 0.4, oR: 0.4, eL: 0.1, eR: 0.1, bow: 0.3, lL: 0.6, kL: -0.7, lR: -0.3, kR: -0.5 }]],
    to: [[0.15, HUNG], [0.5, { aL: 2.9, aR: 2.9, eL: 0.1, eR: 0.1, lL: 0.1, kL: -0.3, lR: -0.1, kR: -0.5 }], [1.46, { aL: 2.9, aR: 2.9, eL: 0.1, eR: 0.1, lL: -0.1, kL: -0.2, lR: -0.2, kR: -0.5 }], [1.65, LIMP]],
    path: [[0, 0.85, 0.95, 0], [0.25, 0.95, 0.95, -0.35], [0.6, 1.5, 1.15, -1.35], [1.46, 1.55, 1.35, -1.5], [1.78, 3.3, 0.1, -PI * 1.5]],
    spin: [[0.3, 0], [1.46, 4 * PI]],
  },
  // Boxing: the body, the body, the head, and good night.
  nada: {
    dur: 2, land: 1.6, beats: [[0.16, "handL", "hips"], [0.3, "handR", "hips"], [0.44, "handL", "hips"], [0.58, "handR", "head"], [1, "handR", "head"]],
    by: [[0.16, punch(true, 1.3, 0.35)], [0.3, punch(false, 1.3, 0.35)], [0.44, punch(true, 1.3, 0.35)], [0.58, punch(false, 1.8, 0.1)], [0.86, { bow: 0.55, twist: -0.6, aR: -0.6, eR: 1.6, aL: 1, eL: 2, lL: 1.2, kL: -1.9, lR: 0.5, kR: -1.5 }], [1, { bow: -0.25, nod: -0.3, twist: 0.6, aR: 2.6, eR: 0.5, aL: 0.4, eL: 1.8, lL: 0.1, kL: -0.1, lR: -0.3, kR: -0.1 }], [1.3, { bow: -0.2, twist: 0.5, aR: 2.8, eR: 0.3, aL: 0.3, eL: 1.6, lL: 0.2, kL: -0.3, lR: -0.2, kR: -0.4 }]],
    me: [[0, 0, 0], [0.92, 0.12, 0], [1.12, 0.2, 0.4], [1.32, 0.2, 0], [2, 0.2, 0]],
    to: [[0.12, HUNG], [0.18, OOF], [0.5, { ...OOF, bow: 0.8 }], [0.62, REEL], [0.96, REEL], [1.15, LIMP]],
    path: [[0, 0.85, 0.95, 0], [0.9, 0.9, 0.95, 0.05], [1, 0.95, 1, 0.1], [1.28, 1.35, 2.1, 0.9], [1.6, 2.2, 0.1, PI / 2]],
  },
  // Kickboxing: by the back of the neck, three knees, and a leg from the next district.
  moses: {
    dur: 2.1, land: 1.72, hold: [[0.12, 1.02, "head"]], beats: [[0.34, "shinR", "chest"], [0.64, "shinR", "chest"], [0.94, "shinR", "chest"], [1.36, "footR", "head"]],
    by: [[0.18, { ...ARMS, aL: 1.8, aR: 1.8, bow: 0.1, lR: -0.4, kR: -0.6 }], ...[0.34, 0.64, 0.94].flatMap((t): [number, Q][] => [[t, { ...ARMS, aL: 1.6, aR: 1.6, eL: 0.9, eR: 0.9, bow: -0.12, lR: 1.75, kR: -2.1, lL: 0, kL: -0.15 }], [t + 0.15, { ...ARMS, aL: 1.8, aR: 1.8, bow: 0.12, lR: -0.4, kR: -0.7, lL: 0.2, kL: -0.3 }]]), [1.22, { bow: -0.1, lR: 0.9, kR: -1.9, lL: 0, kL: -0.2, aL: 0.9, aR: 0.6, eL: 1.7, eR: 1.6 }], [1.36, { bow: -0.65, lR: 2.05, kR: -0.05, lL: -0.05, kL: -0.05, aL: 0.8, aR: -0.5, eL: 1.2, eR: 0.5 }], [1.62, { bow: 0, lR: 0.6, kR: -1.1, lL: 0.1, kL: -0.3, aL: 0.9, aR: 0.6, eL: 1.6, eR: 1.6 }]],
    to: [[0.14, HUNG], [0.34, OOF], [0.9, { ...OOF, bow: 0.8 }], [1.2, REEL], [1.36, REEL], [1.5, LIMP]],
    path: [[0, 0.85, 0.95, 0], [0.24, 0.72, 0.95, -0.12], [0.98, 0.74, 0.97, -0.12], [1.22, 1.02, 0.95, 0.05], [1.36, 1.08, 0.97, 0.12], [1.52, 1.6, 1.25, 0.85], [1.72, 2.3, 0.1, PI / 2]],
  },
  // Wing chun: nine down the middle, a breath, and one inch.
  assel: {
    dur: 2.05, land: 1.72, beats: [...CHAIN.map((t, i): [number, Limb, Spot] => [t, i % 2 ? "handR" : "handL", "chest"]), [1.18, "handR", "chest"]],
    by: [...CHAIN.map((t, i): [number, Q] => [t, { ...punch(i % 2 === 0, 1.5, 0.02), twist: i % 2 ? 0.12 : -0.12 }]), [1.02, { bow: 0, twist: -0.25, aR: 1.35, eR: 0.75, aL: 0.6, eL: 1.9, lL: 0.35, kL: -0.8, lR: -0.1, kR: -0.7 }], [1.18, { bow: 0.12, twist: 0.4, aR: 1.5, eR: 0.02, aL: 0.4, eL: 1.8, lL: 0.45, kL: -0.5, lR: -0.4, kR: -0.15 }], [1.5, { bow: 0.05, twist: 0.35, aR: 1.5, eR: 0.05, aL: 0.4, eL: 1.8, lL: 0.4, kL: -0.5, lR: -0.35, kR: -0.2 }]],
    to: [[0.12, HUNG], [0.3, REEL], [0.85, { ...REEL, bow: -0.2 }], [1.16, { ...REEL, bow: 0, nod: 0 }], [1.28, { ...OOF, aL: 1.6, aR: 1.6, eL: 0.2, eR: 0.2, lL: 1, lR: 0.9 }], [1.6, LIMP]],
    path: [[0, 0.85, 0.95, 0], [0.9, 0.9, 0.95, 0.06], [1.18, 0.88, 0.95, 0], [1.42, 2, 1.15, 0.6], [1.72, 3.6, 0.1, PI / 2]],
  },
  // Wrestling: up on two hands, a tour of the terrace, and down.
  time: {
    dur: 2.2, land: 1.82, hold: [[0.12, 1.72, "hips"]], beats: [],
    by: [[0.22, { ...ARMS, bow: 0.75, lL: 0.9, kL: -1.4, lR: 0.2, kR: -1.2, aL: 1.2, aR: 1.2 }], [0.55, { aL: 2.85, aR: 2.85, eL: 0.2, eR: 0.2, oL: 0.15, oR: 0.15, bow: -0.12, nod: -0.3, lL: 0.2, kL: -0.2, lR: -0.15, kR: -0.2 }], [1.5, { aL: 2.85, aR: 2.85, eL: 0.2, eR: 0.2, oL: 0.15, oR: 0.15, bow: -0.15, nod: -0.3, lL: 0.2, kL: -0.2, lR: -0.15, kR: -0.2 }], [1.64, { aL: 2.9, aR: 2.9, eL: 0.4, eR: 0.4, bow: -0.3, lL: 0.2, kL: -0.4, lR: -0.2, kR: -0.4 }], [1.82, { aL: 1, aR: 1, eL: 0.15, eR: 0.15, bow: 1, lL: 0.9, kL: -1.3, lR: -0.1, kR: -0.9 }]],
    to: [[0.1, HUNG], [0.5, { aL: 1.4, aR: 1.8, oL: 1.1, oR: 1.1, eL: 0.4, eR: 0.5, lL: 0.4, kL: -0.6, lR: 0.1, kR: -0.4 }], [1.5, { aL: 1.8, aR: 1.4, oL: 1.2, oR: 1.2, eL: 0.4, eR: 0.5, lL: 0.1, kL: -0.4, lR: 0.4, kR: -0.6 }], [1.7, LIMP]],
    path: [[0, 0.85, 0.95, 0], [0.22, 0.65, 0.98, 0.2], [0.55, 0.1, 2.28, 1.5], [1.5, 0.05, 2.32, PI / 2], [1.64, 0.15, 2.4, PI / 2], [1.82, 1.75, 0.1, PI / 2]],
    spin: [[0.55, 0], [1.5, 4 * PI]],
  },
  // Guerrilla warfare: gone, then behind them, then over.
  mujahid: {
    dur: 1.95, land: 1.36, hold: [[0.78, 1.28, "head"]], beats: [[0.62, "footR", "hips"]], smoke: [0.24, 0.42],
    by: [[0.2, { bow: 0.5, lL: 0.9, kL: -1.5, lR: 0.5, kR: -1.4, aL: 1.6, aR: 1.6, eL: 1.8, eR: 1.8 }], [0.32, { spin: PI, bow: 0.4, lL: 0.8, kL: -1.3, lR: 0.4, kR: -1.2, aL: 0.8, aR: 0.8, eL: 1.5, eR: 1.5 }], [0.5, { spin: PI, lR: 1, kR: -1.8, lL: 0.1, kL: -0.3, aL: 0.9, aR: 0.6, eL: 1.7, eR: 1.6 }], [0.62, { spin: PI, lR: 1.35, kR: -0.1, bow: -0.3, lL: 0, kL: -0.2, aL: 0.8, aR: 0.2, eL: 1.4, eR: 1 }], [0.86, { spin: PI, ...ARMS, aL: 1.7, aR: 1.7, bow: 0.05, lL: 0.3, kL: -0.5, lR: -0.2, kR: -0.5 }], [1.36, { spin: PI, bow: 1.05, aL: 1, aR: 1, eL: 0.2, eR: 0.2, lL: 0.8, kL: -1.2, lR: 0.1, kR: -1 }]],
    me: [[0, 0, 0], [0.29, 0, 0], [0.3, 1.95, 0], [0.8, 1.95, 0], [1.36, 2.55, 0], [1.95, 2.55, 0]],
    to: [[0.14, HUNG], [0.4, { look: 0.7, bow: 0, aL: 0.8, aR: 0.8, eL: 1.4, eR: 1.4, kL: -0.3, kR: -0.3 }], [0.58, { look: -0.7, bow: 0, aL: 0.8, aR: 0.8, eL: 1.4, eR: 1.4, kL: -0.3, kR: -0.3 }], [0.68, { bow: -0.5, nod: -0.4, aL: 1.2, aR: 1.2, eL: 0.5, eR: 0.5, lL: 0.6, kL: -1.2, lR: 0.5, kR: -1.2 }], [1, LIMP]],
    path: [[0, 0.85, 0.95, 0], [0.6, 0.85, 0.95, 0], [0.74, 0.8, 0.88, 0.05], [1, 1, 0.85, 0.5], [1.36, 1.3, 0.1, PI / 2]],
  },
  // Muay Thai: both hands behind the head, a knee from each side, and an elbow from above.
  basim: {
    dur: 2, land: 1.62, free: true, hold: [[0.12, 1.02, "head"]], beats: [[0.32, "shinR", "chest"], [0.6, "shinR", "chest"], [0.88, "shinR", "chest"], [1.42, "handR", "head"]],
    by: [[0.16, { ...ARMS, aL: 1.85, aR: 1.85, bow: 0.12, lR: -0.45, kR: -0.6 }], ...[0.32, 0.6, 0.88].flatMap((t, i): [number, Q][] => [[t, { ...ARMS, aL: 1.55, aR: 1.55, eL: 1, eR: 1, bow: -0.15, lR: 1.8, kR: -2.2, lL: -0.05, kL: -0.1, lift: 0.06 * i }], [t + 0.14, { ...ARMS, aL: 1.85, aR: 1.85, bow: 0.12, lR: -0.45, kR: -0.7, lL: 0.2, kL: -0.35 }]]), [1.2, { bow: -0.25, nod: 0.1, twist: -0.5, aR: 2.9, eR: 2.3, oR: 0.1, aL: 1, eL: 1.8, lL: 1.2, kL: -1.9, lR: 0.3, kR: -1.3 }], [1.42, { bow: 0.5, nod: 0.1, twist: 0.6, aR: 1.5, eR: 2.4, oR: -0.1, aL: 0.6, eL: 1.7, lL: 0.7, kL: -1.2, lR: -0.1, kR: -0.8 }], [1.7, { bow: 0.35, twist: 0.4, aR: 1.1, eR: 2, aL: 0.8, eL: 1.8, lL: 0.6, kL: -0.9, lR: -0.2, kR: -0.7 }]],
    me: [[0, 0, 0], [1.04, 0, 0], [1.24, 0.25, 0.6], [1.46, 0.4, 0.05], [1.56, 0.4, 0], [2, 0.4, 0]],
    to: [[0.14, HUNG], [0.32, OOF], [0.88, { ...OOF, bow: 0.8 }], [1.15, REEL], [1.38, REEL], [1.5, { ...LIMP, bow: 0.7 }]],
    path: [[0, 0.85, 0.95, 0], [0.24, 0.72, 0.95, -0.12], [0.98, 0.74, 0.97, -0.12], [1.2, 0.98, 0.95, 0.05], [1.42, 1.05, 0.92, 0.3], [1.62, 1.25, 0.1, PI / 2]],
  },
};
export const finOf = (look: string) => FINS[look] ?? FINS.saddy;

const smooth = (x: number) => x * x * (3 - 2 * x);
/** Between two marks: at an even pace, so that throws are thrown and not placed. */
function at(keys: number[][], t: number, soft = false): number[] {
  if (t <= keys[0][0]) return keys[0];
  for (let i = 1; i < keys.length; i += 1) if (t < keys[i][0]) {
    const [a, b] = [keys[i - 1], keys[i]];
    const u = (t - a[0]) / (b[0] - a[0]);
    return a.map((v, j) => v + (b[j] - v) * (soft ? smooth(u) : u));
  }
  return keys[keys.length - 1];
}
/** They are drawn bigger than life, and turn about their middle. */
const TALL = 1.28, MIDDLE = 0.95 * TALL;
export function meAt(fin: Fin, t: number): [number, number] {
  if (!fin.me) return [0, 0];
  const [, x, y] = at(fin.me, t, true);
  return [x * TALL, y * TALL];
}
export function spinAt(fin: Fin, t: number): number { return fin.spin ? at(fin.spin, t, true)[1] : 0; }
/** Where the feet of whoever is being thrown are. */
export function themAt(fin: Fin, t: number): { x: number; y: number; z: number; pitch: number } {
  const [, x, y, pitch] = at(fin.path, t);
  const s = spinAt(fin, t);
  const r = x * TALL - Math.sin(pitch) * MIDDLE;
  return { x: r * Math.cos(s), z: r * Math.sin(s), y: Math.max(0, y * TALL - Math.cos(pitch) * MIDDLE), pitch };
}
/** How far to the front and to the back they need. */
export function roomOf(fin: Fin): [number, number] {
  const xs = [...fin.path.map((k) => k[1]), ...(fin.me ?? []).map((k) => k[1]), 0];
  return [Math.min(...xs) * TALL - 0.6, Math.max(...xs) * TALL];
}
