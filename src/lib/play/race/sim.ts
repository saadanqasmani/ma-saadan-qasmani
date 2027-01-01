/*
 * Biryani Run: the rules of the road.
 *
 * Pure functions and a seeded generator, shared by every phone. Given the
 * race's seed and how many are running, every phone builds exactly the same
 * street, so nobody has to send obstacles over the wire. Distances are in metres,
 * times in seconds since the starting gun.
 */

/** One road for everybody, this far from one track to the next. */
export const TRACK = 2.05;
/** The more who run, the wider the road. */
export const tracksFor = (racers: number) => Math.max(5, Math.min(12, racers + 2));
/** Track 0 is the leftmost. */
export const xOf = (track: number, tracks: number) => (track - (tracks - 1) / 2) * TRACK;
/** Where each one waits for the gun, spread across the road. */
export const startTrack = (seat: number, racers: number) => Math.round(((seat + 0.5) * tracksFor(racers)) / racers - 0.5);
export const HEARTS = 3;
export const PLATES_FOR_TREAT = 30;

/** Where the biryani is. About three minutes away, for somebody who never falls. First one there wins. */
export const FINISH = 4000;

/** The road runs through one quarter after another, a gate between each. */
export const DISTRICT = 208;
export const QUARTERS = [
  { name: "İstiklal", tint: 0xc9b8c9 },
  { name: "Kapalıçarşı", tint: 0xd8b48c },
  { name: "Karaköy", tint: 0x9fb4cf },
  { name: "Balat", tint: 0xd9a79c },
  { name: "Taksim", tint: 0xb9bdb0 },
] as const;
export const quarterAt = (z: number) => Math.max(0, Math.floor(z / DISTRICT)) % QUARTERS.length;

/* --- items --------------------------------------------------------------- */

export type ItemId =
  | "beer" | "smoke" | "elaichi" | "raita" // held, then thrown
  | "chili" | "nazar" // good, at once
  | "pickle" | "brownie" | "soap"; // bad, at once

export type ItemKind = "throw" | "good" | "bad";

export const ITEMS: Record<ItemId, { name: string; kind: ItemKind; does: string; dodge?: boolean }> = {
  beer: { name: "Cold beer", kind: "throw", does: "They stop and drink it. Dodgeable.", dodge: true },
  smoke: { name: "The joint", kind: "throw", does: "Blow the smoke over. Their street melts." },
  elaichi: { name: "Elaichi", kind: "throw", does: "One bite and left is right. Dodgeable.", dodge: true },
  raita: { name: "Raita", kind: "throw", does: "Splat. All over their screen." },
  chili: { name: "Mirchi", kind: "good", does: "Turbo. You smash through anything." },
  nazar: { name: "Nazar", kind: "good", does: "Shield. Blocks the next bad thing." },
  pickle: { name: "Pickle juice", kind: "bad", does: "Cramps. You slow right down." },
  brownie: { name: "Space brownie", kind: "bad", does: "Now you're the one who's high." },
  soap: { name: "Hamam soap", kind: "bad", does: "You slip and slide." },
};

export const THROWABLE: ItemId[] = ["beer", "smoke", "elaichi", "raita"];

export const DUR = {
  drink: 3,
  drinkMin: 2,
  trip: 7,
  brownie: 5,
  reverse: 5,
  raita: 4.5,
  boost: 2.6,
  slow: 3.2,
  slip: 1,
  stumble: 0.9,
  flight: 1.35,
  slide: 0.62,
  spin: 0.42,
} as const;

/* --- speed ---------------------------------------------------------------- */

const V0 = 15;
const V1 = 31;
const TAU = 120;

export function speedAt(t: number): number {
  return t <= 0 ? V0 : V1 - (V1 - V0) * Math.exp(-t / TAU);
}

/** How far the reference runner has got by time t. */
export function distAt(t: number): number {
  return t <= 0 ? V0 * t : V1 * t - (V1 - V0) * TAU * (1 - Math.exp(-t / TAU));
}

/** You run slightly faster than the reference, so mistakes heal slowly. */
export const RUNNER = 1.03;

/** The inverse of distAt, for putting someone back a given distance behind. */
export function timeAt(d: number): number {
  if (d <= 0) return d / V0;
  let t = d / V1;
  for (let i = 0; i < 12; i += 1) t -= (distAt(t) - d) / speedAt(t);
  return t;
}

