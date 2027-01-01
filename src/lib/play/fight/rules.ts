import { rng } from "../race/sim";

/*
 * Clash of Clowns: the numbers, and who everybody is once they put their fists up.
 *
 * Nothing in here draws or makes a noise. The same table drives both phones,
 * the people watching and the computer opponent.
 */

export const HP = 100;
export const XP = 100;
export const WINS = 2;
export const ROUND_SECONDS = 75;
/*
 * Two against two: one of each pair fights, the other sits it out and gets their breath back.
 * One long round, and a side is beaten when both of them are on the floor.
 */
export const TAG_SECONDS = 180;
/** Seconds between one swap and the next. */
export const TAG_WAIT = 4;
/** Life back per second on the bench. */
export const TAG_REST = 1.2;
/** Where the bench is, either side. */
export const BENCH = 4.7;
/** Half the width of the terrace. */
export const EDGE = 6.6;
/** Nobody stands closer than this. */
export const BODY = 0.95;
/** Each entrance, and the call before a round. */
export const ENTRANCE = 3.4;
export const READY = 2.2;
export const OVER = 4.4;
export const CPU = "cpu";
/** The computer, or one of the computers when it fills more than one place. */
export const isBot = (id: string) => /^cpu\d?$/.test(id);
/** Somebody on the other half of the same keyboard. */
export const P2 = "p2";

export type AttackId = "p1" | "p2" | "p3" | "kick" | "kick2" | "low" | "upper" | "air" | "sig" | "fin";
export type Attack = {
  dur: number;
  /** When it connects. */
  from: number;
  to: number;
  reach: number;
  dmg: number;
  push: number;
  stun: number;
  /** Puts them on their back. */
  fells?: boolean;
  /** Goes over a crouch, or under a jump. */
  high?: boolean;
  low?: boolean;
  /** How far it carries you. */
  step: number;
  heavy?: boolean;
};

/** `p1` and `kick` are the left hand and foot: quick. `p2` and `kick2` are the right: slower, and they hurt. */
export const ATTACKS: Record<AttackId, Attack> = {
  p1: { dur: 0.35, from: 0.1, to: 0.18, reach: 1.5, dmg: 4, push: 1.4, stun: 0.26, high: true, step: 0.7 },
  p2: { dur: 0.42, from: 0.13, to: 0.22, reach: 1.6, dmg: 5.5, push: 2, stun: 0.3, high: true, step: 0.9 },
  p3: { dur: 0.58, from: 0.2, to: 0.31, reach: 1.65, dmg: 7, push: 4.5, stun: 0.42, step: 1.6, heavy: true },
  kick: { dur: 0.52, from: 0.18, to: 0.29, reach: 1.8, dmg: 6, push: 2.6, stun: 0.32, step: 0.8 },
  kick2: { dur: 0.66, from: 0.24, to: 0.36, reach: 1.9, dmg: 8.5, push: 4.2, stun: 0.4, step: 1, heavy: true },
  low: { dur: 0.56, from: 0.2, to: 0.33, reach: 1.8, dmg: 6, push: 2, stun: 0.3, fells: true, low: true, step: 0.4 },
  upper: { dur: 0.62, from: 0.13, to: 0.27, reach: 1.4, dmg: 9, push: 3, stun: 0.4, fells: true, step: 0.8, heavy: true },
  air: { dur: 0.6, from: 0.06, to: 0.5, reach: 1.6, dmg: 7, push: 3, stun: 0.36, step: 0, heavy: true },
  sig: { dur: 0.86, from: 0.3, to: 0.52, reach: 2, dmg: 10, push: 5, stun: 0.5, fells: true, step: 2.4, heavy: true },
  /** The last button of a combo that landed. What happens next is in finishers.ts. */
  fin: { dur: 0.6, from: 0.12, to: 0.34, reach: 2.5, dmg: 13, push: 0, stun: 0.5, fells: true, step: 4, heavy: true },
};

