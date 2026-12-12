import "server-only";
import type { NeverStatement, NeverView } from "../types";
import { bySeat, check, fail, isHost, saveRoom, savePlayer, type Ctx } from "../server";
import { shuffle } from "../util";

/*
 * Never Has Saadan Ever.
 *
 * Everyone secretly writes two or three things they have done and two or
 * three they never have. Then, one turn at a time, the reader's phone shows
 * a statement from the pool (maybe theirs, maybe not) and they read it out
 * as if it were their own. Everyone else votes on whose it really is and
 * whether that person has done it. The reveal names the owner; if they have
 * done it, it is story time.
 *
 * The Double Bluff, scored as Saadan called it:
 *   reader, if it really is theirs   +1
 *   reader, per voter fooled         +1   (anyone who did not name the owner)
 *   voter who names the owner        +1
 *   voter who calls has / never      +1   (the never-have-I-ever half)
 * The owner's own vote never counts.
 */

const MIN_EACH = 2;
const MAX_EACH = 3;

type Item = NeverStatement & { owner: string };
type Reveal = NonNullable<NeverView["reveal"]>;
type State = {
  items: Item[];
  queue: number[];
  current: number | null;
  reader: string | null;
  reveal: Reveal | null;
};

function state(ctx: Ctx): State {
  const s = ctx.room.state as Partial<State>;
  return {
    items: s.items ?? [],
    queue: s.queue ?? [],
    current: s.current ?? null,
    reader: s.reader ?? null,
    reveal: s.reveal ?? null,
  };
}

