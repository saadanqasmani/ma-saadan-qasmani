import "server-only";
import { DARES, TRUTHS } from "@/content/play/truth";
import type { TruthView } from "../types";
import { check, fail, isHost, saveRoom, savePlayer, type Ctx } from "../server";
import { randomInt, shuffle } from "../util";

/*
 * Truth or Dare.
 *
 * Spin, and the wheel lands on somebody. They choose truth or dare on their
 * phone, the card flips, and they do it. Everyone else votes: did it, or
 * chickened out. A truth told is 1 point, a dare done is 2. First to the
 * target wins.
 */

const TARGET = 10;

type State = {
  target: number;
  truths: number[];
  dares: number[];
  current: string | null;
  choice: "truth" | "dare" | null;
  prompt: number | null;
  verdict: "done" | "chicken" | null;
  winner: string | null;
};

function state(ctx: Ctx): State {
  const s = ctx.room.state as Partial<State>;
  return {
    target: s.target ?? TARGET,
    truths: s.truths ?? [],
    dares: s.dares ?? [],
    current: s.current ?? null,
    choice: s.choice ?? null,
    prompt: s.prompt ?? null,
    verdict: s.verdict ?? null,
    winner: s.winner ?? null,
  };
}

export async function start(ctx: Ctx) {
  for (const p of ctx.players) await savePlayer(ctx, p.id, { score: 0 });
  const s: State = {
    target: TARGET,
    truths: shuffle(TRUTHS.map((_, i) => i)),
    dares: shuffle(DARES.map((_, i) => i)),
    current: null,
    choice: null,
    prompt: null,
    verdict: null,
    winner: null,
  };
  await saveRoom(ctx, { phase: "spin", round: 0, state: s });
}

async function votes(ctx: Ctx) {
  const rows = (check(
    await ctx.db
      .from("play_guesses")
      .select("player_id,guess,created_at")
      .eq("room_id", ctx.room.id)
      .eq("round", ctx.room.round)
      .order("created_at", { ascending: true }),
  ) ?? []) as { player_id: string; guess: string }[];
  const latest: Record<string, "done" | "chicken"> = {};
  for (const r of rows) latest[r.player_id] = r.guess === "chicken" ? "chicken" : "done";
  return latest;
}

async function settle(ctx: Ctx, force = false) {
  const s = state(ctx);
  const cast = await votes(ctx);
  const voters = ctx.players.filter((p) => p.id !== s.current);
  if (!force && !voters.every((p) => cast[p.id])) return;

  const claimed = check(
    await ctx.db
      .from("play_rooms")
      .update({ phase: "result", updated_at: new Date().toISOString() })
      .eq("id", ctx.room.id)
      .eq("phase", "doing")
      .eq("round", ctx.room.round)
      .select("id"),
  ) as { id: string }[];
  if (!claimed?.length) return;
  ctx.room.phase = "result";

  const values = Object.values(cast);
  const done = values.filter((v) => v === "done").length;
  const chicken = values.length - done;
  s.verdict = done >= chicken ? "done" : "chicken";

  const player = ctx.players.find((p) => p.id === s.current);
  if (player && s.verdict === "done") {
    const score = player.score + (s.choice === "dare" ? 2 : 1);
    await savePlayer(ctx, player.id, { score });
    if (score >= s.target) s.winner = player.id;
  }
  await saveRoom(ctx, { state: s });
}

export async function act(ctx: Ctx, op: string, body: Record<string, unknown>) {
  const s = state(ctx);
  const phase = ctx.room.phase;

  if (op === "spin") {
    if (phase !== "spin") fail("phase");
    const pool = ctx.players.length > 2 ? ctx.players.filter((p) => p.id !== s.current) : ctx.players;
    s.current = pool[randomInt(pool.length)].id;
    s.choice = null;
    s.prompt = null;
    s.verdict = null;
    await saveRoom(ctx, { phase: "choosing", round: ctx.room.round + 1, state: s });
    return;
  }

  if (op === "choose") {
    if (phase !== "choosing") fail("phase");
    if (s.current !== ctx.me.id) fail("not-you", 403);
    const choice = body.choice === "dare" ? "dare" : "truth";
    const deck = choice === "dare" ? "dares" : "truths";
    if (!s[deck].length) s[deck] = shuffle((choice === "dare" ? DARES : TRUTHS).map((_, i) => i));
    s.choice = choice;
    s.prompt = s[deck].pop()!;
    await saveRoom(ctx, { phase: "doing", state: s });
    return;
  }

  if (op === "vote") {
    if (phase !== "doing") fail("phase");
    if (s.current === ctx.me.id) fail("not-on-yourself");
    const verdict = body.verdict === "chicken" ? "chicken" : "done";
    check(
      await ctx.db.from("play_guesses").insert({
        room_id: ctx.room.id,
        player_id: ctx.me.id,
        round: ctx.room.round,
        guess: verdict,
        correct: false,
      }),
    );
    return settle(ctx);
  }

  if (op === "force") {
    if (!isHost(ctx)) fail("host-only", 403);
    if (phase !== "doing") fail("phase");
    return settle(ctx, true);
  }

  if (op === "next") {
    if (phase !== "result") fail("phase");
    if (s.winner) return saveRoom(ctx, { phase: "done" });
    await saveRoom(ctx, { phase: "spin" });
    return;
  }

  if (op === "end") {
    if (!isHost(ctx)) fail("host-only", 403);
    const top = [...ctx.players].sort((a, b) => b.score - a.score)[0];
    s.winner = top?.id ?? null;
    return saveRoom(ctx, { phase: "done", state: s });
  }

  fail("op");
}

export async function left(ctx: Ctx, playerId: string) {
  const s = state(ctx);
  if (s.current === playerId && ctx.room.phase !== "done") {
    s.current = null;
    await saveRoom(ctx, { phase: "spin", state: s });
    return;
  }
  if (ctx.room.phase === "doing") await settle(ctx);
}

export async function view(ctx: Ctx): Promise<TruthView> {
  const s = state(ctx);
  const phase = ctx.room.phase as TruthView["phase"];
  const showPrompt = phase === "doing" || phase === "result" || phase === "done";
  return {
    phase,
    target: s.target,
    spins: ctx.room.round,
    currentId: s.current,
    choice: s.choice,
    prompt:
      showPrompt && s.prompt !== null && s.choice
        ? (s.choice === "dare" ? DARES : TRUTHS)[s.prompt] ?? null
        : null,
    votes: phase === "doing" || phase === "result" ? await votes(ctx) : {},
    verdict: s.verdict,
    winnerId: s.winner,
  };
}
