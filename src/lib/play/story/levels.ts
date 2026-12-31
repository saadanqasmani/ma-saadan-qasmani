import type { DropId } from "../fight/rules";
import type { Mood } from "../race/moods";

/*
 * Saving Lilichka: the whole story, as data. Who stands where, what they say,
 * who jumps out, and what there is to climb on. The engine plays it from top
 * to bottom: a level is a list of beats, and each waits for the one before.
 */

export const LIVES = 5;
/** Plates of biryani for one more life. */
export const PLATES = 3;

export type PoseId = "study" | "tied" | "cry" | "phone" | "stream" | "sit" | "plead" | "arms" | "salute" | "hero" | "dead";

export type Spawn = {
  look: string;
  /** What the script calls them. Their look, unless there are several. */
  key?: string;
  x: number;
  y?: number;
  hp: number;
  /** Times what they do in the ring. */
  power?: number;
  /** Seconds after the bell. */
  after?: number;
  /** Runs for it with this share of life left. */
  flees?: number;
  scale?: number;
  /** Has a power up of their own, and uses it. */
  special?: boolean;
  /** Does not go down, or run, before their power ups have been out: both of them, or only one. */
  encore?: boolean | 1;
  /** Which of the two comes first. */
  ace?: 0 | 1;
};

export type Step =
  | { say: string; text: string; mood?: Mood; lang?: string }
  | { put: string; look?: string; x: number; y?: number; face?: 1 | -1; pose?: PoseId | null; mood?: Mood | null }
  | { walk: string; to: number; fast?: boolean; go?: boolean }
  | { turn: string; face: 1 | -1 }
  | { pose: string; as: PoseId | null; mood?: Mood | null }
  | { wait: number }
  | { cam: { x?: number; who?: string; d?: number; y?: number } | null }
  | { out: string }
  | { puff: string }
  | { join: Spawn }
  | { call: "jakhoTurns" | "jakhoReturns" | "jakhoFalls" | "rage" | "fuse" | "blown" | "tidy" };

export type When = { key: string; hp: number } | { beaten: number } | { after: number };
export type Beat =
  | { go: number; hint?: string }
  /** `quiet`: only if nobody has disturbed Pleeboo. */
  | { talk: Step[]; quiet?: boolean }
  | { quiet?: boolean; fight: Spawn[]; lock: [number, number]; name?: string; mid?: { when: When; talk: Step[] }[] }
  | { ally: "jakho" };

export type PlatKind = "awning" | "crate" | "balcony" | "cart" | "log" | "branch" | "hut" | "gear" | "beam" | "tower" | "sand" | "jeep" | "unit" | "sign" | "tank" | "stone" | "arch";
export type Plat = { x: number; w: number; y: number; kind: PlatKind };
export type Ladder = { x: number; y0: number; y1: number };
export type Item = { kind: DropId; x: number; y: number };
export type Swing = { x: number; long: number; every: number; at?: number };
export type SceneId = "home" | "street" | "jungle" | "clock" | "desert" | "roof" | "palace";

export type Level = {
  scene: SceneId;
  title: string;
  place: string;
  long: number;
  plats: Plat[];
  ladders: Ladder[];
  items: Item[];
  /** Where he is streaming, minding his own business. */
  pleeboo?: number;
  /** How keen everybody is: 0 sleepy, 1 merciless. */
  keen: number;
  swings?: Swing[];
  beats: Beat[];
};

const p = (kind: PlatKind, x: number, y: number, w: number): Plat => ({ kind, x, y, w });
const it = (kind: DropId, x: number, y = 0): Item => ({ kind, x, y });

