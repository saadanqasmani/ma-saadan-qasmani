/*
 * Don't Get Cooked: the rules every phone and the server agree on.
 *
 * Five lanes down one Istanbul street, one runner in each, three tracks per
 * lane to dodge between. Everything that has to look the same on every phone
 * (the obstacles, the pickups, how far the pot has rolled) is a pure function
 * of the race's seed and its clock, so none of it is ever sent anywhere.
 */

export const LANES = 5;
export const TRACK_W = 1.45;
export const LANE_W = 5;
export const TRACK_END = 5200;

/** Middle lane first, so two players run side by side. */
export const LANE_ORDER = [2, 1, 3, 0, 4];

export const laneX = (lane: number) => (lane - 2) * LANE_W;
export const trackX = (lane: number, track: number) => laneX(lane) + (track - 1) * TRACK_W;

/* --- the trivia ---------------------------------------------------------- */

/** Time to answer, then time to laugh about it. */
export const ASK_MS = 11000;
export const TELL_MS = 4500;
export const SLOT_MS = ASK_MS + TELL_MS;

/* --- the clock ----------------------------------------------------------- */

const PACE_0 = 13;
const PACE_UP = 0.1;
const PACE_TOP_T = 110;

/** A runner's plain speed, t seconds in. Metres per second. */
export function paceAt(t: number): number {
  return PACE_0 + PACE_UP * Math.min(Math.max(t, 0), PACE_TOP_T);
}

/** The same pace, by distance: what the obstacles are spaced for. */
function paceAtDist(d: number): number {
  return Math.min(PACE_0 + PACE_UP * PACE_TOP_T, Math.sqrt(PACE_0 ** 2 + 2 * PACE_UP * Math.max(d, 0)));
}

const POT_START = -45;
const POT_C = 0.84;
const POT_D = 0.0032;

/**
 * Where the pot is, t seconds in. It starts slower than a clean runner and
 * ends up faster than one, so every race finishes and every stumble counts.
 */
export function potAt(t: number): number {
  if (t <= 0) return POT_START;
  const T = Math.min(t, PACE_TOP_T);
  const a = PACE_0;
  const b = PACE_UP;
  let d = a * POT_C * T + ((a * POT_D + b * POT_C) * T * T) / 2 + (b * POT_D * T ** 3) / 3;
  if (t > PACE_TOP_T) {
    d += (a + b * PACE_TOP_T) * (POT_C * (t - T) + (POT_D * (t * t - T * T)) / 2);
  }
  return POT_START + d;
}

/* --- power-ups ----------------------------------------------------------- */

export type ItemKind =
  | "coffee"
  | "nazar"
  | "carpet"
  | "beer"
  | "joint"
  | "cat"
  | "syrup"
  | "chilli"
  | "raki"
  | "soap"
  | "nargile";

export type ItemGroup = "good" | "throw" | "bad";

export const ITEMS: Record<ItemKind, { name: string; group: ItemGroup; line: string }> = {
  coffee: { name: "Türk Kahvesi", group: "good", line: "Rocket fuel. You sprint." },
  nazar: { name: "Nazar", group: "good", line: "Blocks the next bad thing." },
  carpet: { name: "Flying Carpet", group: "good", line: "Fly over everything." },
  beer: { name: "Beer", group: "throw", line: "They stop and drink it." },
  joint: { name: "Joint", group: "throw", line: "Blow smoke. Their screen melts." },
  cat: { name: "Street Cat", group: "throw", line: "They have to stop and pet it." },
  syrup: { name: "Baklava Syrup", group: "throw", line: "Sticky shoes. They slow down." },
  chilli: { name: "Urfa Chilli", group: "throw", line: "Their left becomes right." },
  raki: { name: "Rakı", group: "bad", line: "Your left becomes right." },
  soap: { name: "Hamam Soap", group: "bad", line: "You slip." },
  nargile: { name: "Nargile", group: "bad", line: "You cough. You slow down." },
};

export const ITEM_KINDS = Object.keys(ITEMS) as ItemKind[];
const byGroup = (g: ItemGroup) => ITEM_KINDS.filter((k) => ITEMS[k].group === g);
const GOODS = byGroup("good");
const THROWS = byGroup("throw");
const BADS = byGroup("bad");

export const isThrowable = (k: unknown): k is ItemKind => THROWS.includes(k as ItemKind);

/* --- obstacles ----------------------------------------------------------- */

export type ObstacleKind =
  | "fish"
  | "melons"
  | "spices"
  | "barrier"
  | "tea"
  | "dog"
  | "laundry"
  | "rugs"
  | "banner"
  | "cart"
  | "doner"
  | "taxi"
  | "dolmus"
  | "tram"
  | "scooter";

/** low: jump it. high: slide under it. full: get out of its way. */
export type ObstacleType = "low" | "high" | "full";

