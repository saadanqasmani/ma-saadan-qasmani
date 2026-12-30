import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { RunView } from "../types";
import { LANE_ORDER, potAt } from "../run";
import { bySeat, check, fail, saveRoom, savePlayer, type Ctx, type PlayerRow, type RoomRow } from "../server";
import { randomInt } from "../util";

/*
 * Biryani Run.
 *
 * The race itself happens on the phones: each one runs its own runner and
 * tells the others over a broadcast channel. The server only holds what must
 * not be argued about: the seed, the starting gun, who is out and in what
 * order, and who was last standing.
 *
 * Columns borrowed from the shared player row while a race is on:
 *   written       when this phone was last heard from
 *   round_points  metres run
 *   finished_at   when they were cooked
 *   score         races won in this room
 */

/** Time for every phone to build the street before the gun goes. */
const LEAD_MS = 8000;
/** A phone this quiet has been locked, dropped or put away. */
const SILENT_MS = 15000;
/** After this long without a word, the host's crown goes to someone who is here. */
const HOST_MS = 30000;
/** And when nobody at all has spoken for this long, the race was abandoned. */
const EMPTY_MS = 45000;
/** Metres past a runner the pot may be before the server calls it. */
const POT_GRACE = 60;

type State = { seed: number; startAt: number; lanes: Record<string, number>; winner: string | null };

function state(ctx: Ctx): State {
  const s = ctx.room.state as Partial<State>;
  return { seed: s.seed ?? 1, startAt: s.startAt ?? 0, lanes: s.lanes ?? {}, winner: s.winner ?? null };
}

export async function start(ctx: Ctx) {
  const startAt = Date.now() + LEAD_MS;
  const lanes: Record<string, number> = {};
  bySeat(ctx.players).forEach((p, i) => {
    lanes[p.id] = LANE_ORDER[i % LANE_ORDER.length];
  });
  await Promise.all(
    ctx.players.map((p) =>
      savePlayer(ctx, p.id, { finished_at: null, round_points: 0, written: new Date(startAt).toISOString() }),
    ),
  );
  const s: State = { seed: 1 + randomInt(1_000_000), startAt, lanes, winner: null };
  await saveRoom(ctx, { phase: "racing", round: ctx.room.round + 1, state: s });
}

async function reload(ctx: Ctx) {
  ctx.players = check(
    await ctx.db.from("play_players").select("*").eq("room_id", ctx.room.id).order("joined_at", { ascending: true }),
  ) as PlayerRow[];
}

/** Ends the race once one runner is left (or none, when practising alone). */
async function finish(ctx: Ctx) {
  if (ctx.room.phase !== "racing") return;
  await reload(ctx);
  const s = state(ctx);
  const racers = ctx.players.filter((p) => p.id in s.lanes);
  const alive = racers.filter((p) => !p.finished_at);
  const solo = Object.keys(s.lanes).length < 2;
  if (alive.length > (solo ? 0 : 1)) return;

  // Two phones can report the end in the same instant; the first one keeps it.
  const last = [...racers].sort((a, b) => (b.finished_at ?? "").localeCompare(a.finished_at ?? ""))[0];
  const winner = solo ? null : (alive[0] ?? last ?? null);
  const next: State = { ...s, winner: winner?.id ?? null };
  const claimed = check(
    await ctx.db
      .from("play_rooms")
      .update({ phase: "done", state: next, updated_at: new Date().toISOString() })
      .eq("id", ctx.room.id)
      .eq("phase", "racing")
      .eq("round", ctx.room.round)
      .select("id"),
  ) as { id: string }[];
  ctx.room.phase = "done";
  ctx.room.state = next;
  if (claimed?.length && winner) await savePlayer(ctx, winner.id, { score: winner.score + 1 });
}

async function knockOut(ctx: Ctx, id: string, metres?: number) {
  check(
    await ctx.db
      .from("play_players")
      .update({ finished_at: new Date().toISOString(), ...(metres === undefined ? {} : { round_points: metres }) })
      .eq("id", id)
      .is("finished_at", null),
  );
}