export const LEVELS: Level[] = [
  /* --- before anything happens ------------------------------------------------------------- */
  {
    scene: "home", title: "Saving Lilichka", place: "Saddy's room, much too late", long: 14.6, plats: [], ladders: [], items: [], keen: 0,
    // Nobody goes anywhere before the dishes are done.
    beats: [{
      talk: [
        { put: "saddy", x: 5.2, face: 1, pose: "study", mood: "tired" },
        { cam: { x: 5.6, d: 5.6, y: 1.5 } },
        { wait: 1.2 },
        { say: "saddy", text: "Intercultural competence development... page 212 of 900...", mood: "tired" },
        { say: "saddy", text: "International higher education is when education is... higher. And international.", mood: "sleepy" },
        { put: "lulu", x: 11.5, face: -1 },
        { walk: "lulu", to: 7.9, fast: true },
        { say: "lulu", text: "Meow meow!" },
        { say: "saddy", text: "Lulu? What happened to mommy?", mood: "shocked" },
        { say: "lulu", text: "Meow. Meow meow." },
        { say: "saddy", text: "What do you mean she's in DANGER?!", mood: "scared" },
        { say: "lulu", text: "Meow meow." },
        { pose: "saddy", as: "hero", mood: "fierce" },
        { cam: { who: "saddy", d: 4 } },
        { say: "saddy", text: "Okay. Let's go.", mood: "fierce" },
        { cam: { x: 8.4, d: 7 } },
        { pose: "saddy", as: null },
        { walk: "lulu", to: 30, fast: true, go: true },
        { walk: "saddy", to: 8.6, fast: true },
        { cam: { x: 10, d: 8 } },
        { say: "saddy", text: "Wait. I can't leave the house like this. It's DISGUSTING in here.", mood: "disgusted" },
        { say: "saddy", text: "BASIM!", mood: "fierce" },
        { put: "basim", x: 16.5, face: -1, mood: "calm" }, { walk: "basim", to: 11.6 },
        { cam: { x: 10, d: 6.4 } },
        { say: "basim", text: "എന്താടാ?", mood: "calm" },
        { say: "saddy", text: "Nobody leaves until this house is clean. Clean it.", mood: "fierce" },
        { cam: { who: "basim", d: 3.8 } },
        { say: "basim", text: "ഇല്ല.", mood: "smug" },
        { cam: { x: 10, d: 6.4 } },
        { say: "saddy", text: "You're wobbling your head. Is that a yes?", mood: "calm" },
        { say: "basim", text: "No. First, biryani. When is Saadan going to make biryani?", mood: "smug" },
        { say: "saddy", text: "I'm standing right HERE. And Lilichka is in DANGER!", mood: "shocked" },
        { say: "basim", text: "Okay, okay. Do you have a cigarette?", mood: "calm" },
        { say: "saddy", text: "I don't smoke!", mood: "fierce" },
        { say: "basim", text: "One cigarette.", mood: "sad" },
        { say: "saddy", text: "That's it. You're cleaning this house if I have to mop it with you.", mood: "fierce" },
      ],
    }, {
      fight: [{ look: "basim", x: 11.6, hp: 75, power: 0.8, special: true, encore: true }], lock: [7.4, 14.6], name: "Basim",
      mid: [{ when: { key: "basim", hp: 0.5 }, talk: [
        { say: "basim", text: "ഒരു മിനിറ്റ്! Cigarette?", mood: "hurt" },
        { say: "saddy", text: "NO!", mood: "fierce" },
        { say: "basim", text: "Biryani?", mood: "sad" },
      ] }],
    }, {
      talk: [
        { say: "basim", text: "അയ്യോ... okay... I clean...", mood: "dizzy" },
        { put: "basim", x: 11.6, face: 1, mood: "sad" }, { cam: { x: 10.6, d: 8 } },
        { walk: "basim", to: 13.8, fast: true }, { puff: "basim" }, { walk: "basim", to: 9.8, fast: true }, { puff: "basim" }, { call: "tidy" },
        { walk: "basim", to: 12, fast: true }, { puff: "basim" },
        { say: "saddy", text: "Wow. We have a FLOOR.", mood: "shocked" },
        { say: "basim", text: "Now do you have a cigarette?", mood: "happy" },
        { say: "saddy", text: "No.", mood: "calm" },
        { say: "basim", text: "Do you have food?", mood: "sad" },
        { say: "saddy", text: "I'll make biryani when I've saved Lilichka. Don't touch anything!", mood: "smug" },
        { walk: "saddy", to: 18, fast: true },
      ],
    }],
  },

  /* --- 1 ---------------------------------------------------------------------------------------- */
  {
    scene: "street", title: "Nothing Is Wrong", place: "Saddy's street, sunset", long: 76, keen: 0.2, pleeboo: 27.5,
    plats: [
      p("crate", 9, 1.3, 1.8), p("awning", 12.5, 2.7, 4), p("balcony", 17, 4.5, 3.4),
      p("cart", 24, 1.6, 2.6), p("awning", 31, 2.4, 3.6), p("balcony", 35.6, 4.2, 3.4), p("awning", 40, 2.5, 3.4),
      p("crate", 46, 1.4, 1.8), p("cart", 52.5, 1.6, 2.6), p("awning", 57, 2.9, 4), p("balcony", 61.8, 4.7, 3.6), p("crate", 67, 1.4, 1.8),
    ],
    ladders: [{ x: 18.2, y0: 0, y1: 4.5 }, { x: 60.6, y0: 0, y1: 4.7 }],
    items: [it("biryani", 17, 4.5), it("chai", 24, 1.6), it("biryani", 35.6, 4.2), it("mirchi", 46, 1.4), it("biryani", 62.6, 4.7), it("nazar", 40, 2.5)],
    beats: [
      { talk: [
        { put: "saddy", x: 1, face: 1, mood: "fierce" }, { walk: "saddy", to: 4 },
        { say: "saddy", text: "Hold on, Lilichka. I'm coming!", mood: "fierce" },
      ] },
      { go: 19 },
      { talk: [
        { put: "nada", x: 24.5, face: -1, mood: "happy" }, { cam: { x: 21.6, d: 7 } },
        { say: "nada", text: "Hiiii Saddy! Where are you running to?", mood: "happy" },
        { say: "saddy", text: "Lilichka is in danger. Move." },
        { say: "nada", text: "Danger? Nooo. There is nothing wrong. Everything is suuuper fine!", mood: "happy" },
        { say: "saddy", text: "Then why are you sweating?", mood: "smug" },
        { say: "nada", text: "It's humid!", mood: "scared" },
        { say: "saddy", text: "Nada. I'm walking past you now.", mood: "fierce" },
        { say: "nada", text: "I said. There is NOTHING. WRONG.", mood: "fierce" },
        { say: "saddy", text: "Okay, NOW I know something is wrong.", mood: "shocked" },
      ] },
      { fight: [{ look: "nada", x: 24.5, hp: 85, flees: 0.4, encore: 1 }], lock: [14, 32], name: "Nada" },
      { talk: [{ say: "saddy", text: "She was hiding something. And she hits HARD.", mood: "hurt" }] },
      { go: 40 },
      { talk: [
        { put: "nada", x: 46.5, face: -1, mood: "smug" }, { put: "aasiya", x: 48.4, face: -1, mood: "fierce" }, { cam: { x: 44, d: 8 } },
        { say: "nada", text: "Aasiya! He doesn't believe me!", mood: "sad" },
        { say: "aasiya", text: "She said nothing is wrong. Are you calling my friend a liar?", mood: "fierce" },
        { say: "saddy", text: "Yes.", mood: "calm" },
        { say: "aasiya", text: "...Hold my pins.", mood: "fierce" },
      ] },
      { fight: [{ look: "aasiya", x: 48.4, hp: 90, flees: 0.35, encore: 1 }, { look: "nada", x: 46.5, hp: 60, flees: 0.3, after: 5 }], lock: [36, 53], name: "Aasiya and Nada" },
      { go: 62 },
      { talk: [
        { put: "nada", x: 67.5, face: -1, mood: "fierce" }, { put: "aasiya", x: 69, face: -1, mood: "fierce" }, { put: "hafsa", x: 72.5, face: -1, mood: "smug" }, { cam: { x: 66, d: 8.5 } },
        { say: "nada", text: "You leave us no choice. HAFSA!", mood: "fierce" },
        { walk: "hafsa", to: 70.6 },
        { cam: { who: "hafsa", d: 4.2 } },
        { say: "hafsa", text: "Hello. I read about men like you. In a book.", mood: "smug" },
        { cam: { x: 66, d: 8.5 } },
        { say: "saddy", text: "Three against one? Where is the intercultural competence?!", mood: "shocked" },
      ] },
      { fight: [{ look: "nada", x: 67.5, hp: 75, encore: 1 }, { look: "aasiya", x: 69, hp: 80, after: 4, encore: 1, ace: 1 }, { look: "hafsa", x: 70.6, hp: 95, after: 9, encore: 1 }], lock: [55, 74], name: "Nada, Aasiya and Hafsa" },
      { talk: [
        { say: "nada", text: "You'll never... find her... hehe...", mood: "dizzy" },
        { say: "saddy", text: "So there IS something wrong!", mood: "fierce" },
        { put: "jakho", x: 81, face: -1, mood: "calm" }, { walk: "jakho", to: 74.6 },
        { say: "jakho", text: "Yo. What happened here?", mood: "smug" },
        { say: "saddy", text: "Lilichka is in danger. They tried to stop me.", mood: "fierce" },
        { say: "jakho", text: "Say less. I can help you. My aura is fully charged.", mood: "proud" },
        { walk: "jakho", to: 80, go: true }, { walk: "saddy", to: 79, fast: true },
      ] },
    ],
  },

  /* --- 2 ---------------------------------------------------------------------------------------- */
  {
    scene: "jungle", title: "Mujahids in the Mist", place: "The forest behind the university", long: 92, keen: 0.35, pleeboo: 43,
    plats: [
      p("log", 10, 1.4, 3.4), p("branch", 15, 3.2, 3.6), p("hut", 20.5, 5.1, 3.6),
      p("log", 29, 1.4, 3), p("branch", 34, 3.1, 3.4), p("branch", 39, 4.8, 3), p("log", 48, 1.5, 3.4),
      p("branch", 54, 2.9, 3.6), p("hut", 59.5, 4.9, 3.8), p("branch", 65, 3, 3.4), p("log", 72, 1.4, 3.2), p("branch", 77, 3.1, 3.4), p("hut", 82, 5, 3.6),
    ],
    ladders: [{ x: 21.6, y0: 0, y1: 5.1 }, { x: 58.4, y0: 0, y1: 4.9 }, { x: 83.2, y0: 0, y1: 5 }],
    items: [it("biryani", 20, 5.1), it("chai", 15, 3.2), it("biryani", 39, 4.8), it("nazar", 48, 1.5), it("biryani", 60, 4.9), it("chai", 65, 3), it("mirchi", 72, 1.4), it("biryani", 82, 5)],
    beats: [
      { ally: "jakho" },
      { talk: [
        { put: "saddy", x: 1.4, face: 1 }, { put: "jakho", x: 0, face: 1 }, { walk: "jakho", to: 3.2, go: true }, { walk: "saddy", to: 5 },
        { say: "jakho", text: "Bro. What is that smell?", mood: "disgusted" },
        { say: "saddy", text: "Please tell me that was you.", mood: "disgusted" },
        { say: "jakho", text: "I don't fart. I release aura.", mood: "proud" },
      ] },
      { go: 17 },
      { talk: [
        { put: "mujahid", x: 25, face: -1, mood: "sad" }, { cam: { x: 21, d: 7.5 } },
        { say: "mujahid", text: "Ugh. People.", mood: "sad" },
        { say: "saddy", text: "Mujahid?! Why are you walking like a gorilla?", mood: "shocked" },
        { say: "mujahid", text: "Standing up straight is for people with hope.", mood: "sad" },
      ] },
      { fight: [{ look: "mujahid", x: 25, hp: 70, encore: 1 }], lock: [12, 32], name: "A Mujahid" },
      { talk: [
        { cam: { who: "jakho", d: 5 } },
        { say: "jakho", text: "Hey yo. Don't touch my girl.", mood: "fierce" },
        { cam: { who: "saddy", d: 5 } },
        { say: "saddy", text: "That's not your girl. That's your EX.", mood: "smug" },
        { cam: { who: "jakho", d: 4 } },
        { say: "jakho", text: "Whatever! Don't touch my EX!", mood: "fierce" },
        { say: "saddy", text: "Jakho. Jakho, no. JAKHO!", mood: "scared" },
        { call: "jakhoTurns" },
      ] },
      { fight: [
        { look: "mujahid", key: "m2", x: 40, hp: 60 }, { look: "mujahid", key: "m3", x: 42.5, hp: 60, after: 1 },
        { look: "mujahid", key: "m4", x: 24, hp: 60, after: 9 },
      ], lock: [24, 49], name: "Mujahids, and a very angry Jakho",
        mid: [{ when: { after: 2.5 }, talk: [{ say: "saddy", text: "He's not even feeling it! I have to beat the Mujahids first!", mood: "shocked" }] }] },
      { go: 62, hint: "More Mujahids ahead! Beat them all to stop Jakho." },
      { fight: [
        { look: "mujahid", key: "m5", x: 70, hp: 65 }, { look: "mujahid", key: "m6", x: 58, hp: 65, after: 1 },
        { look: "mujahid", key: "m7", x: 82, y: 5, hp: 65, after: 4 }, { look: "mujahid", key: "m8", x: 72, hp: 90, after: 12, encore: 1, ace: 1 },
      ], lock: [55, 88], name: "All of the Mujahids" },
      { talk: [
        { call: "jakhoReturns" },
        { cam: { who: "jakho", d: 5 } },
        { say: "jakho", text: "...Huh? Where am I? Why do my knuckles hurt?", mood: "dizzy" },
        { say: "saddy", text: "Because you were using them on MY FACE.", mood: "fierce" },
        { pose: "jakho", as: "plead", mood: "sad" },
        { say: "jakho", text: "I'm sorry, bro. She has that effect on me. Minus ten thousand aura.", mood: "sad" },
        { say: "saddy", text: "It's fine. We don't have time for this.", mood: "calm" },
        { pose: "jakho", as: null },
        { say: "time", text: "Did somebody say TIME?" },
        { say: "jakho", text: "...Oh no.", mood: "shocked" },
        { walk: "jakho", to: 97, fast: true, go: true }, { walk: "saddy", to: 96, fast: true },
      ] },
    ],
  },

  /* --- 3 ---------------------------------------------------------------------------------------- */
  {
    scene: "clock", title: "Time and a Half", place: "Inside the clock tower", long: 82, keen: 0.45, pleeboo: 55.5,
    plats: [
      p("beam", 9, 1.7, 3.4), p("gear", 14, 3.5, 3.2), p("beam", 20, 5.2, 3.6),
      p("gear", 28, 2.2, 3.2), p("beam", 34, 4, 3.4), p("gear", 39.4, 2.2, 3), p("beam", 45, 4.2, 3.6),
      p("gear", 52, 2.4, 3.4), p("beam", 59, 4.6, 5), p("gear", 66, 2.4, 3.4), p("beam", 71.5, 4.4, 3.6),
    ],
    ladders: [{ x: 21, y0: 0, y1: 5.2 }, { x: 57.4, y0: 0, y1: 4.6 }],
    items: [it("biryani", 20, 5.2), it("chai", 28, 2.2), it("biryani", 34, 4), it("nazar", 45, 4.2), it("mirchi", 39.4, 2.2), it("biryani", 59, 4.6), it("chai", 71.5, 4.4), it("chai", 52, 2.4)],
    swings: [{ x: 31.2, long: 5.2, every: 3 }, { x: 36.8, long: 5.2, every: 2.7, at: 1.1 }, { x: 42.2, long: 5.2, every: 2.4, at: 0.4 }],
    beats: [
      { ally: "jakho" },
      { talk: [
        { put: "saddy", x: 1.4, face: 1 }, { put: "jakho", x: 0, face: 1 }, { walk: "jakho", to: 3.2, go: true }, { walk: "saddy", to: 5 },
        { say: "saddy", text: "Who puts a clock tower in the middle of a forest?", mood: "calm" },
      ] },
      { go: 15 },
      { talk: [
        { put: "time", x: 22, face: -1, mood: "calm" }, { cam: { x: 18.5, d: 7 } },
        { say: "time", text: "You are late, por favor.", mood: "calm" },
        { say: "saddy", text: "Late for what?!", mood: "shocked" },
        { say: "time", text: "For losing. It was scheduled for five minutes ago, por favor.", mood: "smug" },
      ] },
      { fight: [{ look: "time", x: 22, hp: 110, flees: 0.45, encore: 1, ace: 1 }], lock: [9, 28], name: "Time" },
      { talk: [{ say: "saddy", text: "He ran away! Time flies.", mood: "smug" }, { say: "jakho", text: "Bro. Watch the pendulums.", mood: "scared" }] },
      { go: 52 },
      { talk: [
        { put: "time", x: 60, face: -1, mood: "fierce" }, { cam: { x: 56.5, d: 7.5 } },
        { say: "time", text: "Okay. Overtime, por favor.", mood: "fierce" },
      ] },
      { fight: [{ look: "time", x: 60, hp: 120 }], lock: [46, 76], name: "Time",
        mid: [{ when: { key: "time", hp: 0.16 }, talk: [
          { say: "saddy", text: "Give up, Time. You're finished.", mood: "smug" },
          { say: "time", text: "Finished? One Time is not enough, por favor.", mood: "fierce" },
          { call: "fuse" },
          { say: "jakho", text: "Relax. I'm bigger than him in spirit.", mood: "proud" },
          { call: "blown" },
          { say: "jakho", text: "I'll meet you at the next leveeeeeel!", mood: "shocked" },
          { say: "time", text: "And this time, I am not changing back. POR FAVOR!", mood: "fierce" },
          { say: "saddy", text: "Climb. I should CLIMB.", mood: "scared" },
        ] }] },
      { talk: [
        { say: "time", text: "What... time... is it...", mood: "dizzy" },
        { say: "saddy", text: "Bedtime.", mood: "smug" },
        { walk: "saddy", to: 86, fast: true },
      ] },
    ],
  },

  /* --- 4 ---------------------------------------------------------------------------------------- */
  {
    scene: "desert", title: "Moses Has an Army", place: "The border, high noon", long: 112, keen: 0.5, pleeboo: 36,
    plats: [
      p("sand", 10, 1.3, 2.8), p("crate", 15.5, 2.7, 2.4), p("tower", 21, 4.6, 3.4),
      p("sand", 30, 1.3, 2.8), p("crate", 40.5, 1.6, 2.4), p("tower", 46, 4.4, 3.4), p("crate", 51.5, 2.5, 2.4),
      p("sand", 60, 1.3, 2.8), p("tower", 66, 4.5, 3.4), p("crate", 72, 2.6, 2.4), p("sand", 77, 1.3, 2.8),
      p("tower", 86, 4.6, 3.4), p("crate", 91.5, 2.6, 2.4), p("sand", 97, 1.3, 2.8), p("jeep", 107, 1.7, 3.6),
    ],
    ladders: [{ x: 22, y0: 0, y1: 4.6 }, { x: 45, y0: 0, y1: 4.4 }, { x: 67, y0: 0, y1: 4.5 }, { x: 85, y0: 0, y1: 4.6 }],
    items: [it("biryani", 21, 4.6), it("chai", 30, 1.3), it("biryani", 46, 4.4), it("nazar", 40.5, 1.6), it("chai", 60, 1.3), it("biryani", 66, 4.5), it("mirchi", 72, 2.6), it("chai", 77, 1.3), it("biryani", 86, 4.6), it("chai", 97, 1.3)],
    beats: [
      { ally: "jakho" },
      { talk: [
        { put: "moses", x: 20, face: -1, mood: "calm" }, { put: "s1", look: "soldier", x: 17.8, face: -1, pose: "salute" }, { put: "s2", look: "soldier", x: 22.2, face: -1, pose: "salute" },
        { put: "saddy", x: 1.4, face: 1 }, { put: "jakho", x: 0, face: 1 }, { walk: "jakho", to: 3.4, go: true }, { walk: "saddy", to: 5.2 },
        { say: "jakho", text: "Told you I'd meet you here.", mood: "smug" },
        { cam: { x: 20, d: 6.5 } },
        { say: "moses", text: "Saddy, bro. All good? Turn around, bro.", mood: "calm" },
        { say: "saddy", text: "Moses?! Why do you have an ARMY?", mood: "shocked" },
        { say: "moses", text: "Baba got me a gift. Boys? Handle it. I'll be at the jeep.", mood: "smug" },
        { walk: "moses", to: 31, fast: true }, { out: "moses" }, { out: "s1" }, { out: "s2" }, { cam: null },
        { say: "saddy", text: "Get them before they shoot! Duck, or climb!", mood: "fierce" },
      ] },
      { fight: [
        { look: "soldier", key: "a1", x: 17, hp: 26 }, { look: "soldier", key: "a2", x: 21, y: 4.6, hp: 26, after: 1 }, { look: "soldier", key: "a3", x: 25, hp: 26, after: 4 }, { look: "soldier", key: "a4", x: 27, hp: 26, after: 7 },
      ], lock: [3, 28], name: "Soldiers" },
      { go: 38 },
      { fight: [
        { look: "soldier", key: "b1", x: 49, hp: 28 }, { look: "soldier", key: "b2", x: 46, y: 4.4, hp: 28 }, { look: "soldier", key: "b3", x: 32, hp: 28, after: 4 }, { look: "soldier", key: "b4", x: 54, hp: 28, after: 6 }, { look: "soldier", key: "b5", x: 33, hp: 28, after: 10 },
      ], lock: [32, 55], name: "More soldiers" },
      { go: 61 },
      { talk: [
        { put: "s9", look: "soldier", x: 72, face: -1 }, { put: "jakho", x: 64, face: 1, pose: null }, { cam: { x: 66, d: 8.5 } },
        { say: "jakho", text: "Easy. Too easy. My aura stops bulle...", mood: "proud" },
        { call: "jakhoFalls" },
        { out: "s9" },
        { cam: { x: 62.6, d: 6.2 } },
        { pose: "saddy", as: "plead", mood: "crying" },
        { say: "saddy", text: "JAKHO! NOOOO!", mood: "crying" },
        { say: "jakho", text: "Bro... tell my ex... it's still... plus ten thousand...", mood: "dizzy" },
        { pose: "jakho", as: "dead", mood: "out" },
        { cam: { who: "saddy", d: 4 } },
        { pose: "saddy", as: "cry", mood: "crying" },
        { say: "saddy", text: "He was... annoying... and he was my FRIEND!", mood: "crying" },
        { wait: 1 },
        { pose: "saddy", as: null, mood: "fierce" },
        { say: "saddy", text: "You're ALL getting a lecture.", mood: "fierce" },
        { call: "rage" },
      ] },
      { fight: [
        { look: "soldier", key: "c1", x: 72, hp: 30 }, { look: "soldier", key: "c2", x: 74, hp: 30 }, { look: "soldier", key: "c3", x: 66, y: 4.5, hp: 30, after: 1 }, { look: "soldier", key: "c4", x: 57, hp: 30, after: 5 }, { look: "soldier", key: "c5", x: 77, hp: 30, after: 8 }, { look: "soldier", key: "c6", x: 58, hp: 30, after: 11 },
      ], lock: [55, 80], name: "For Jakho" },
      { go: 88 },
      { fight: [
        { look: "soldier", key: "d1", x: 95, hp: 32 }, { look: "soldier", key: "d2", x: 86, y: 4.6, hp: 32 }, { look: "soldier", key: "d3", x: 98, hp: 32, after: 2 }, { look: "soldier", key: "d4", x: 82, hp: 32, after: 6 }, { look: "soldier", key: "d5", x: 100, hp: 32, after: 9 }, { look: "soldier", key: "d6", x: 83, hp: 32, after: 13 }, { look: "soldier", key: "d7", x: 101, hp: 32, after: 15 },
      ], lock: [80, 104], name: "The last of the army" },
      { go: 101 },
      { talk: [
        { put: "moses", x: 105, face: -1, mood: "shocked" }, { cam: { x: 104, d: 6.5 } },
        { say: "moses", text: "Bro. That was my whole army. Baba is going to be so mad.", mood: "shocked" },
        { say: "saddy", text: "Where is Lilichka?!", mood: "fierce" },
        { say: "moses", text: "Up there, bro. But you have to go through these legs.", mood: "smug" },
        { walk: "moses", to: 116, fast: true, go: true }, { say: "saddy", text: "Get back here!", mood: "fierce" }, { walk: "saddy", to: 116, fast: true },
      ] },
    ],
  },

  /* --- 5 ---------------------------------------------------------------------------------------- */
  {
    scene: "roof", title: "Legs and Lies", place: "A rooftop, in the rain", long: 74, keen: 0.6, pleeboo: 25.5,
    plats: [
      p("unit", 10, 1.6, 2.8), p("sign", 15.4, 3.5, 3.6), p("tank", 21, 5.2, 3), p("unit", 30, 1.7, 2.8), p("sign", 35, 3.5, 3.6),
      p("unit", 47, 1.6, 2.8), p("sign", 52, 3.4, 3.6), p("tank", 57, 5.2, 3), p("sign", 63, 3.4, 3.6), p("unit", 68, 1.6, 2.8),
    ],
    ladders: [{ x: 20, y0: 0, y1: 5.2 }, { x: 58, y0: 0, y1: 5.2 }],
    items: [it("biryani", 21.6, 5.2), it("chai", 15.4, 3.5), it("chai", 35, 3.5), it("biryani", 57, 5.2), it("mirchi", 52, 3.4), it("nazar", 63, 3.4), it("biryani", 35.8, 3.5), it("chai", 68, 1.6)],
    beats: [
      { talk: [{ put: "saddy", x: 1, face: 1, mood: "fierce" }, { walk: "saddy", to: 5 }, { say: "saddy", text: "Moses! This ends here!", mood: "fierce" }] },
      { go: 17 },
      { talk: [
        { put: "moses", x: 24, face: -1, mood: "calm" }, { cam: { x: 21, d: 7 } },
        { say: "moses", text: "How's the weather down there, bro?", mood: "smug" },
        { say: "saddy", text: "It's raining on both of us, Moses.", mood: "calm" },
        { say: "moses", text: "Yeah but it hits me first, bro.", mood: "proud" },
      ] },
      { fight: [{ look: "moses", x: 24, hp: 200, power: 1.05, special: true, encore: true }], lock: [10, 38], name: "Moses",
        mid: [{ when: { key: "moses", hp: 0.5 }, talk: [
          { pose: "moses", as: "phone" },
          { say: "moses", text: "Hello? Baba? Send whoever is left, bro.", mood: "scared" },
          { pose: "moses", as: null },
          { join: { look: "soldier", key: "e1", x: 11, hp: 28 } }, { join: { look: "soldier", key: "e2", x: 37, hp: 28 } },
        ] }] },
      { talk: [
        { say: "moses", text: "All good... bro...", mood: "dizzy" },
        { say: "saddy", text: "I won. I actually won. LILICHKA!", mood: "happy" },
        { put: "lilichka", x: 60, face: -1, pose: "tied", mood: "sad" },
      ] },
      { go: 52 },
      { talk: [
        { cam: { x: 56.2, d: 8.6 } },
        { say: "saddy", text: "Lilichka! You're tied up! I knew it!", mood: "shocked" },
        { say: "lilichka", text: "Oh nooo. Help. I am so tied up. Come closer.", mood: "sad" },
        { walk: "saddy", to: 57.6 },
        { cam: { x: 59, d: 6.4 } },
        { say: "saddy", text: "I've got you. I'll untie the rope...", mood: "happy" },
        { wait: 0.5 },
        { puff: "lilichka" }, { out: "lilichka" }, { put: "assel", x: 60, face: -1, mood: "smug" },
        { say: "assel", text: "你好!", mood: "smug", lang: "zh-CN" },
        { say: "saddy", text: "AssEl?! You were Lilichka?!", mood: "shocked" },
        { say: "assel", text: "惊喜不惊喜?意外不意外?", mood: "smug", lang: "zh-CN" },
        { say: "saddy", text: "I don't know what that means, but it sounded rude.", mood: "scared" },
        { say: "assel", text: "废话少说。看招!", mood: "fierce", lang: "zh-CN" },
      ] },
      { fight: [{ look: "assel", x: 60, hp: 230, power: 1.05, special: true, encore: true }], lock: [46, 72], name: "AssEl" },
      { talk: [
        { say: "assel", text: "再见...", mood: "dizzy", lang: "zh-CN" },
        { say: "saddy", text: "Then where is the REAL Lilichka?", mood: "fierce" },
        { walk: "saddy", to: 78, fast: true },
      ] },
    ],
  },

  /* --- 6 ---------------------------------------------------------------------------------------- */
  {
    scene: "palace", title: "Everybody, All at Once", place: "The palace at the end of the world", long: 88, keen: 0.55, pleeboo: 45,
    plats: [
      p("stone", 10, 1.6, 3), p("arch", 15.5, 3.5, 3.6), p("stone", 21, 1.6, 3),
      p("stone", 27, 1.8, 3.2), p("arch", 32, 3.7, 3.8), p("arch", 38, 5.5, 4), p("arch", 44, 3.7, 3.8), p("stone", 49, 1.8, 3.2),
    ],
    ladders: [{ x: 37, y0: 0, y1: 5.5 }, { x: 39.4, y0: 0, y1: 5.5 }],
    items: [it("chai", 10, 1.6), it("biryani", 15.5, 3.5), it("nazar", 21, 1.6), it("biryani", 38, 5.5), it("chai", 32, 3.7), it("chai", 44, 3.7), it("mirchi", 27, 1.8), it("chai", 49, 1.8), it("biryani", 44.8, 3.7), it("biryani", 32.8, 3.7)],
    beats: [
      { talk: [{ put: "saddy", x: 1, face: 1, mood: "fierce" }, { walk: "saddy", to: 5 }, { say: "saddy", text: "It's quiet. I don't like quiet.", mood: "scared" }] },
      { go: 27 },
      { talk: [
        { put: "nada", x: 34, face: -1, mood: "fierce" }, { put: "aasiya", x: 35.4, face: -1, mood: "fierce" }, { put: "hafsa", x: 36.8, face: -1, mood: "smug" }, { put: "mujahid", x: 38.3, face: -1, mood: "sad" },
        { put: "moses", x: 40, face: -1, mood: "calm" }, { put: "assel", x: 41.6, face: -1, mood: "smug" }, { put: "time", x: 44.4, face: -1, mood: "fierce" },
        { cam: { x: 35.8, d: 12.2 } },
        { say: "nada", text: "Surpriiise! We all came!", mood: "happy" },
        { say: "saddy", text: "All of you? At the same TIME?", mood: "shocked" },
        { say: "time", text: "Yes, por favor?", mood: "calm" },
        { say: "hafsa", text: "Statistically, you have no chance.", mood: "smug" },
        { say: "mujahid", text: "I didn't want to come. I'm here. Whatever.", mood: "sad" },
        { say: "assel", text: "大家一起上!", mood: "fierce", lang: "zh-CN" },
        { say: "saddy", text: "Good. I only have to explain this ONCE.", mood: "fierce" },
        { call: "rage" },
      ] },
      { fight: [
        { look: "nada", x: 34, hp: 70, power: 0.85, encore: 1 }, { look: "aasiya", x: 35.4, hp: 75, power: 0.85, encore: 1 }, { look: "hafsa", x: 36.8, hp: 75, power: 0.85, encore: 1, ace: 1 }, { look: "mujahid", x: 38.3, hp: 70, power: 0.85, encore: 1 },
        { look: "moses", x: 40, hp: 110, power: 0.9, encore: 1 }, { look: "assel", x: 41.6, hp: 110, power: 0.9, encore: 1, ace: 1 }, { look: "time", x: 44.4, hp: 170, power: 0.85, scale: 1.5 },
      ], lock: [24, 54], name: "EVERYBODY" },
      // Everybody is down, except for the one who was streaming it.
      { quiet: true, talk: [
        { wait: 1 }, { cam: { x: 44, d: 6.4, y: 1.5 } }, { wait: 0.6 },
        { say: "pleeboo", text: "Chat... did everybody just LOSE?", mood: "shocked" },
        { walk: "saddy", to: 41.6, go: true },
        { say: "pleeboo", text: "That makes me the last man standing.", mood: "proud" },
        { pose: "pleeboo", as: null, mood: "fierce" }, { turn: "pleeboo", face: -1 },
        { say: "saddy", text: "You can just keep streaming. I really don't mind.", mood: "scared" },
        { say: "pleeboo", text: "Nah, gang. Chat wants a boss fight.", mood: "fierce" },
      ] },
      { quiet: true, fight: [{ look: "pleeboo", x: 45, hp: 150, power: 0.9, special: true, encore: true }], lock: [24, 54], name: "LAST MAN STREAMING" },
      { talk: [
        { cam: { x: 38, d: 11 } }, { wait: 1.2 },
        { say: "saddy", text: "Any... questions?", mood: "tired" },
        { wait: 0.8 },
        { put: "lilichka", x: 80, face: -1, pose: "sit", mood: "calm" }, { put: "lulu", x: 90, face: -1 },
        { say: "saddy", text: "Lilichka. I'm coming.", mood: "crying" },
      ] },
      { go: 74, hint: "She's right there" },
      { talk: [
        { walk: "saddy", to: 77.4 }, { cam: { x: 78.9, d: 5.6, y: 1.5 } }, { pose: "saddy", as: "plead", mood: "crying" },
        { say: "saddy", text: "Finally! I have saved you!", mood: "happy" },
        { say: "lilichka", text: "What?", mood: "calm" },
        { say: "saddy", text: "I saved you!", mood: "happy" },
        { say: "lilichka", text: "What do you mean?", mood: "disgusted" },
        { say: "saddy", text: "Lulu told me you were in trouble!", mood: "proud" },
        { walk: "lulu", to: 81.9 }, { turn: "lulu", face: -1 }, { pose: "lulu", as: "sit" },
        { wait: 1.6 },
        { say: "lilichka", text: "What did she tell you?", mood: "smug" },
        { say: "saddy", text: "Meow meow.", mood: "proud" },
        { cam: { x: 80.4, d: 4.2, y: 1.6 } },
        { wait: 0.9 },
        { say: "lilichka", text: "She wanted CAT FOOD, you idiot.", mood: "smug" },
        { cam: { who: "saddy", d: 3.6 } },
        { pose: "saddy", as: null, mood: "shocked" },
        { wait: 1.8 },
        { cam: { x: 79.6, d: 6, y: 1.4 } },
        { say: "lulu", text: "Meow." },
        { wait: 1 },
      ] },
    ],
  },
];

/** The ones you play. The first is only watched. */
export const COUNT = LEVELS.length - 1;
