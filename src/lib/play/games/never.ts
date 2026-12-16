import "server-only";
import { NEVER } from "@/content/play/never";
import type { NeverView } from "../types";
import { check, fail, isHost, saveRoom, savePlayer, type Ctx } from "../server";
import { shuffle } from "../util";

/*
 * Never Has Saadan Ever.
 *
 * Every phone shows the same ready-made line: "Never have I ever...".
 * Everyone answers in secret, I have or I haven't. The screens then show only
 * how many have. Everyone picks who they think those people are. Then the
 * names come out, and each right name is a point. Story time.
 *
 * Votes and answers live in play_guesses, one row per tap, keyed by round.
 */

const ROUNDS = 10;

type Tally = NonNullable<NeverView["reveal"]>["votes"];
type State = {
  deck: number[];
  line: number | null;
  /** Which line of this game we are on. Rounds keep counting across games. */
  turn: number;
  total: number;
  /** Set when the answers close: who answered, and who has. Secret until the reveal. */
  answered: string[];
  haves: string[];
  reveal: { haves: string[]; votes: Tally } | null;
};

function state(ctx: Ctx): State {
  const s = ctx.room.state as Partial<State>;
  return {
    deck: s.deck ?? [],
    line: s.line ?? null,
    turn: s.turn ?? 0,
    total: s.total ?? ROUNDS,
    answered: s.answered ?? [],
    haves: s.haves ?? [],
    reveal: s.reveal ?? null,
  };
}

type Row = { player_id: string; guess: string };
type Answer = { t: "a"; has: boolean };
type Pick = { t: "v"; picks: string[] };

async function taps(ctx: Ctx) {
  const rows = (check(
    await ctx.db
      .from("play_guesses")
      .select("player_id,guess,created_at")
      .eq("room_id", ctx.room.id)
      .eq("round", ctx.room.round)
      .order("created_at", { ascending: true }),
  ) ?? []) as Row[];
  const answers = new Map<string, boolean>();
  const picks = new Map<string, string[]>();
  for (const r of rows) {
    try {
      const v = JSON.parse(r.guess) as Answer | Pick;
      if (v.t === "a") answers.set(r.player_id, Boolean(v.has));
      if (v.t === "v" && Array.isArray(v.picks)) picks.set(r.player_id, v.picks.map(String));
    } catch {
      // ignore a garbled tap
    }
  }
  return { answers, picks };
}

/** Who a player can pick from, and how many names they must pick. */
function ask(s: State, playerId: string) {
  const pool = s.answered.filter((id) => id !== playerId);
  const needed = s.haves.filter((id) => id !== playerId).length;
  // Nothing to guess if it's nobody or everybody.
  const open = needed > 0 && needed < pool.length;
  return { pool, needed, open };
}

export async function start(ctx: Ctx) {
  for (const p of ctx.players) await savePlayer(ctx, p.id, { written: null, score: 0, round_points: 0 });
  const s: State = { deck: shuffle(NEVER.map((_, i) => i)), line: null, turn: 0, total: ROUNDS, answered: [], haves: [], reveal: null };
  await nextLine(ctx, s);
}

async function nextLine(ctx: Ctx, s: State) {
  if (s.turn >= s.total) {
    await saveRoom(ctx, { phase: "done", state: s });
    return;
  }
  if (!s.deck.length) s.deck = shuffle(NEVER.map((_, i) => i));
  s.line = s.deck.pop()!;
  s.answered = [];
  s.haves = [];
  s.reveal = null;
  s.turn += 1;
  await saveRoom(ctx, { phase: "answering", round: ctx.room.round + 1, state: s });
}

/** Closes the answers. Only the first caller gets through. */
async function toVoting(ctx: Ctx, force = false) {
  const s = state(ctx);
  const { answers } = await taps(ctx);
  if (!force && !ctx.players.every((p) => answers.has(p.id))) return;
  if (!answers.size) fail("nobody-answered");

  const claimed = check(
    await ctx.db
      .from("play_rooms")
      .update({ phase: "voting", updated_at: new Date().toISOString() })
      .eq("id", ctx.room.id)
      .eq("phase", "answering")
      .eq("round", ctx.room.round)
      .select("id"),
  ) as { id: string }[];
  if (!claimed?.length) return;
  ctx.room.phase = "voting";

  const here = new Set(ctx.players.map((p) => p.id));
  s.answered = [...answers.keys()].filter((id) => here.has(id));
  s.haves = s.answered.filter((id) => answers.get(id));
  await saveRoom(ctx, { state: s });

  // All or nobody: nothing to guess, straight to the names.
  if (!s.haves.length || s.haves.length === s.answered.length) await toReveal(ctx, true);
}

