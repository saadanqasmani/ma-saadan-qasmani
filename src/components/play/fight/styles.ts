import type { AttackId } from "@/lib/play/fight/rules";
import type { Parts } from "../race/moves";

/*
 * Everybody has trained in something else. The recordings do the legs, the
 * hips and the weight; what makes it theirs is which ones, which side leads,
 * and where the hands go in between (those come from poses.ts wherever a part
 * is turned down here).
 */

/** A recording, or several in quick succession. `p1` and `kick` have to be the left hand and foot, `p2` and `kick2` the right: see LANDS. */
export type Blow = { clip: string; flip?: boolean; then?: [string, boolean?][]; parts?: Parts };
export type School = {
  stance: { clip: string; flip?: boolean; pace?: number; parts?: Parts };
  /** Across the stage when they are called, and in the middle of a fight. */
  walk: string;
  step: string;
  /** Between rounds, and with a trophy. */
  win?: { clip: string; pace?: number; parts?: Parts };
  blows: Partial<Record<AttackId, Blow>>;
};

const LOW: Blow = { clip: "low" };
// Standing up straight, or their foreheads meet first.
const KNEE: Blow = { clip: "knee", parts: { trunk: 0.2, armL: 0.5, armR: 0.5 } };
const HANDS: Parts = { armL: 0, armR: 0 };

