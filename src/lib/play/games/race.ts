import "server-only";
import { loadFriends, personFor, pickAsks, type Ask } from "../friends";
import { CAST, isCast } from "../race/cast";
import { FINISH } from "../race/sim";
import { SAME_LOOK, type Lines, type Placed, type RaceView } from "../types";
import { check, fail, savePlayer, saveRoom, type Ctx } from "../server";
import { randomInt, shuffle } from "../util";

/*
 * Biryani Run.
 *
 * The running happens on the phones: each one steers its own runner down the
 * same seeded street and tells the others where it is over a broadcast
 * channel. The server keeps the three things that must not be argued about:
 * the seed and the starting gun, who is out and in what order, and who won:
 * the first to reach the biryani, or the last one not arrested.
 *
 * Exits live in play_guesses, one row each, so two people falling in the same
 * second never overwrite one another.
 */

/** From pressing start to the gun: time to load the street and count down. */
const LEAD_MS = 7000;
/** How long a silent phone gets to say "still here" before it is out. */
const GRACE_MS = 13000;
/** The watchman has arrested all but one long before this. */
const LONGEST_MS = 15 * 60 * 1000;
/** Nobody gets there sooner than this, turbo and all. */
const SOONEST_MS = 75 * 1000;

type Racer = { id: string; name: string; color: number; look: string; lines?: Lines };
type State = {
  seed: number;
  startAt: number;
  lanes: Racer[];
  /** What the bekci can ask about the people here. */
  asks: Ask[];
  /** Set once, when it ends: first place first. */
  order: Placed[];
};

function state(ctx: Ctx): State {
  const s = ctx.room.state as Partial<State>;
  return { seed: s.seed ?? 1, startAt: s.startAt ?? 0, lanes: s.lanes ?? [], asks: s.asks ?? [], order: s.order ?? [] };
}

type Mark = { t: "out"; dist: number } | { t: "missing" } | { t: "here" };

export async function marks(ctx: Ctx) {
  const rows = (check(
    await ctx.db
      .from("play_guesses")
      .select("player_id,guess,created_at")
      .eq("room_id", ctx.room.id)
      .eq("round", ctx.room.round)
      .order("created_at", { ascending: true }),
  ) ?? []) as { player_id: string; guess: string; created_at: string }[];

  const outs = new Map<string, number>();
  const missing = new Map<string, number>();
  for (const row of rows) {
    try {
      const m = JSON.parse(row.guess) as Mark;
      if (m.t === "out" && !outs.has(row.player_id)) outs.set(row.player_id, Number(m.dist) || 0);
      if (m.t === "missing" && !missing.has(row.player_id)) missing.set(row.player_id, Date.parse(row.created_at));
      if (m.t === "here") missing.delete(row.player_id);
    } catch {
      // ignore a garbled row
    }
  }
  for (const id of outs.keys()) missing.delete(id);
  return { outs, missing };
}

export async function mark(ctx: Ctx, playerId: string, m: Mark) {
  check(
    await ctx.db.from("play_guesses").insert({
      room_id: ctx.room.id,
      player_id: playerId,
      round: ctx.room.round,
      guess: JSON.stringify(m),
      correct: false,
    }),
  );
}

export async function start(ctx: Ctx) {
  if (ctx.players.length < 2) fail("need-2");
  // Whoever has not picked gets one of the ones nobody wants.
  const taken = new Set(ctx.players.map((p) => p.assigned).filter(Boolean));
  const spare = shuffle(CAST.filter((c) => !taken.has(c.id)));
  const friends = await loadFriends(ctx.db);
  const lanes = shuffle(ctx.players).map((p) => {
    const person = friends ? personFor(friends, p.name) : undefined;
    return {
      id: p.id, name: person?.nick ?? p.name, color: p.color,
      look: p.assigned && isCast(p.assigned) ? p.assigned : (spare.pop() ?? CAST[0]).id,
      lines: person?.lines,
    };
  });
  const asks = friends ? pickAsks(friends, ctx.players) : [];
  const s: State = { seed: randomInt(2 ** 31), startAt: Date.now() + LEAD_MS, lanes, asks, order: [] };
  // Scores are races won, and they stay for as long as the room sits together.
  await saveRoom(ctx, { phase: "race", round: ctx.room.round + 1, state: s, turn_player_id: null });
}

/** Picking a character, before a race or between two. Two people can be the same one. */
export async function pick(ctx: Ctx, look: string) {
  if (["race", "fight"].includes(ctx.room.phase)) fail("started");
  if (!isCast(look)) fail("look");
  if (ctx.players.filter((p) => p.id !== ctx.me.id && p.assigned === look).length >= SAME_LOOK) fail("taken");
  await savePlayer(ctx, ctx.me.id, { assigned: look });
}

/** A race everybody walked away from. The next person in should not be locked out by it. */
export function abandoned(room: { phase: string; state: Record<string, unknown> }): boolean {
  return room.phase === "race" && Date.now() - Number(room.state.startAt ?? 0) > LONGEST_MS;
}

