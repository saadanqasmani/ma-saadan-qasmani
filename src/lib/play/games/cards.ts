import "server-only";
import { ANSWERS, PROMPTS } from "@/content/play/cards";
import type { CardsView } from "../types";
import { bySeat, check, fail, isHost, saveRoom, savePlayer, type Ctx } from "../server";
import { randomInt, shuffle } from "../util";

/*
 * Cards Against Saadan's Biryani.
 *
 * A judge turns over a prompt with a blank. Everyone else puts down one card
 * from their own hand, face down. The judge sees the cards without names,
 * picks the one that made them laugh, and that player scores. First to the
 * target wins. A hand is stored on its holder's row and sent to nobody else.
 */

const HAND = 7;

/** Smaller hands in a big room, so the deck never runs dry. */
const handFor = (players: number) => Math.max(4, Math.min(HAND, Math.floor((ANSWERS.length - 30) / Math.max(1, players))));
const TARGET = 5;

type State = {
  target: number;
  judge: string | null;
  prompt: number;
  promptDeck: number[];
  answerDeck: number[];
  order: string[];
  winner: string | null;
};

function state(ctx: Ctx): State {
  const s = ctx.room.state as Partial<State>;
  return {
    target: s.target ?? TARGET,
    judge: s.judge ?? null,
    prompt: s.prompt ?? 0,
    promptDeck: s.promptDeck ?? [],
    answerDeck: s.answerDeck ?? [],
    order: s.order ?? [],
    winner: s.winner ?? null,
  };
}

/** Takes n answer cards off the deck, reshuffling what nobody holds if it runs dry. */
function draw(ctx: Ctx, s: State, n: number): number[] {
  const out: number[] = [];
  while (out.length < n) {
    if (!s.answerDeck.length) {
      const held = new Set(ctx.players.flatMap((p) => p.hand ?? []).concat(out));
      s.answerDeck = shuffle(ANSWERS.map((_, i) => i).filter((i) => !held.has(i)));
      if (!s.answerDeck.length) break;
    }
    out.push(s.answerDeck.pop()!);
  }
  return out;
}

function nextPrompt(s: State): number {
  if (!s.promptDeck.length) s.promptDeck = shuffle(PROMPTS.map((_, i) => i));
  return s.promptDeck.pop()!;
}

export async function start(ctx: Ctx) {
  const s: State = {
    target: TARGET,
    judge: null,
    prompt: 0,
    promptDeck: shuffle(PROMPTS.map((_, i) => i)),
    answerDeck: shuffle(ANSWERS.map((_, i) => i)),
    order: [],
    winner: null,
  };
  for (const p of ctx.players) p.hand = [];
  const seats = bySeat(ctx.players);
  for (const p of seats) {
    await savePlayer(ctx, p.id, { hand: draw(ctx, s, handFor(ctx.players.length)), score: 0 });
  }
  s.judge = seats[randomInt(seats.length)].id;
  s.prompt = nextPrompt(s);
  await saveRoom(ctx, { phase: "picking", round: 1, state: s });
}

export async function joined(ctx: Ctx) {
  const s = state(ctx);
  await savePlayer(ctx, ctx.me.id, { hand: draw(ctx, s, handFor(ctx.players.length)), score: 0 });
  await saveRoom(ctx, { state: s });
}

async function plays(ctx: Ctx) {
  return (check(
    await ctx.db
      .from("play_plays")
      .select("id,player_id,cards,won")
      .eq("room_id", ctx.room.id)
      .eq("round", ctx.room.round),
  ) ?? []) as { id: string; player_id: string; cards: number[]; won: boolean }[];
}

async function toJudging(ctx: Ctx, force = false) {
  const s = state(ctx);
  const down = await plays(ctx);
  const needed = ctx.players.filter((p) => p.id !== s.judge);
  const allIn = needed.every((p) => down.some((d) => d.player_id === p.id));
  if (!allIn && !force) return;
  if (!down.length) fail("nobody-played");
  s.order = shuffle(down.map((d) => d.id));
  await saveRoom(ctx, { phase: "judging", state: s });
}