export const kicks = (a: AttackId | null) => a === "kick" || a === "kick2";

/** How long there may be between one button of a combo and the next. */
export const COMBO_GAP = 1.3;
/**
 * Reads combos off the buttons themselves, the moment they are tapped. What
 * becomes of each blow (too early, blocked, missed, thrown while ducking) makes
 * no difference to whether the four of them were right.
 */
export class Fingers {
  private last: string[] = [];
  private at = -99;
  /** How many buttons of `keys` are in, this one included. */
  tap(keys: readonly string[], what: string, now: number): number {
    if (now - this.at > COMBO_GAP) this.last = [];
    this.at = now;
    this.last = [...this.last, what].slice(-keys.length);
    // One too many at the start does not spoil it: the longest beginning that ends here counts.
    for (let n = this.last.length; n > 0; n -= 1) {
      if (!this.last.slice(-n).every((k, i) => k === keys[i])) continue;
      if (n === keys.length) this.last = [];
      return n;
    }
    return 0;
  }
  clear() { this.last = []; }
}
/** How long a tap waits for its turn. Those of a combo wait for the blows before them, and the last one for somebody to get up. */
export const patience = (step: number) => (step === 4 ? 2.6 : step > 1 ? 1.4 : 0.4);

/* --- the fighters ------------------------------------------------------------------ */

/** Picked up and put down: over the hip, by the legs, from as high as they will go, or however their school likes to finish. */
export type Grab = "hip" | "legs" | "slam" | "fin";
/** The four ways to hit somebody. */
export type Limb4 = "lp" | "rp" | "lk" | "rk";
export const GRAB = 1.05;
/** Share of a grab at which they meet the ground. */
export const THUD = 0.72;

export type Kit = {
  speed: number;
  jump: number;
  power: number;
  /** Longer arms, longer legs. */
  reach: number;
  /** How little a shove moves them. */
  weight: number;
  sig: { name: string; reach?: number; dmg?: number; step?: number; grab?: Grab };
  /** Four buttons in a row, and the fourth is something else. */
  fin: { name: string; keys: [Limb4, Limb4, Limb4, Limb4] };
  /** What they trained in. */
  style: string;
  /** How the browser's own voice should say it. */
  voice: { pitch: number; rate: number; lang?: string };
  /** Grunts, in hertz. */
  throat: number;
  enters: string;
  wins: string;
  /** Before throwing a punch, now and then. */
  taunts: string[];
};