async function toReveal(ctx: Ctx, force = false) {
  const s = state(ctx);
  const { picks } = await taps(ctx);
  const voters = ctx.players.filter((p) => ask(s, p.id).open);
  const waiting = voters.filter((p) => s.answered.includes(p.id) && !picks.has(p.id));
  if (!force && waiting.length) return;

  const claimed = check(
    await ctx.db
      .from("play_rooms")
      .update({ phase: "reveal", updated_at: new Date().toISOString() })
      .eq("id", ctx.room.id)
      .eq("phase", "voting")
      .eq("round", ctx.room.round)
      .select("id"),
  ) as { id: string }[];
  if (!claimed?.length) return;
  ctx.room.phase = "reveal";

  const haves = new Set(s.haves);
  const votes: Tally = [];
  for (const p of voters) {
    const mine = picks.get(p.id);
    if (!mine) continue;
    const points = mine.filter((id) => haves.has(id)).length;
    votes.push({ playerId: p.id, picks: mine, points });
    if (points) await savePlayer(ctx, p.id, { score: p.score + points });
  }
  s.reveal = { haves: s.haves, votes };
  await saveRoom(ctx, { state: s });
}

export async function act(ctx: Ctx, op: string, body: Record<string, unknown>) {
  const s = state(ctx);
  const phase = ctx.room.phase;

  if (op === "answer") {
    if (phase !== "answering") fail("phase");
    check(
      await ctx.db.from("play_guesses").insert({
        room_id: ctx.room.id,
        player_id: ctx.me.id,
        round: ctx.room.round,
        guess: JSON.stringify({ t: "a", has: Boolean(body.has) }),
        correct: false,
      }),
    );
    return toVoting(ctx);
  }

  if (op === "vote") {
    if (phase !== "voting") fail("phase");
    const { pool, needed, open } = ask(s, ctx.me.id);
    if (!open) fail("no-vote");
    const raw = Array.isArray(body.picks) ? body.picks.map(String) : [];
    const list = [...new Set(raw)].filter((id) => pool.includes(id));
    if (list.length !== needed) fail("pick-exact");
    check(
      await ctx.db.from("play_guesses").insert({
        room_id: ctx.room.id,
        player_id: ctx.me.id,
        round: ctx.room.round,
        guess: JSON.stringify({ t: "v", picks: list }),
        correct: false,
      }),
    );
    return toReveal(ctx);
  }

  if (op === "force") {
    if (!isHost(ctx)) fail("host-only", 403);
    if (phase === "answering") return toVoting(ctx, true);
    if (phase === "voting") return toReveal(ctx, true);
    fail("phase");
  }

  if (op === "next") {
    if (!isHost(ctx)) fail("host-only", 403);
    if (phase !== "reveal") fail("phase");
    return nextLine(ctx, s);
  }

  if (op === "end") {
    if (!isHost(ctx)) fail("host-only", 403);
    return saveRoom(ctx, { phase: "done" });
  }

  fail("op");
}

export async function left(ctx: Ctx, playerId: string) {
  const s = state(ctx);
  s.answered = s.answered.filter((id) => id !== playerId);
  s.haves = s.haves.filter((id) => id !== playerId);
  await saveRoom(ctx, { state: s });
  if (ctx.room.phase === "answering") await toVoting(ctx);
  else if (ctx.room.phase === "voting") {
    if (!s.haves.length || s.haves.length === s.answered.length) await toReveal(ctx, true);
    else await toReveal(ctx);
  }
}

export async function view(ctx: Ctx): Promise<NeverView> {
  const s = state(ctx);
  const phase = ctx.room.phase as NeverView["phase"];
  const live = phase === "answering" || phase === "voting";
  const { answers, picks } = live ? await taps(ctx) : { answers: new Map<string, boolean>(), picks: new Map<string, string[]>() };
  const mine = ask(s, ctx.me.id);
  const voters = phase === "voting" ? ctx.players.filter((p) => ask(s, p.id).open).map((p) => p.id) : [];

  return {
    phase,
    turn: s.turn,
    total: s.total,
    statement: s.line !== null ? NEVER[s.line] ?? "" : "",
    myAnswer: answers.has(ctx.me.id) ? answers.get(ctx.me.id)! : null,
    answeredIds: phase === "answering" ? [...answers.keys()] : s.answered,
    haveCount: phase === "answering" ? null : s.haves.length,
    pool: phase === "voting" ? mine.pool : [],
    needed: phase === "voting" ? mine.needed : 0,
    canVote: phase === "voting" && mine.open,
    myPicks: picks.get(ctx.me.id) ?? null,
    voters,
    voted: voters.filter((id) => picks.has(id)),
    reveal: phase === "reveal" ? s.reveal : null,
  };
}