const metresOf = (raw: unknown) => {
  const n = Math.round(Number(raw));
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), 9999) : 0;
};

const heard = (p: PlayerRow, s: State) => new Date(p.written ?? s.startAt).getTime();

/**
 * Everyone shut the tab halfway through. Without this the race would sit
 * there unfinished, and nobody new could get in until the room went stale.
 */
export async function reclaim(client: SupabaseClient, room: RoomRow, players: PlayerRow[]): Promise<PlayerRow[]> {
  if (room.phase === "lobby") return players;
  const startAt = (room.state as Partial<State>).startAt ?? 0;
  const latest = Math.max(startAt, ...players.map((p) => new Date(p.written ?? p.joined_at).getTime()));
  if (Date.now() - latest < EMPTY_MS) return players;
  check(await client.from("play_players").delete().eq("room_id", room.id));
  const clean = { phase: "lobby", state: {}, host_id: null };
  check(await client.from("play_rooms").update(clean).eq("id", room.id));
  Object.assign(room, clean);
  return [];
}

/** Returns true when the other phones should be told something changed. */
export async function act(ctx: Ctx, op: string, body: Record<string, unknown>): Promise<boolean> {
  if (op !== "beat" && op !== "out") fail("op");
  // A late message from the race before this one.
  if (Number(body.race) !== ctx.room.round) return false;

  const s = state(ctx);
  const now = Date.now();
  const metres = metresOf(body.metres);
  const running = ctx.me.id in s.lanes && !ctx.me.finished_at && ctx.room.phase === "racing";

  if (op === "out") {
    if (!running || now < s.startAt) return false;
    await knockOut(ctx, ctx.me.id, metres);
    await finish(ctx);
    return true;
  }

  // Before the gun, "last heard" is already set to the gun itself.
  const written = new Date(Math.max(now, s.startAt)).toISOString();
  await savePlayer(ctx, ctx.me.id, running ? { written, round_points: metres } : { written });

  let news = false;
  const host = ctx.players.find((p) => p.id === ctx.room.host_id);
  if (host && host.id !== ctx.me.id && now - heard(host, s) > HOST_MS) {
    await saveRoom(ctx, { host_id: ctx.me.id });
    news = true;
  }
  if (ctx.room.phase !== "racing") return news;

  const pot = potAt((now - s.startAt) / 1000);
  const lost = ctx.players.filter((p) => {
    if (p.finished_at || !(p.id in s.lanes) || now < s.startAt + 5000) return false;
    const silent = now - heard(p, s) > SILENT_MS;
    // Only a fresh report can say the pot has gone by.
    const passed = p.id === ctx.me.id && pot > metres + POT_GRACE;
    return silent || passed;
  });
  if (!lost.length) return news;
  for (const p of lost) await knockOut(ctx, p.id);
  await finish(ctx);
  return true;
}

export async function left(ctx: Ctx) {
  await finish(ctx);
}

export function view(ctx: Ctx): RunView {
  const s = state(ctx);
  const racers = ctx.players.filter((p) => p.id in s.lanes);
  const alive = racers.filter((p) => !p.finished_at).length;
  const out = racers
    .filter((p) => p.finished_at)
    // The pot only rolls forwards, so whoever got further was cooked later,
    // however long their phone took to say so.
    .sort((a, b) => b.round_points - a.round_points || b.finished_at!.localeCompare(a.finished_at!))
    .map((p, i) => ({ id: p.id, place: alive + i + 1, metres: p.round_points }));
  return {
    phase: ctx.room.phase as RunView["phase"],
    race: ctx.room.round,
    seed: s.seed,
    startAt: s.startAt,
    now: Date.now(),
    lanes: s.lanes,
    metres: ctx.me.round_points,
    out,
    winnerId: s.winner,
  };
}
