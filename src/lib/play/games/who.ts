import "server-only";
import type { WhoView } from "../types";
import { bySeat, check, fail, isHost, requireHost, saveRoom, savePlayer, type Ctx, type PlayerRow } from "../server";
import { derangement, guessMatches, shuffle } from "../util";

/*
 * Who Am I?
 *
 * Everyone writes one character. The characters are dealt out so nobody
 * gets their own, and every phone shows every card except the one on its
 * own head. Questions are asked out loud, in turn; guesses can be typed at
 * any time. First right guess takes 5, then 3, then 2, then 1 each.
 */

export async function start(ctx: Ctx, again = false) {
  for (const p of ctx.players) {
    await savePlayer(ctx, p.id, {
      written: null,
      assigned: null,
      assigned_from: null,
      finished_at: null,
      place: null,
      round_points: 0,
      ...(again ? {} : { score: 0 }),
    });
  }
  await saveRoom(ctx, {
    phase: "writing",
    round: again ? ctx.room.round + 1 : 1,
    turn_player_id: null,
    state: {},
  });
}

function nextTurn(ctx: Ctx, fromId: string | null): string | null {
  const seats = bySeat(ctx.players);
  const open = seats.filter((p) => !p.finished_at);
  if (!open.length) return null;
  const at = seats.findIndex((p) => p.id === fromId);
  for (let step = 1; step <= seats.length; step += 1) {
    const candidate = seats[(at + step + seats.length) % seats.length];
    if (!candidate.finished_at) return candidate.id;
  }
  return open[0].id;
}

async function deal(ctx: Ctx) {
  const ready = ctx.players.filter((p) => p.written);
  if (ready.length < 2 || ready.length !== ctx.players.length) fail("not-everyone-wrote");

  // New seats each round, so the first asker moves around.
  const seated = shuffle(ctx.players);
  const order = derangement(seated.length);
  for (let i = 0; i < seated.length; i += 1) {
    const giver = seated[order[i]];
    await savePlayer(ctx, seated[i].id, {
      seat: i,
      assigned: giver.written,
      assigned_from: giver.id,
    });
  }
  await saveRoom(ctx, { phase: "playing", turn_player_id: seated[0].id });
}

async function finishIfDone(ctx: Ctx) {
  if (ctx.players.every((p) => p.finished_at)) {
    await saveRoom(ctx, { phase: "done", turn_player_id: null });
  }
}

async function reload(ctx: Ctx) {
  const rows = check(await ctx.db.from("play_players").select("*").eq("room_id", ctx.room.id)) as PlayerRow[];
  ctx.players = rows;
  ctx.me = rows.find((p) => p.id === ctx.me.id) ?? ctx.me;
}

export async function act(ctx: Ctx, op: string, body: Record<string, unknown>) {
  const phase = ctx.room.phase;

  if (op === "write") {
    if (phase !== "writing") fail("phase");
    const text = String(body.text ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
    if (!text) fail("empty");
    await savePlayer(ctx, ctx.me.id, { written: text });
    // Everyone in: deal straight away rather than waiting for a tap.
    if (ctx.players.every((p) => p.written) && ctx.players.length >= 2) await deal(ctx);
    return;
  }

  if (op === "deal") {
    requireHost(ctx);
    if (phase !== "writing") fail("phase");
    return deal(ctx);
  }

  if (op === "next") {
    if (phase !== "playing") fail("phase");
    if (ctx.room.turn_player_id !== ctx.me.id && !isHost(ctx)) fail("not-your-turn", 403);
    return saveRoom(ctx, { turn_player_id: nextTurn(ctx, ctx.room.turn_player_id) });
  }

  if (op === "guess") {
    if (phase !== "playing") fail("phase");
    if (ctx.me.finished_at) fail("already");
    const guess = String(body.text ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
    if (!guess) fail("empty");
    const correct = guessMatches(guess, ctx.me.assigned ?? "");
    check(
      await ctx.db
        .from("play_guesses")
        .insert({ room_id: ctx.room.id, player_id: ctx.me.id, round: ctx.room.round, guess, correct }),
    );
    if (!correct) return;
    return claim(ctx, ctx.me.id);
  }

  if (op === "accept") {
    // The host can wave through a guess the matcher was too strict about.
    requireHost(ctx);
    if (phase !== "playing") fail("phase");
    const guessId = String(body.guessId ?? "");
    const row = check(
      await ctx.db.from("play_guesses").select("*").eq("id", guessId).eq("room_id", ctx.room.id).maybeSingle(),
    ) as { player_id: string } | null;
    if (!row) fail("guess");
    check(await ctx.db.from("play_guesses").update({ correct: true }).eq("id", guessId));
    return claim(ctx, row.player_id);
  }

  if (op === "round") {
    // Another round, scores carried over.
    requireHost(ctx);
    return start(ctx, true);
  }

  if (op === "end") {
    requireHost(ctx);
    return saveRoom(ctx, { phase: "done", turn_player_id: null });
  }

  fail("op");
}

async function claim(ctx: Ctx, playerId: string) {
  const result = await ctx.db.rpc("play_claim_place", { p_room: ctx.room.id, p_player: playerId });
  if (result.error) fail(`db: ${result.error.message}`, 500);
  await reload(ctx);
  if (ctx.room.turn_player_id === playerId) {
    await saveRoom(ctx, { turn_player_id: nextTurn(ctx, playerId) });
  }
  await finishIfDone(ctx);
}

export async function left(ctx: Ctx, playerId: string) {
  // The character the leaver wrote stays on whoever holds it.
  if (ctx.room.turn_player_id === playerId) {
    await saveRoom(ctx, { turn_player_id: nextTurn(ctx, null) });
  }
  if (ctx.room.phase === "playing") await finishIfDone(ctx);
}

export async function view(ctx: Ctx): Promise<WhoView> {
  const phase = ctx.room.phase as WhoView["phase"];
  const over = phase === "done";
  const guesses = check(
    await ctx.db
      .from("play_guesses")
      .select("id,player_id,guess,correct,created_at")
      .eq("room_id", ctx.room.id)
      .eq("round", ctx.room.round)
      .order("created_at", { ascending: false })
      .limit(20),
  ) as { id: string; player_id: string; guess: string; correct: boolean; created_at: string }[];

  return {
    phase,
    myWritten: phase === "writing" ? ctx.me.written : null,
    submitted: ctx.players.filter((p) => p.written).map((p) => p.id),
    turnId: ctx.room.turn_player_id,
    cards:
      phase === "writing"
        ? []
        : bySeat(ctx.players).map((p) => ({
            id: p.id,
            character: p.id === ctx.me.id && !p.finished_at && !over ? null : p.assigned,
            place: p.place,
            points: p.round_points,
          })),
    feed: (guesses ?? []).map((g) => ({
      id: g.id,
      playerId: g.player_id,
      // A wrong guess on your own card would tell you what it is not, which
      // is fair game; a right one is shown to everyone anyway.
      guess: g.guess,
      correct: g.correct,
      at: g.created_at,
    })),
  };
}