/** Refills every hand, passes the judge on, turns over a new prompt. */
async function newRound(ctx: Ctx) {
  const s = state(ctx);
  for (const p of bySeat(ctx.players)) {
    const hand = p.hand ?? [];
    const size = handFor(ctx.players.length);
    if (hand.length < size) await savePlayer(ctx, p.id, { hand: [...hand, ...draw(ctx, s, size - hand.length)] });
  }
  const seats = bySeat(ctx.players);
  const at = seats.findIndex((p) => p.id === s.judge);
  s.judge = seats[(at + 1) % seats.length]?.id ?? null;
  s.prompt = nextPrompt(s);
  s.order = [];
  s.winner = null;
  await saveRoom(ctx, { phase: "picking", round: ctx.room.round + 1, state: s });
}

export async function act(ctx: Ctx, op: string, body: Record<string, unknown>) {
  const s = state(ctx);
  const phase = ctx.room.phase;

  if (op === "play") {
    if (phase !== "picking") fail("phase");
    if (s.judge === ctx.me.id) fail("judge");
    const card = Number(body.card);
    const hand = ctx.me.hand ?? [];
    if (!hand.includes(card)) fail("not-in-hand");
    const insert = await ctx.db
      .from("play_plays")
      .insert({ room_id: ctx.room.id, player_id: ctx.me.id, round: ctx.room.round, cards: [card] });
    if (insert.error) fail(/duplicate|unique/i.test(insert.error.message) ? "already" : `db: ${insert.error.message}`);
    await savePlayer(ctx, ctx.me.id, { hand: hand.filter((c) => c !== card) });
    return toJudging(ctx);
  }

  if (op === "force") {
    // Somebody went to the kitchen. The host can judge what is down.
    if (!isHost(ctx) && s.judge !== ctx.me.id) fail("host-only", 403);
    if (phase !== "picking") fail("phase");
    return toJudging(ctx, true);
  }

  if (op === "pick") {
    if (phase !== "judging") fail("phase");
    if (s.judge !== ctx.me.id) fail("judge-only", 403);
    const key = String(body.key ?? "");
    const down = await plays(ctx);
    const chosen = down.find((d) => d.id === key);
    if (!chosen) fail("card");
    check(await ctx.db.from("play_plays").update({ won: true }).eq("id", chosen.id));
    const winner = ctx.players.find((p) => p.id === chosen.player_id);
    const score = (winner?.score ?? 0) + 1;
    if (winner) await savePlayer(ctx, winner.id, { score });
    s.winner = chosen.player_id;
    await saveRoom(ctx, { phase: score >= s.target ? "done" : "reveal", state: s });
    return;
  }

  if (op === "next") {
    if (phase !== "reveal") fail("phase");
    if (!isHost(ctx) && s.judge !== ctx.me.id && s.winner !== ctx.me.id) fail("not-you", 403);
    return newRound(ctx);
  }

  if (op === "end") {
    if (!isHost(ctx)) fail("host-only", 403);
    return saveRoom(ctx, { phase: "done" });
  }

  fail("op");
}

export async function left(ctx: Ctx, playerId: string) {
  const s = state(ctx);
  if (!ctx.players.length) return;
  if (s.judge === playerId && (ctx.room.phase === "picking" || ctx.room.phase === "judging")) {
    // No judge, no round. Start a fresh one with the next judge along.
    s.judge = bySeat(ctx.players)[0]?.id ?? null;
    ctx.room.state = s;
    return newRound(ctx);
  }
  if (ctx.room.phase === "picking") await toJudging(ctx).catch(() => undefined);
}

export async function view(ctx: Ctx): Promise<CardsView> {
  const s = state(ctx);
  const phase = ctx.room.phase as CardsView["phase"];
  const down = await plays(ctx);
  const mine = down.find((d) => d.player_id === ctx.me.id);
  const byId = new Map(down.map((d) => [d.id, d]));
  const named = phase === "reveal" || phase === "done";

  return {
    phase,
    target: s.target,
    judgeId: s.judge,
    prompt: PROMPTS[s.prompt] ?? "",
    hand: (ctx.me.hand ?? []).map((id) => ({ id, text: ANSWERS[id] ?? "" })),
    played: down.map((d) => d.player_id),
    myPlay: mine?.cards[0] ?? null,
    table:
      phase === "picking"
        ? []
        : s.order
            .map((key) => byId.get(key))
            .filter((d): d is NonNullable<typeof d> => Boolean(d))
            .map((d) => ({
              key: d.id,
              text: ANSWERS[d.cards[0]] ?? "",
              playerId: named ? d.player_id : null,
              won: named ? d.won : false,
            })),
    winnerId: named ? s.winner : null,
  };
}