export const KITS: Record<string, Kit> = {
  lilichka: {
    speed: 4.3, jump: 11.6, power: 1, reach: 1, weight: 0.95, style: "Karate", sig: { name: "Catwalk Kick", reach: 2.15 }, fin: { name: "Up, Up and Away", keys: ["lk", "rk", "lk", "rk"] }, voice: { pitch: 1.35, rate: 0.95 }, throat: 330,
    enters: "I'm your other mother.", wins: "And I didn't even smudge.", taunts: ["Cute.", "Mind the coat!", "Oops!"],
  },
  jakho: {
    speed: 3.7, jump: 11.2, power: 1.08, reach: 1.06, weight: 1.05, style: "Brazilian Jiu-Jitsu", sig: { name: "Hips Don't Lie", reach: 1.7, step: 2.6, dmg: 12, grab: "hip" }, fin: { name: "Airplane Mode", keys: ["lp", "lk", "rk", "lp"] }, voice: { pitch: 0.55, rate: 0.8 }, throat: 118,
    enters: "Can't talk. Mewing.", wins: "Jawline: one. You: zero.", taunts: ["Shh. Mewing. 🤫🧏", "Tongue up. Mouth shut.", "Cut by the cheekbone."],
  },
  pleeboo: {
    speed: 3, jump: 10, power: 1.2, reach: 0.98, weight: 1.6, style: "Street Fighting", sig: { name: "Unskippable Ad", dmg: 12, step: 4.6, reach: 1.7 }, fin: { name: "Free Hug, No Returns", keys: ["rp", "rp", "lp", "rk"] }, voice: { pitch: 0.4, rate: 0.95 }, throat: 92,
    enters: "What's up guys, welcome back!", wins: "Like and subscribe!", taunts: ["Boom!", "Content!", "Say cheese!"],
  },
  nada: {
    speed: 5, jump: 12.2, power: 0.9, reach: 0.9, weight: 0.8, style: "Boxing", sig: { name: "Pride & Prejudice", reach: 1.8, step: 3 }, fin: { name: "Good Night, Bestie", keys: ["rp", "lp", "lk", "rp"] }, voice: { pitch: 1.7, rate: 1.15 }, throat: 390,
    enters: "Hiii! Sorry in advance!", wins: "That was so fun! Again?", taunts: ["Hehe!", "Boop!", "Sorry!"],
  },
  time: {
    speed: 3.9, jump: 11.2, power: 1.05, reach: 1, weight: 1.05, style: "WWE Wrestling", sig: { name: "Siesta Slam", reach: 1.7, step: 2.4, dmg: 13, grab: "slam" }, fin: { name: "Layover in Madrid", keys: ["rp", "lk", "lk", "rp"] }, voice: { pitch: 0.75, rate: 1.05 }, throat: 135,
    enters: "You are late, por favor.", wins: "Right on time, por favor.", taunts: ["Por favor!", "Tick!", "Tock!"],
  },
  moses: {
    speed: 3.9, jump: 11.8, power: 0.98, reach: 1.18, weight: 0.95, style: "Kickboxing", sig: { name: "Long-Distance Call", reach: 2.75, step: 0.6 }, fin: { name: "Knee-gotiations", keys: ["lp", "rp", "rk", "lk"] }, voice: { pitch: 0.65, rate: 0.9 }, throat: 126,
    enters: "How's the weather down there?", wins: "All good, bro.", taunts: ["Reach!", "Easy, bro.", "Too short!"],
  },
  assel: {
    speed: 4.6, jump: 11.8, power: 0.96, reach: 0.98, weight: 0.88, style: "Wing Chun", sig: { name: "Chain Reaction", reach: 1.75, step: 3.2 }, fin: { name: "One Inch Goodbye", keys: ["lp", "lp", "rp", "rp"] }, voice: { pitch: 1.25, rate: 1, lang: "zh-CN" }, throat: 320,
    enters: "你好!", wins: "再见!", taunts: ["哈!", "嘿!", "来!"],
  },
  mujahid: {
    speed: 3.6, jump: 11, power: 1.08, reach: 1, weight: 0.95, style: "Guerrilla Warfare", sig: { name: "Jump Scare", dmg: 11, step: 4, reach: 1.8 }, fin: { name: "Behind You", keys: ["rk", "lp", "lk", "rp"] }, voice: { pitch: 0.85, rate: 0.72 }, throat: 240,
    enters: "Do we have to?", wins: "Whatever. I still feel nothing.", taunts: ["Ugh.", "Fine.", "Whatever."],
  },
  saddy: {
    speed: 4.1, jump: 11.5, power: 1.02, reach: 1.02, weight: 1, style: "MMA", sig: { name: "Floor Inspection", reach: 1.75, step: 3, dmg: 12, grab: "legs" }, fin: { name: "Return to Sender", keys: ["lp", "rp", "lk", "rp"] }, voice: { pitch: 0.9, rate: 1.05 }, throat: 142,
    enters: "Please hold your questions until the end.", wins: "Any questions?", taunts: ["Source?", "Cite this!", "As I said!"],
  },
  aasiya: {
    speed: 4.4, jump: 11.8, power: 1, reach: 1, weight: 0.92, style: "Catfight", sig: { name: "Claw Storm", reach: 1.75, step: 2.6 }, fin: { name: "Spin Cycle", keys: ["lp", "lp", "rp", "rk"] }, voice: { pitch: 1.2, rate: 1.05 }, throat: 300,
    enters: "Not one pin out of place.", wins: "Still not one pin.", taunts: ["Ha!", "Too slow!", "Watch it!"],
  },
  // Nobody has ever understood a word of it. He is mostly asking for food.
  basim: {
    speed: 4.2, jump: 11.6, power: 1.06, reach: 1.02, weight: 1, style: "Muay Thai", sig: { name: "Elbow Grease", reach: 1.75, step: 3.2, dmg: 11 }, fin: { name: "Knees Before Dishes", keys: ["rk", "lp", "rk", "lp"] }, voice: { pitch: 0.95, rate: 1.1 }, throat: 138,
    enters: "ഭക്ഷണം ഉണ്ടോ?", wins: "When is Saadan going to make biryani?", taunts: ["എടാ!", "പോടാ!", "അടിപൊളി!"],
  },
};
KITS.hafsa = {
  ...KITS.aasiya, speed: 4.2, throat: 320, voice: { pitch: 1.35, rate: 1 }, style: "Catfight, second row", enters: "I read about this.", wins: "As predicted.", taunts: ["Actually...", "Technically!", "My scarf!"],
};
KITS.soldier = {
  ...KITS.saddy, speed: 3.7, power: 0.8, throat: 130, voice: { pitch: 0.7, rate: 1.1 }, style: "Following orders", sig: { name: "Rifle Butt" }, enters: "Sir, yes, sir!", wins: "Mission complete.", taunts: ["Halt!", "Sir!", "Contact!"],
};
export const kitOf = (look: string): Kit => KITS[look] ?? KITS.saddy;