/** Ends the race when one is left, or somebody has made it. Only the first caller gets through. */
async function settle(ctx: Ctx, made?: { id: string; dists: Record<string, unknown> }) {
  if (ctx.room.phase !== "race") return;
  const s = state(ctx);
  const { outs } = await marks(ctx);
  const here = new Set(ctx.players.map((p) => p.id));
  const standing = s.lanes.filter((l) => here.has(l.id) && !outs.has(l.id));
  if (made ? !standing.some((l) => l.id === made.id) : standing.length > 1) return;

  // Everyone fell at once: the last to fall wins. Whoever walked out does not, however late.
  const all: Placed[] = [...outs].map(([id, dist]) => ({ id, dist })).reverse();
  const fallen = [...all.filter((o) => here.has(o.id)), ...all.filter((o) => !here.has(o.id))];
  const far = (id: string) => Math.max(0, Math.min(FINISH - 1, Math.round(Number(made?.dists[id]) || 0)));
  const up: Placed[] = made
    ? [{ id: made.id, dist: FINISH, how: "made" }, ...standing.filter((l) => l.id !== made.id).map((l) => ({ id: l.id, dist: far(l.id), how: "short" as const })).sort((a, b) => b.dist - a.dist)]
    : standing.map((l) => ({ id: l.id, dist: 0 }));
  const order = [...up, ...fallen];

  const claimed = check(
    await ctx.db
      .from("play_rooms")
      .update({ phase: "done", state: { ...s, order }, updated_at: new Date().toISOString() })
      .eq("id", ctx.room.id)
      .eq("phase", "race")
      .eq("round", ctx.room.round)
      .select("id"),
  ) as { id: string }[];
  if (!claimed?.length) return;
  ctx.room.phase = "done";
  ctx.room.state = { ...s, order };

  const winner = ctx.players.find((p) => p.id === order[0]?.id);
  if (winner) await savePlayer(ctx, winner.id, { score: winner.score + 1 });
}

export async function act(ctx: Ctx, op: string, body: Record<string, unknown>) {
  if (op !== "out" && op !== "missing" && op !== "here" && op !== "made") fail("op");
  // Late news about a race that is already over is not an error.
  if (ctx.room.phase !== "race" || Number(body.round) !== ctx.room.round) return;
  const s = state(ctx);
  const racing = (id: string) => s.lanes.some((l) => l.id === id);
  if (Date.now() < s.startAt) fail("phase");
  const { outs, missing } = await marks(ctx);

  if (op === "out") {
    if (!racing(ctx.me.id)) fail("phase");
    const dist = Math.max(0, Math.min(99999, Math.round(Number(body.dist) || 0)));
    if (!outs.has(ctx.me.id)) await mark(ctx, ctx.me.id, { t: "out", dist });
    return settle(ctx);
  }

  if (op === "made") {
    if (!racing(ctx.me.id) || outs.has(ctx.me.id) || Date.now() - s.startAt < SOONEST_MS) fail("phase");
    return settle(ctx, { id: ctx.me.id, dists: body.dists && typeof body.dists === "object" ? (body.dists as Record<string, unknown>) : {} });
  }

  if (op === "here") {
    if (missing.has(ctx.me.id)) await mark(ctx, ctx.me.id, { t: "here" });
    return;
  }

  // Someone's phone has gone quiet. It gets a chance to answer first.
  const target = String(body.playerId ?? "");
  if (target === ctx.me.id || !racing(target) || outs.has(target) || !ctx.players.some((p) => p.id === target)) return;
  const since = missing.get(target);
  if (!since) return mark(ctx, target, { t: "missing" });
  if (Date.now() - since < GRACE_MS) return;
  await mark(ctx, target, { t: "out", dist: Math.max(0, Math.round(Number(body.dist) || 0)) });
  return settle(ctx);
}

export async function left(ctx: Ctx) {
  await settle(ctx);
}

export async function view(ctx: Ctx): Promise<RaceView> {
  const s = state(ctx);
  const live = ctx.room.phase === "race";
  const { outs, missing } = live ? await marks(ctx) : { outs: new Map<string, number>(), missing: new Map<string, number>() };
  // Someone who walked out is off the street at once, for everybody.
  if (live) for (const l of s.lanes) if (!outs.has(l.id) && !ctx.players.some((p) => p.id === l.id)) outs.set(l.id, 0);
  return {
    phase: live ? "race" : "done",
    round: ctx.room.round,
    seed: s.seed,
    startAt: s.startAt,
    lanes: s.lanes,
    asks: s.asks.filter((a) => !a.about?.includes(ctx.me.id)).map(({ q, right, wrong, note }) => ({ q, right, wrong, note })),
    outs: [...outs].map(([id, dist]) => ({ id, dist })),
    asked: missing.has(ctx.me.id),
    order: s.order,
  };
}
