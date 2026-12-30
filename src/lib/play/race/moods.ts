/*
 * What people feel, and how it shows. `face` mixes the shapes built into every
 * head (see the names below); `body` is added on top of whatever they are doing.
 * Shared by both games, and by the little portraits.
 */

export type Muscle = "blink" | "smile" | "open" | "sad" | "angry" | "wow" | "pain" | "pout" | "cocky";

export type Feeling = {
  face: Partial<Record<Muscle, number>>;
  /** Leaning forward (or back), chin down (or up), head on one side. */
  bow?: number;
  nod?: number;
  tilt?: number;
  /** Swaying about: how far, how fast. */
  sway?: number;
  pace?: number;
  /** A shiver. */
  shake?: number;
  /** Shoulders and arms: up and out, or hanging. */
  arms?: number;
  out?: number;
};

export const MOODS = {
  calm: { face: {} },
  happy: { face: { smile: 1 }, nod: -0.06, sway: 0.03, pace: 3 },
  proud: { face: { smile: 0.55, cocky: 0.7 }, bow: -0.13, nod: -0.14, out: 0.12 },
  smug: { face: { smile: 0.4, cocky: 1, blink: 0.18 }, bow: -0.08, tilt: 0.14, nod: -0.06 },
  fierce: { face: { angry: 1 }, bow: 0.1, nod: 0.08 },
  hurt: { face: { pain: 1, open: 0.35 }, bow: 0.16, nod: 0.12, shake: 0.03 },
  shocked: { face: { wow: 1, open: 0.75 }, bow: -0.12, nod: -0.1, arms: 0.35, out: 0.3 },
  scared: { face: { wow: 0.75, sad: 0.8, open: 0.3 }, bow: -0.06, shake: 0.035, arms: 0.5 },
  sad: { face: { sad: 1.1, blink: 0.15 }, bow: 0.18, nod: 0.24, arms: -0.05 },
  crying: { face: { sad: 1, pain: 0.55, open: 0.25 }, bow: 0.28, nod: 0.3, shake: 0.03 },
  drunk: { face: { blink: 0.5, smile: 0.8, open: 0.15 }, sway: 0.2, pace: 1.9, tilt: 0.12, out: 0.12 },
  high: { face: { blink: 0.62, smile: 0.9 }, sway: 0.11, pace: 0.9, tilt: 0.2, nod: -0.14 },
  sleepy: { face: { blink: 0.8, open: 0.12 }, bow: 0.12, nod: 0.26, sway: 0.05, pace: 0.8 },
  asleep: { face: { blink: 1, open: 0.28 }, bow: 0.22, nod: 0.5, tilt: 0.2 },
  disgusted: { face: { pain: 0.55, angry: 0.6, pout: 0.35 }, bow: -0.12, nod: -0.05, tilt: -0.14 },
  sassy: { face: { pout: 0.8, cocky: 1.1, blink: 0.2 }, tilt: 0.2, sway: 0.09, pace: 4.4, bow: -0.06 },
  tired: { face: { sad: 0.45, open: 0.5, blink: 0.3 }, bow: 0.24, nod: 0.12, sway: 0.03, pace: 5 },
  dizzy: { face: { wow: 0.35, open: 0.4, sad: 0.4 }, sway: 0.24, pace: 3.1, tilt: 0.1 },
  out: { face: { blink: 1, open: 0.5 } },
} satisfies Record<string, Feeling>;

export type Mood = keyof typeof MOODS;

/** Moods the round portraits come in: public/play/race/{id}.{mood}.webp. Others borrow the nearest. */
const DRAWN = ["happy", "smug", "fierce", "hurt", "shocked", "sad", "drunk", "high", "sleepy"] as const;
const NEAREST: Partial<Record<Mood, (typeof DRAWN)[number]>> = { proud: "smug", scared: "shocked", crying: "sad", asleep: "sleepy", disgusted: "hurt", sassy: "smug", tired: "hurt", dizzy: "drunk", out: "sleepy" };
export function portrait(id: string, mood: Mood = "calm"): string {
  const m = (DRAWN as readonly string[]).includes(mood) ? mood : NEAREST[mood];
  return `/play/race/${id}${m ? `.${m}` : ""}.webp`;
}