/* --- the specials ------------------------------------------------------------------ */

export type Super = {
  title: string;
  /** It takes the fight out of them: their XP goes too. */
  drains?: boolean;
  /** On the button, for those with more than one to choose from. */
  icon?: string;
  dur: number;
  /** When it hurts, and how much. */
  hits: [number, number][];
  /** When, who (the one doing it, their double, or the one it is done to), what they say, and in what language. */
  lines: [number, "a" | "b" | "ab" | "v", string, string?][];
};

/** The first of these belongs to the name on the screen; nothing lands before it is over. */
export const FLASH = 0.95;

export const SUPERS: Record<string, Super> = {
  jakho: {
    title: "+10,000 AURA", icon: "😎", dur: 6.2, hits: [[2, 7], [2.65, 7], [3.3, 7], [4.5, 14]],
    lines: [[0.1, "a", "You're standing in my aura."], [1.2, "a", "Hah! Huh! Hoo!"], [2.7, "v", "Why... is he... so cool?!"], [4.9, "a", "Plus ten thousand aura."]],
  },
  mujahid: {
    title: "SILENT BUT DEADLY", icon: "💨", dur: 5.4, hits: [[1.7, 5], [2.3, 6], [2.9, 7], [3.9, 15]],
    lines: [[0.1, "a", "I had beans for breakfast."], [1.95, "v", "Did you just FART?!"], [4.4, "a", "Better out than in."]],
  },
  lilichka: {
    title: "DEATH BY GLITTER", icon: "🌟", dur: 5, hits: [[1.7, 5], [2.05, 5], [2.4, 5], [2.75, 5], [3.7, 14]],
    lines: [[0.1, "a", "You need more sparkle, darling."], [4, "a", "Better."]],
  },
  dread: {
    title: "FREE THERAPY", icon: "🥺", dur: 12.4, drains: true, hits: [[4.5, 7], [6.7, 7], [8.2, 7], [10.2, 13]],
    lines: [
      [0.1, "a", "Pause."],
      [1.4, "a", "Do you want to win this match because you've never won at anything else in your life?"],
      [4.8, "a", "When was the last time a friend texted you first?"],
      [6.8, "v", "...My birthday. Two years ago."],
      [8.3, "a", "And who's going to remember this fight?"],
      [10.1, "v", "WAAAAAAH!"],
      [11.6, "a", "Okay. Unpause."],
    ],
  },
  lulu: {
    title: "PSPSPS OF DOOM", icon: "🐈", dur: 7.9, hits: [[2.9, 4], [3.4, 5], [3.9, 5], [4.4, 5], [5.2, 15]],
    lines: [
      [0.1, "a", "LULUUUUUU!!!"],
      [1.1, "v", "Who's Lulu?"],
      [3, "v", "AAAH! GET IT OFF! GET IT OFF!"],
      [6, "a", "Good job, Lulu. Mwah."],
    ],
  },
  saddy: {
    title: "DEATH BY POWERPOINT", icon: "📚", dur: 10.8, hits: [[9, 35]],
    lines: [
      [0.1, "a", "Take a seat. Class is in session."],
      [1.7, "a", "Topic one: intercultural competence development."],
      [3.6, "a", "Topic two: international academic relations."],
      [5.1, "v", "Boooooring..."],
      [6.2, "a", "Topic three: international higher education."],
      [7.7, "v", "Zzz... zzz..."],
      [9.6, "a", "That will be on the exam."],
    ],
  },
  biryani: {
    title: "EXTRA SPICY, NO REFUNDS", icon: "🍛", dur: 9.6, hits: [[6.1, 4], [6.6, 5], [7.1, 5], [7.6, 5], [8.1, 16]],
    lines: [
      [0.1, "a", "Wait. Have you eaten?"],
      [2.7, "a", "Here. I made it myself."],
      [4.5, "v", "Mmm! This is so good..."],
      [5.75, "v", "SPICY!!! SPICYYYYY!!!"],
      [8.6, "a", "That was the mild one."],
    ],
  },
  pleeboo: {
    title: "LIKE, SUBSCRIBE & DUCK", icon: "🤳", dur: 10.2, hits: [[8.02, 34]],
    lines: [
      [0.1, "a", "Hey yo, what's up, gang!"],
      [1.6, "a", "Today we're gonna be beating this dumbass."],
      [3.6, "v", "...Are you filming me?"],
      [5, "a", "Look at this dumbass. Say hi to the gang!"],
      [7, "a", "Gang, watch this."],
      [8.7, "a", "Don't forget to like and subscribe!"],
    ],
  },
  nada: {
    title: "RAINBOW TO THE FACE", icon: "🌈", dur: 7.4, hits: [[1.7, 6], [4.6, 5], [4.9, 5], [5.2, 5], [6, 13]],
    lines: [[0.1, "a", "Taste the rainbow!"], [2.3, "v", "Oh my God, I'm gay now. YASSS!"], [3.5, "v", "Honey, this lighting? Iconic."], [4.3, "a", "Welcome! Also, sorry!"]],
  },
  time: {
    title: "TIME AND A HALF", icon: "👯", dur: 11.6, hits: [[9.1, 5], [9.35, 5], [9.6, 5], [9.9, 19]],
    lines: [
      [0.1, "a", "One Time is not enough, por favor."],
      [1.5, "b", "أنا من الشام يا حبيبي!", "ar"],
      [3.1, "a", "¡Y yo soy español, tío!", "es"],
      [4.7, "ab", "FUUU..."],
      [5.5, "ab", "SION..."],
      [6.3, "ab", "HAAAAA!!"],
      [7.6, "v", "Why is he BIGGER?!"],
      [10.7, "a", "Por favor."],
    ],
  },
  moses: {
    title: "1-800-BABA", icon: "📞", dur: 7.4, hits: [[3.6, 4], [3.95, 4], [4.3, 4], [4.65, 4], [5, 4], [5.7, 14]],
    lines: [[0.1, "a", "Hello? HELP ME BABA!"], [2.5, "v", "Who did you just call?"], [6.3, "a", "Pakistan zindabad."]],
  },
  assel: {
    title: "HELLO AND GOODBYE", icon: "👋", dur: 5.2, hits: [[2, 14], [2.9, 20]],
    lines: [[0.1, "a", "你好!"], [3.6, "a", "我说了,你好。"]],
  },
  aasiya: {
    title: "THAT'S A WRAP", icon: "🧣", dur: 6, hits: [[2.2, 5], [2.8, 5], [3.4, 5], [4, 5], [4.9, 14]],
    lines: [[0.1, "a", "Say one more thing about my scarf."], [2.5, "v", "It's... a very... nice... scarf..."]],
  },
  bus: {
    title: "THE 4 AM BUS", icon: "🚌", dur: 9, hits: [[4.05, 15], [6.55, 20]],
    lines: [
      [0.1, "a", "You missed the last bus."],
      [1.5, "v", "There are no buses at this hour."],
      [3, "a", "There are now."],
      [5.3, "v", "Ow... okay... that was one bus..."],
      [7.3, "a", "They always come in twos."],
    ],
  },
  ban: {
    title: "PERMANENT BAN", icon: "🔨", dur: 8.6, hits: [[4.55, 9], [5.25, 10], [5.95, 15]],
    lines: [[0.1, "a", "Chat! Ban or no ban?"], [1.6, "v", "What did I even do?!"], [3, "a", "Chat has spoken, gang."], [6.9, "a", "Aaaand banned. Next!"]],
  },
  gift: {
    title: "HAFSA IN A BOX", icon: "🎁", dur: 9.4, hits: [[5.05, 7], [5.5, 8], [6.1, 19]],
    lines: [
      [0.1, "a", "I got you a present!"],
      [1.7, "v", "For me? What is it?"],
      [3.2, "a", "It's Hafsa!"],
      [4.35, "b", "Technically, you're welcome."],
      [6.35, "b", "As predicted."],
      [7.75, "a", "Thank you, Hafsa! Sorry!"],
    ],
  },
  rewind: {
    title: "ONE MORE TIME, POR FAVOR", icon: "⏪", dur: 10.6, hits: [[1.9, 5], [4.2, 6], [6.5, 7], [8.8, 16]],
    lines: [
      [0.1, "a", "I have time for this."],
      [2.3, "a", "Again, por favor."],
      [3.55, "v", "Wait. Didn't we just..."],
      [4.6, "a", "Again, por favor."],
      [5.85, "v", "Not again! Not ag..."],
      [6.9, "a", "One more time, por favor."],
      [9.3, "a", "And now you are late."],
    ],
  },
  cook: {
    title: "HOMEMADE, BRO", icon: "👨‍🍳", dur: 9.4, hits: [[4.9, 4], [5.5, 5], [6.1, 6], [6.9, 19]],
    lines: [
      [0.1, "a", "You hungry, bro? I cooked."],
      [1.9, "v", "Why is it looking at me?"],
      [3.2, "a", "That means it's fresh."],
      [4.7, "v", "I can taste... colours..."],
      [7.7, "a", "All good, bro. Needs salt."],
    ],
  },
  crack: {
    title: "TOE-TAL DESTRUCTION", icon: "🦶", dur: 8.6, hits: [[1.9, 5], [2.9, 6], [5.2, 8], [6.6, 15]],
    lines: [
      [0.1, "a", "Do you mind if I crack my knuckles?", "en-GB"],
      [2.05, "v", "Eww! Stop!"],
      [3.3, "a", "One more. The toes.", "en-GB"],
      [7.2, "a", "Ahh. So much better.", "en-GB"],
    ],
  },
  beau: {
    title: "NOT MY GIRLFRIEND", icon: "😡", dur: 10.2, hits: [[4.75, 5], [5.15, 5], [6.95, 4], [7.2, 4], [7.45, 4], [8.2, 13]],
    lines: [
      [0.1, "a", "TIME! Come here, baby!"],
      [1.35, "v", "Time? What time?"],
      [2.7, "b", "HOW DARE YOU HIT MY GIRLFRIEND?!"],
      [5.55, "b", "THINK YOU'RE TOUGH?!"],
      [8.75, "a", "That's my boyfriend."],
    ],
  },
  pins: {
    title: "NOBODY MOVE", icon: "🧷", dur: 9, hits: [[2.75, 6], [5.5, 5], [5.85, 5], [6.2, 5], [7.1, 14]],
    lines: [
      [0.1, "a", "Nobody move. I dropped a pin."],
      [1.5, "v", "Where? I don't see any..."],
      [2.8, "v", "AAAH! MY FOOT! MY FOOT!"],
      [4.1, "a", "Found it. And its friends."],
      [7.6, "a", "Not one out of place."],
    ],
  },
  basim: {
    title: "DIRTY DISHES", icon: "🍽️", dur: 8.9, hits: [[3.7, 4], [4.15, 4], [4.6, 5], [5.05, 5], [5.5, 5], [6.75, 12]],
    lines: [
      [0.1, "a", "ഈ പാത്രം ആര് കഴുകും?"],
      [1.6, "v", "What did he say?"],
      [2.5, "v", "Are those from LAST MONTH?!"],
      [3.35, "a", "നീ കഴുക്!"],
      [5.75, "a", "ഇതും കൂടി!"],
      [7.4, "a", "Do you have food?"],
    ],
  },
  smoke: {
    title: "SMOKE BREAK", icon: "🚬", dur: 9.2, hits: [[3.95, 12], [5.8, 6], [6.3, 6], [6.9, 11]],
    lines: [
      [0.1, "a", "ഒരു മിനിറ്റ്, ചേട്ടാ."],
      [1.6, "v", "Is he... on a break?"],
      [4.05, "v", "MY EYE! MY EYE!!!"],
      [5.9, "v", "*cough* I can't *cough* see!"],
      [7.5, "a", "When is Saadan going to make biryani?"],
    ],
  },
};
export const superOf = (id: string): Super => SUPERS[id] ?? SUPERS.saddy;
/** Which specials somebody has: two each, in turn. The first carries their name. */
const PAIRS: Record<string, string[]> = {
  saddy: ["saddy", "biryani"], lilichka: ["lilichka", "lulu"], mujahid: ["mujahid", "dread"], jakho: ["jakho", "bus"], pleeboo: ["pleeboo", "ban"], nada: ["nada", "gift"],
  time: ["time", "rewind"], moses: ["moses", "cook"], assel: ["assel", "crack"], aasiya: ["aasiya", "beau"], basim: ["basim", "smoke"], hafsa: ["aasiya", "pins"],
};
export const specialsOf = (look: string): string[] => PAIRS[look] ?? [look];