/**
 * The bekci, Istanbul's night watchman. He runs so many seconds behind the
 * reference runner, and after two minutes he starts to gain. Nobody
 * outruns him for ever, so a race ends even if nobody gets to the biryani.
 *
 * `bail` is the head start a runner has earned by answering him correctly.
 */
export function watchmanAt(t: number, bail: number): number {
  let lag = 6.5;
  if (t > 120) lag -= (Math.min(t, 220) - 120) * 0.03;
  if (t > 220) lag -= (t - 220) * 0.14;
  return distAt(t - lag - bail);
}

/** The bail that puts him `gap` seconds behind a runner standing at d. */
export function bailFor(t: number, d: number, gap: number): number {
  const lagNow = t - timeAt(watchmanAt(t, 0));
  return t - lagNow - timeAt(d - gap * speedAt(t));
}

/** Each time he catches you he lets you go with less, and asks faster. */
export const headStart = (caught: number) => Math.max(2.4, 6.2 - caught * 0.6);
export const thinkTime = (caught: number) => Math.max(4, 9 - caught);

/* --- the street ------------------------------------------------------------ */

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type EntKind = "jump" | "slide" | "block" | "crate" | "gas" | "plate" | "pick" | "pad";

export type Ent = {
  id: number;
  kind: EntKind;
  /** Which of the five looks this obstacle wears. */
  look: number;
  /** From the left, counting from 0. */
  track: number;
  z: number;
  /** Half its depth. */
  half: number;
  y: number;
  item?: ItemId;
  /** Oncoming traffic: closes in as the pack approaches, and pulls up at z. */
  drive?: number;
};

const BLOCK_HALF = [5.2, 1.3, 1.5, 1.2, 2.0];

const PICKS: [ItemId, number][] = [
  ["beer", 20],
  ["smoke", 16],
  ["elaichi", 13],
  ["raita", 13],
  ["chili", 12],
  ["nazar", 10],
  ["pickle", 11],
  ["brownie", 9],
  ["soap", 11],
];

function weighted(r: number, table: [ItemId, number][]): ItemId {
  let left = r * table.reduce((n, [, w]) => n + w, 0);
  for (const [id, w] of table) {
    left -= w;
    if (left < 0) return id;
  }
  return table[0][0];
}

/** What falls out of a smashed crate: always something good. */
export function crateLoot(seed: number, ent: Ent): ItemId {
  const r = rng(seed ^ Math.imul(ent.id + 7, 2654435761))();
  return weighted(r, PICKS.filter(([id]) => ITEMS[id].kind !== "bad"));
}

export class Street {
  ents: Ent[] = [];
  private r: () => number;
  private t = 2.6;
  private row = 0;
  private id = 0;
  private first = 0;

  constructor(readonly seed: number, readonly tracks: number) {
    this.r = rng(seed ^ 0x9e3779b1);
  }

  private push(e: Omit<Ent, "id">) {
    // Nothing in the way of the last few strides, and nothing after them.
    if (e.z + e.half > FINISH - 22) return;
    this.ents.push({ ...e, id: this.id++ });
  }

  /** Builds the street out to `dist`. Always in the same order, so always the same. */
  ensure(dist: number) {
    while (distAt(this.t) < dist) this.addRow();
  }

  /** Everything between two distances. `from` may only move forward by habit, not by rule. */
  window(from: number, to: number): Ent[] {
    this.ensure(to + 40);
    while (this.first > 0 && this.ents[this.first - 1].z > from - 20) this.first -= 1;
    while (this.first < this.ents.length && this.ents[this.first].z < from - 20) this.first += 1;
    const out: Ent[] = [];
    for (let i = this.first; i < this.ents.length; i += 1) {
      const e = this.ents[i];
      if (e.z > to + 20) break;
      if (e.z + e.half >= from && e.z - e.half <= to) out.push(e);
    }
    return out;
  }

  private look(z: number): number {
    // Mostly this quarter's own signature, sometimes a neighbour's.
    return this.r() < 0.68 ? quarterAt(z) : Math.floor(this.r() * 5);
  }