export const SCHOOLS: Record<string, School> = {
  // Mixed martial arts: boxes, kicks the legs, then takes them down.
  saddy: {
    stance: { clip: "g_brawl", pace: 0.7 }, walk: "easy", step: "jog", win: { clip: "teach" },
    blows: { p1: { clip: "jab" }, p2: { clip: "straight" }, p3: { clip: "round" }, kick: { clip: "push", flip: true }, kick2: { clip: "mid" }, low: LOW, upper: { clip: "upcut" }, sig: { clip: "lunge", parts: { armL: 0.2, armR: 0.2 } } },
  },
  // The street: wide, heavy, nothing held back.
  pleeboo: {
    stance: { clip: "g_brawl", flip: true, pace: 0.5 }, walk: "macho", step: "walk", win: { clip: "happy" },
    blows: { p1: { clip: "lhook" }, p2: { clip: "hay" }, p3: { clip: "slam" }, kick: { clip: "push", flip: true }, kick2: KNEE, low: LOW, upper: { clip: "dig" } },
  },
  // Brazilian jiu-jitsu: low, hands open, waiting for a sleeve.
  jakho: {
    stance: { clip: "g_side", flip: true, pace: 0.5, parts: { ...HANDS, trunk: 0.3, legs: 0.42 } }, walk: "cool", step: "jog", win: { clip: "w_strong" },
    blows: { p1: { clip: "jab2" }, p2: { clip: "cross2" }, p3: KNEE, kick: { clip: "low" }, kick2: { clip: "push" }, low: LOW, upper: { clip: "upcut", flip: true }, sig: { clip: "lunge", parts: { armL: 0.2, armR: 0.2 } } },
  },
  // Karate, by the book, in a very good coat.
  lilichka: {
    stance: { clip: "g_karate", pace: 0.8, parts: { legs: 0.65, trunk: 0.7 } }, walk: "grace", step: "jog", win: { clip: "w_grace" },
    blows: { p1: { clip: "gyaku" }, p2: { clip: "lunge" }, p3: { clip: "side" }, kick: { clip: "snap", flip: true }, kick2: { clip: "round" }, low: LOW, upper: { clip: "upcut", flip: true }, sig: { clip: "high" } },
  },
  // A catfight: claws out.
  aasiya: {
    stance: { clip: "g_up", pace: 0.4, parts: HANDS }, walk: "stern", step: "jog", win: { clip: "w_grace" },
    blows: { p1: { clip: "swat", flip: true }, p2: { clip: "swat" }, p3: { clip: "claw" }, kick: { clip: "push", flip: true }, kick2: { clip: "snap" }, low: LOW, upper: { clip: "upcut" }, sig: { clip: "claw", then: [["claw", true], ["swat"], ["swat", true], ["claw"]] } },
  },
  // Boxing, plus whatever her feet feel like.
  nada: {
    stance: { clip: "g_box", pace: 1.3 }, walk: "bouncy", step: "jog", win: { clip: "happy", pace: 1.4 },
    blows: { p1: { clip: "jab" }, p2: { clip: "cross" }, p3: { clip: "lhook" }, kick: { clip: "push", flip: true }, kick2: { clip: "mid" }, low: LOW, upper: { clip: "dig" }, sig: { clip: "jab", then: [["cross"], ["lhook"], ["cross"], ["upcut"]] } },
  },
  // Kickboxing, with legs that arrive from the next district.
  moses: {
    stance: { clip: "g_kick", pace: 0.8 }, walk: "swag", step: "jog", win: { clip: "laugh" },
    blows: { p1: { clip: "jab" }, p2: { clip: "cross" }, p3: KNEE, kick: { clip: "teep", flip: true }, kick2: { clip: "round" }, low: LOW, upper: { clip: "upcut" }, sig: { clip: "high" } },
  },
  // Wing chun: narrow, upright, all on the centre line.
  assel: {
    stance: { clip: "g_up", flip: true, pace: 0.5, parts: HANDS }, walk: "joy", step: "jog", win: { clip: "w_grace" },
    blows: { p1: { clip: "chainL" }, p2: { clip: "chainR" }, p3: { clip: "knife" }, kick: { clip: "low" }, kick2: { clip: "push" }, low: LOW, upper: { clip: "upcut", flip: true }, sig: { clip: "chainL", then: [["chainR"], ["chainL"], ["chainR"], ["chainL"], ["chainR"]] } },
  },
  // Professional wrestling, chops and all.
  time: {
    stance: { clip: "g_side", pace: 0.4, parts: { ...HANDS, trunk: 0.25, legs: 0.42 } }, walk: "lavish", step: "jog", win: { clip: "flex" },
    blows: { p1: { clip: "swat", flip: true }, p2: { clip: "chop" }, p3: { clip: "slam" }, kick: { clip: "front", flip: true }, kick2: { clip: "face" }, low: LOW, upper: { clip: "upcut" }, sig: { clip: "lunge", parts: { armL: 0.2, armR: 0.2 } } },
  },
  // Guerrilla warfare: stays low, hits, and is somewhere else.
  mujahid: {
    stance: { clip: "g_side", pace: 0.6, parts: { trunk: 0.35, armL: 0.4, armR: 0.4, legs: 0.45 } }, walk: "sad", step: "jog", win: { clip: "w_easy" },
    blows: { p1: { clip: "claw", flip: true }, p2: { clip: "straight" }, p3: KNEE, kick: { clip: "low" }, kick2: { clip: "front" }, low: LOW, upper: { clip: "dig" }, sig: { clip: "lunge" } },
  },
  // Muay Thai: eight limbs, hands high, and the front foot never quite still.
  basim: {
    stance: { clip: "g_kick", pace: 1, parts: HANDS }, walk: "swag", step: "jog", win: { clip: "happy", pace: 0.9 },
    blows: { p1: { clip: "jab2" }, p2: { clip: "cross" }, kick: { clip: "teep", flip: true }, kick2: { clip: "round" }, low: LOW, upper: KNEE },
  },
};
// Learned everything she knows from watching her friend.
SCHOOLS.hafsa = SCHOOLS.aasiya;
export const schoolOf = (id: string): School => SCHOOLS[id] ?? SCHOOLS.saddy;

/** Who keeps their hands open: grapplers, scratchers and anybody who chops. */
export const OPEN = new Set(["jakho", "aasiya", "time", "assel", "hafsa"]);