/* --- what falls out of the sky ------------------------------------------------------- */

export type DropId = "chai" | "mirchi" | "nazar" | "biryani";
export const DROPS: Record<DropId, { name: string; does: string; emoji: string }> = {
  biryani: { name: "Biryani", does: "+35 XP", emoji: "🍛" },
  chai: { name: "Çay", does: "+15 life", emoji: "🍵" },
  mirchi: { name: "Mirchi", does: "hits hurt more", emoji: "🌶️" },
  nazar: { name: "Nazar", does: "shrugs off one hit", emoji: "🧿" },
};
export type Drop = { id: string; kind: DropId; x: number; at: number };
export const DROP_STAYS = 7;

/** The same for everyone: worked out from the round, never sent. */
export function dropsFor(seed: number, round: number, seconds = ROUND_SECONDS): Drop[] {
  const r = rng(seed ^ Math.imul(round + 11, 0x9e3779b1));
  const out: Drop[] = [];
  for (let at = 7 + r() * 3, i = 0; at < seconds - 6; at += 8 + r() * 4, i += 1) {
    const roll = r();
    out.push({ id: `${round}-${i}`, kind: roll < 0.4 ? "biryani" : roll < 0.65 ? "chai" : roll < 0.84 ? "mirchi" : "nazar", x: (r() * 2 - 1) * (EDGE - 1.6), at });
  }
  return out;
}