  private addRow() {
    const r = this.r;
    const hard = Math.min(1, this.t / 220);
    const z = distAt(this.t);
    const v = speedAt(this.t);
    this.row += 1;

    const T = this.tracks;
    const cells: (EntKind | null)[] = Array(T).fill(null);
    const low = () => (r() < 0.55 ? "jump" : "slide") as EntKind;

    // The road is dealt out in stretches of about three tracks, each its own puzzle.
    for (let at = 0; at < T; ) {
      const left = T - at;
      const n = left === 4 ? 2 : left === 5 ? (r() < 0.5 ? 2 : 3) : Math.min(3, left);
      const pick = () => at + Math.floor(r() * n);
      // Plenty of it is simply open road, to run down and enjoy.
      if (r() < 0.32 - hard * 0.15) { at += n; continue; }
      const roll = r();
      if (roll < 0.17) {
        // Crates, and sometimes a gas bottle hiding among them.
        const many = 1 + Math.floor(r() * n);
        const start = Math.floor(r() * n);
        for (let i = 0; i < many; i += 1) cells[at + ((start + i) % n)] = "crate";
        if (r() < 0.3 + hard * 0.35) cells[pick()] = "gas";
      } else if (roll < 0.17 + 0.55 * (1 - hard * 0.5)) {
        cells[pick()] = r() < 0.45 ? "block" : low();
      } else if (roll < 0.93) {
        const free = pick();
        for (let i = at; i < at + n; i += 1) if (i !== free) cells[i] = r() < 0.55 ? "block" : low();
        if (r() < 0.1 + hard * 0.3) cells[free] = low();
      } else {
        // A wall: no free track, but always one you can get over or under.
        const way = pick();
        for (let i = at; i < at + n; i += 1) cells[i] = i !== way && r() < 0.5 ? "block" : low();
      }
      at += n;
    }
    // Wherever you stand, a way through is never more than one track away.
    for (let i = 0; i < T; i += 1) {
      const shut = (k: number) => k < 0 || k >= T || cells[k] === "block";
      if (shut(i - 1) && shut(i) && shut(i + 1)) cells[i] = low();
    }

    let longest = 1;
    for (let i = 0; i < T; i += 1) {
      const kind = cells[i];
      if (!kind) continue;
      const look = this.look(z);
      const half = kind === "block" ? BLOCK_HALF[look] : kind === "crate" ? 0.65 : 0.45;
      const drive = kind === "block" && look === 4 ? 0.45 : undefined;
      // Long things grow backwards from the row, so the row's reaction time holds.
      this.push({ kind, look, track: i, z: z + half - 0.4, half, y: 0, drive });
      longest = Math.max(longest, half * 2);
    }

    const gap = 1.7 - 0.5 * hard + r() * 0.3;
    const end = z + longest;
    const room = gap * v;
    const mid = end + room * 0.5;

    // Treats, enough for a crowd: about one set for every three or four tracks.
    const shares = Math.max(1, Math.round(T / 3.5));
    for (let k = 0; k < shares; k += 1) {
      const from = Math.floor((k * T) / shares);
      const to = Math.floor(((k + 1) * T) / shares);
      const own = Array.from({ length: to - from }, (_, i) => from + i);
      const open = own.filter((i) => cells[i] !== "block");
      const track = open.length ? open[Math.floor(r() * open.length)] : from;
      const turn = this.row + k * 2;
      if (turn % 3 === 0) {
        const at = own[Math.floor(r() * own.length)];
        this.push({ kind: "pick", look: 0, track: at, z: mid, half: 0.6, y: 0, item: weighted(r(), PICKS) });
        // A choice: two things side by side, one of them maybe not so nice.
        if (r() < 0.45) this.push({ kind: "pick", look: 0, track: at + 1 < to ? at + 1 : at - 1, z: mid, half: 0.6, y: 0, item: weighted(r(), PICKS) });
      } else if (turn % 7 === 4) {
        this.push({ kind: "pad", look: 0, track, z: mid, half: 1.3, y: 0 });
      } else if (r() < 0.62) {
        for (let i = 0; i < 7; i += 1) this.push({ kind: "plate", look: 0, track, z: end + room * 0.14 + i * room * 0.11, half: 0.4, y: 0 });
      }
    }
    // Kept in order of z, which window() relies on.
    this.ents.sort((a, b) => a.z - b.z || a.id - b.id);
    this.t += gap + longest / v;
  }
}

/** Where a thing stands at time t. The same for everyone, or friends would be seen running through trams. */
export function entZ(e: Ent, t: number): number {
  if (!e.drive) return e.z;
  return e.z + Math.max(0, e.z - e.half - distAt(t)) * e.drive;
}