function parseMine(raw: string | null): NeverStatement[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw) as NeverStatement[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export async function start(ctx: Ctx) {
  for (const p of ctx.players) await savePlayer(ctx, p.id, { written: null, score: 0, round_points: 0 });
  await saveRoom(ctx, { phase: "writing", round: 0, state: {} });
}

/** Builds the pool, and orders it so nobody's lines come up twice running. */
async function begin(ctx: Ctx) {
  const items: Item[] = [];
  for (const p of ctx.players) {
    for (const st of parseMine(p.written)) items.push({ ...st, owner: p.id });
  }
  if (items.length < 2) fail("not-enough");

  let queue = shuffle(items.map((_, i) => i));
  for (let tries = 0; tries < 30; tries += 1) {
    if (queue.every((v, i) => i === 0 || items[v].owner !== items[queue[i - 1]].owner)) break;
    queue = shuffle(queue);
  }

  const seats = bySeat(shuffle(ctx.players).map((p, i) => ({ ...p, seat: i })));
  for (const p of seats) await savePlayer(ctx, p.id, { seat: p.seat });
  const s: State = { items, queue, current: null, reader: null, reveal: null };
  await nextTurn(ctx, s);
}

async function nextTurn(ctx: Ctx, s: State) {
  if (!s.queue.length) {
    s.current = null;
    await saveRoom(ctx, { phase: "done", state: s });
    return;
  }
  const seats = bySeat(ctx.players);
  const at = seats.findIndex((p) => p.id === s.reader);
  s.reader = seats[(at + 1) % seats.length].id;
  s.current = s.queue.shift()!;
  s.reveal = null;
  await saveRoom(ctx, { phase: "voting", round: ctx.room.round + 1, state: s });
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
  const latest = new Map<string, { who: string; has: boolean }>();
  for (const r of rows) {
    try {
      const v = JSON.parse(r.guess) as { who: string; has: boolean };
      latest.set(r.player_id, { who: String(v.who), has: Boolean(v.has) });
    } catch {
      // ignore a garbled vote
    }
  }
  return latest;
}

async function toReveal(ctx: Ctx, force = false) {
  const s = state(ctx);
  if (s.current === null) return;
  const item = s.items[s.current];
  const cast = await votes(ctx);
  const voters = ctx.players.filter((p) => p.id !== s.reader);
  if (!force && !voters.every((p) => cast.has(p.id))) return;

  // Only one caller gets to score: whoever flips the phase first.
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

  const gains = new Map<string, number>();
  const add = (id: string, n: number) => gains.set(id, (gains.get(id) ?? 0) + n);
  const tally: Reveal["votes"] = [];
  let readerPoints = s.reader && item.owner === s.reader ? 1 : 0;

  for (const p of voters) {
    const v = cast.get(p.id);
    if (!v) continue;
    if (p.id === item.owner) {
      tally.push({ playerId: p.id, ...v, points: 0 });
      continue;
    }
    let pts = 0;
    if (v.who === item.owner) pts += 1;
    else if (s.reader) readerPoints += 1;
    if (v.has === item.has) pts += 1;
    tally.push({ playerId: p.id, ...v, points: pts });
    if (pts) add(p.id, pts);
  }
  if (s.reader && readerPoints) add(s.reader, readerPoints);
  const ownerPoints = 0;

  for (const [id, n] of gains) {
    const p = ctx.players.find((x) => x.id === id);
    if (p) await savePlayer(ctx, id, { score: p.score + n });
  }
  s.reveal = { ownerId: item.owner, has: item.has, votes: tally, readerPoints, ownerPoints };
  await saveRoom(ctx, { state: s });
}

function cleanList(raw: unknown): NeverStatement[] {
  if (!Array.isArray(raw)) fail("list");
  const list = raw
    .map((r) => ({
      text: String((r as NeverStatement)?.text ?? "").replace(/\s+/g, " ").trim().slice(0, 120),
      has: Boolean((r as NeverStatement)?.has),
    }))
    .filter((r) => r.text);
  const haves = list.filter((r) => r.has).length;
  const nevers = list.length - haves;
  if (haves < MIN_EACH || nevers < MIN_EACH || haves > MAX_EACH || nevers > MAX_EACH) fail("two-or-three-each");
  return list;
}

export async function act(ctx: Ctx, op: string, body: Record<string, unknown>) {
  const s = state(ctx);
  const phase = ctx.room.phase;

  if (op === "write") {
    if (phase !== "writing") fail("phase");
    const list = cleanList(body.list);
    await savePlayer(ctx, ctx.me.id, { written: JSON.stringify(list) });
    if (ctx.players.every((p) => p.written)) await begin(ctx);
    return;
  }

  if (op === "begin") {
    if (!isHost(ctx)) fail("host-only", 403);
    if (phase !== "writing") fail("phase");
    // Whoever has not written sits this one out as a voter.
    return begin(ctx);
  }

  if (op === "vote") {
    if (phase !== "voting") fail("phase");
    if (s.reader === ctx.me.id) fail("reader");
    const who = String(body.who ?? "");
    if (!ctx.players.some((p) => p.id === who)) fail("who");
    check(
      await ctx.db.from("play_guesses").insert({
        room_id: ctx.room.id,
        player_id: ctx.me.id,
        round: ctx.room.round,
        guess: JSON.stringify({ who, has: Boolean(body.has) }),
        correct: false,
      }),
    );
    return toReveal(ctx);
  }

  if (op === "force") {
    if (!isHost(ctx) && s.reader !== ctx.me.id) fail("host-only", 403);
    if (phase !== "voting") fail("phase");
    return toReveal(ctx, true);
  }

  if (op === "next") {
    if (phase !== "reveal") fail("phase");
    if (!isHost(ctx) && s.reader !== ctx.me.id && s.reveal?.ownerId !== ctx.me.id) fail("not-you", 403);
    return nextTurn(ctx, s);
  }

  if (op === "end") {
    if (!isHost(ctx)) fail("host-only", 403);
    return saveRoom(ctx, { phase: "done" });
  }

  fail("op");
}

export async function left(ctx: Ctx, playerId: string) {
  const s = state(ctx);
  // Their lines leave with them.
  const keep = new Set(s.items.map((it, i) => (it.owner === playerId ? -1 : i)).filter((i) => i >= 0));
  s.queue = s.queue.filter((i) => keep.has(i));
  if (ctx.room.phase === "voting" && (s.reader === playerId || (s.current !== null && s.items[s.current]?.owner === playerId))) {
    ctx.room.state = s;
    s.reader = s.reader === playerId ? bySeat(ctx.players)[0]?.id ?? null : s.reader;
    return nextTurn(ctx, s);
  }
  await saveRoom(ctx, { state: s });
  if (ctx.room.phase === "voting") await toReveal(ctx);
  if (ctx.room.phase === "writing" && ctx.players.length && ctx.players.every((p) => p.written)) await begin(ctx);
}

export async function view(ctx: Ctx): Promise<NeverView> {
  const s = state(ctx);
  const phase = ctx.room.phase as NeverView["phase"];
  const item = s.current !== null ? s.items[s.current] : null;
  const cast = phase === "voting" ? await votes(ctx) : new Map<string, { who: string; has: boolean }>();
  const revealed = phase === "reveal" || phase === "done";

  return {
    phase,
    mine: phase === "writing" ? parseMine(ctx.me.written) : [],
    submitted: ctx.players.filter((p) => p.written).map((p) => p.id),
    turn: ctx.room.round,
    left: s.queue.length,
    readerId: s.reader,
    statement: item && (s.reader === ctx.me.id || revealed) ? item.text : null,
    isMine: Boolean(item && item.owner === ctx.me.id && !revealed),
    voted: [...cast.keys()],
    myVote: cast.get(ctx.me.id) ?? null,
    reveal: revealed ? s.reveal : null,
  };
}