export const OBSTACLES: Record<ObstacleKind, { type: ObstacleType; len: number; moves?: boolean }> = {
  fish: { type: "low", len: 1.1 },
  melons: { type: "low", len: 1.1 },
  spices: { type: "low", len: 1 },
  barrier: { type: "low", len: 0.5 },
  tea: { type: "low", len: 1.1 },
  dog: { type: "low", len: 0.8 },
  laundry: { type: "high", len: 0.4 },
  rugs: { type: "high", len: 0.4 },
  banner: { type: "high", len: 0.4 },
  cart: { type: "full", len: 1.8 },
  doner: { type: "full", len: 1.4 },
  taxi: { type: "full", len: 4.2, moves: true },
  dolmus: { type: "full", len: 5.2 },
  tram: { type: "full", len: 10 },
  scooter: { type: "full", len: 1.9, moves: true },
};

/** Every lane is a different bit of the city, with its own trouble in it. */
const LANE_KIT: { soft: ObstacleKind[]; hard: ObstacleKind[] }[] = [
  { soft: ["fish", "melons", "laundry"], hard: ["dolmus", "cart", "scooter"] },
  { soft: ["spices", "rugs", "rugs"], hard: ["cart", "doner", "cart"] },
  { soft: ["barrier", "banner", "dog"], hard: ["tram", "doner", "tram"] },
  { soft: ["barrier", "melons", "banner"], hard: ["taxi", "taxi", "dolmus"] },
  { soft: ["tea", "dog", "laundry"], hard: ["scooter", "cart", "doner"] },
];

export type Obstacle = { id: number; kind: ObstacleKind; track: number; z: number };
export type Pickup = { id: number; kind: ItemKind; track: number; z: number };
export type Bowl = { id: number; track: number; z: number; y: number };
export type LaneMap = { obstacles: Obstacle[]; pickups: Pickup[]; bowls: Bowl[] };

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One lane's whole street. There is always a way through every row. */
export function buildLane(seed: number, lane: number): LaneMap {
  const rand = rng(seed * 31 + lane * 7919 + 17);
  const pick = <T,>(list: readonly T[]) => list[Math.floor(rand() * list.length)];
  const kit = LANE_KIT[lane];
  const map: LaneMap = { obstacles: [], pickups: [], bowls: [] };
  let id = 0;
  let row = 0;
  let d = 50;

  while (d < TRACK_END) {
    const pace = paceAtDist(d);
    const hard = Math.min(1, d / 1200);
    const order = [0, 1, 2].sort(() => rand() - 0.5);
    const roll = rand();
    const blocked = roll < 0.45 - 0.33 * hard ? 1 : roll < 0.9 - 0.35 * hard ? 2 : 3;

    let longest = 0;
    let way = order[2];
    let wayKind: ObstacleKind | null = null;
    for (let i = 0; i < blocked; i += 1) {
      // With all three tracks shut, the last one is something you can clear.
      const soft = blocked === 3 && i === 2 ? true : rand() < 0.42;
      const kind = pick(soft ? kit.soft : kit.hard);
      if (blocked === 3 && i === 2) wayKind = kind;
      map.obstacles.push({ id: id++, kind, track: order[i], z: d });
      longest = Math.max(longest, OBSTACLES[kind].len);
    }
    if (blocked < 3) way = pick(order.slice(blocked));

    // A line of biryani bowls, pointing at the way through.
    if (rand() < 0.55) {
      const hop = wayKind && OBSTACLES[wayKind].type === "low";
      for (let i = 0; i < 5; i += 1) {
        const z = hop ? d - 4 + i * 2.2 : d - 9 + i * 2;
        map.bowls.push({ id: id++, track: way, z, y: hop ? 0.6 + Math.sin(((i + 0.5) / 5) * Math.PI) * 1.2 : 0.6 });
      }
    }

    const gap = pace * (1.3 - 0.45 * hard);
    row += 1;

    // Something to grab, or to avoid, between rows.
    if (row % 2 === 0) {
      const spot = [0, 1, 2].sort(() => rand() - 0.5);
      const z = d + longest + gap * 0.5;
      const kind = rand() < 0.62 ? pick(THROWS) : pick(GOODS);
      map.pickups.push({ id: id++, kind, track: spot[0], z });
      if (rand() < 0.6) map.pickups.push({ id: id++, kind: pick(BADS), track: spot[1], z });
    }
    d += gap + longest;
  }
  // A row's bowls can start before the last row's end; everything is read in order.
  map.bowls.sort((a, b) => a.z - b.z);
  return map;
}

/**
 * Where an obstacle is while its runner is at `dist`. Traffic closes in over
 * the last stretch and always meets the runner at its own z, so a taxi is in
 * the same place on every phone without anyone sending it.
 */
export function obstacleZ(o: Obstacle, dist: number): number {
  if (!OBSTACLES[o.kind].moves) return o.z;
  return o.z + Math.min(13, Math.max(0, (o.z - dist) * 0.5));
}
