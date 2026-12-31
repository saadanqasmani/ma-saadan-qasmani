/*
 * The cast of Biryani Run: real friends, and nobody else.
 *
 * What each looks like lives in public/play/race/{id}.glb (the dressing room),
 * {id}.run.glb (the street) and {id}.webp (the card). This is the rest of them.
 */

import type { Mood } from "./moods";

/** Everybody is drawn this much larger than life, to read well on a phone. */
export const SCALE = 1.28;

export type Look = {
  id: string;
  /** Whose model it is, for the ones who borrow somebody else's. */
  model?: string;
  /** And what they do to it: skin, and what each piece of clothing is made of. See dye() in people.ts. */
  dye?: { skin: number; /** Times brighter than the model. */ pale: number; /** Not a hair showing. */ covered: boolean; wear: Record<number, number>; glasses?: boolean };
  name: string;
  line: string;
  /** Top of the head, hair and all, in metres. */
  tall: number;
  /** Their face when nothing is happening to it. */
  rests: Mood;
  /** Eyes that shine this colour, and a glow that follows them down the street. */
  aura?: number;
  /** A trail of sparkle in this colour. */
  glamour?: number;
  /** Something green comes off them, always. */
  gas?: number;
  /** Never in a good mood. */
  sad?: boolean;
  /** Never seen without it. */
  hold?: "watch";
  thumb?: boolean;
  /** Never holds his head still: side to side, all day. */
  bobble?: boolean;
  /** Speech bubbles, in turn. {time} is what it really is. */
  says?: string[];
  /** And what they say to the bekci. */
  pleads?: string;
};

export const CAST: Look[] = [
  { id: "lilichka", rests: "smug", name: "Lilichka", line: "I think I forgot to feed my cat.", tall: 1.74, glamour: 0xffd86a },
  { id: "jakho", rests: "smug", name: "Jakho", line: "Aura farming. Do not interrupt.", tall: 1.93, aura: 0x9a3dff },
  { id: "pleeboo", rests: "happy", name: "Pleeboo", line: "Live right now. Chat is losing it.", tall: 1.9 },
  { id: "nada", rests: "happy", name: "Nada", line: "Smiling the whole time she overtakes you.", tall: 1.6 },
  { id: "time", rests: "calm", name: "Time", line: "He will tell you exactly how late you are.", tall: 1.84, hold: "watch", says: ["It's {time}, por favor!", "Move, por favor!", "Look at the time, por favor!", "Vamos, por favor!", "{time} already, por favor!", "One biryani, por favor!"], pleads: "Let me go, por favor!" },
  { id: "moses", rests: "calm", name: "Moses", line: "Legs for days. Uses all of them.", tall: 2.01, thumb: true },
  { id: "assel", rests: "smug", name: "AssEl", line: "Winged liner. Sharper corners.", tall: 1.68, says: ["你好!"], pleads: "你好!" },
  { id: "mujahid", rests: "sad", name: "Mujahid", line: "Fine. She'll run. It won't help.", tall: 1.66, sad: true, gas: 0x6dff3a },
  { id: "saddy", rests: "calm", name: "Saddy", line: "Built the street. Still has to outrun it.", tall: 1.87 },
  { id: "aasiya", rests: "proud", name: "Aasiya", line: "Not one pin out of place at full speed.", tall: 1.66 },
  { id: "basim", rests: "calm", name: "Basim", line: "Do you have food?", tall: 1.79, bobble: true, says: ["ഭക്ഷണം ഉണ്ടോ?", "Do you have food?", "അയ്യോ, വിശക്കുന്നു!", "When is Saadan going to make biryani?", "എടാ മോനേ!", "ബിരിയാണി എവിടെ?"], pleads: "ചേട്ടാ, ഭക്ഷണം ഉണ്ടോ?" },
];

/** What someone is saying at this moment, if anything. Bubbles come and go. */
export function speech(l: Look, seconds: number, caught = false): string | null {
  if (!l.says) return null;
  if (caught) return l.pleads ?? null;
  const every = 5.2;
  if (((seconds % every) + every) % every > 2.6) return null;
  const line = l.says[Math.abs(Math.floor(seconds / every)) % l.says.length];
  return line.replace("{time}", new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
}

/** In the story and nowhere else: not on any menu. */
export const EXTRAS: Look[] = [
  { id: "hafsa", model: "aasiya", rests: "smug", name: "Hafsa", line: "Backs Nada. Has notes.", tall: 1.66, dye: { skin: 0xb4d6ff, pale: 2.7, wear: { 0: 0xe8b21c, 1: 0x4a74a8, 2: 0xf2c022, 3: 0x3f6698, 4: 0x86a9cf, 5: 0x86a9cf, 6: 0xf7d65a, 8: 0x1f4fc4 }, covered: true, glasses: true } },
  { id: "soldier", model: "asker", rests: "fierce", name: "Soldier", line: "Yes, Moses. Right away, Moses.", tall: 1.88 },
];

export const castOf = (id: string | null | undefined): Look => CAST.find((c) => c.id === id) ?? EXTRAS.find((c) => c.id === id) ?? CAST[0];
export const isCast = (id: string) => CAST.some((c) => c.id === id);

/** The one doing the chasing. Not on the menu. */
export const BEKCI: Look = { id: "bekci", rests: "fierce", name: "The Bekçi", line: "Dur!", tall: 1.88 };
