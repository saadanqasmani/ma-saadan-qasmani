import "server-only";
import { CPU } from "../fight/rules";
import { CAST, isCast } from "../race/cast";
import type { FightView } from "../types";
import { check, fail, savePlayer, saveRoom, type Ctx } from "../server";
import { randomInt, shuffle } from "../util";
import { mark, marks } from "./race";

/*
 * Biryani Brawl.
 *
 * Two fight, the rest watch, and the winner stays on. The blows are settled
 * between the two phones; the server only says who is up, when the bell goes,
 * and who won. On your own, you get the computer.
 */

const LEAD_MS = 6500;
const GRACE_MS = 13000;
const LONGEST_MS = 9 * 60 * 1000;

type Fighter = { id: string; name: string; color: number; look: string };
type State = {
  seed: number;
  startAt: number;
  fighters: Fighter[];
  /** Who is up next, in order. */
  queue: string[];
  winner: string | null;
  /** Fights won in a row by whoever is staying on. */
  streak: number;
};

function state(ctx: Ctx): State {
  const s = ctx.room.state as Partial<State>;
  return { seed: s.seed ?? 1, startAt: s.startAt ?? 0, fighters: s.fighters ?? [], queue: s.queue ?? [], winner: s.winner ?? null, streak: s.streak ?? 0 };
}

export async function start(ctx: Ctx) {
  const was = state(ctx);
  const here = new Set(ctx.players.map((p) => p.id));
  const known = was.queue.filter((id) => here.has(id));
  const fresh = shuffle(ctx.players.map((p) => p.id).filter((id) => !known.includes(id) && id !== was.winner));
  const line = [...known, ...fresh];
  const champion = was.winner && here.has(was.winner) ? was.winner : line.shift()!;
  const rival = line.shift();

  // One of each. Anybody who has not chosen gets somebody nobody has.
  const taken = new Set(ctx.players.map((p) => p.assigned).filter(Boolean));
  const spare = shuffle(CAST.filter((c) => !taken.has(c.id)));
  const dress = (id: string): Fighter => {
    const p = ctx.players.find((x) => x.id === id)!;
    return { id, name: p.name, color: p.color, look: p.assigned && isCast(p.assigned) ? p.assigned : (spare.pop() ?? CAST[0]).id };
  };
  const a = dress(champion);
  const other = (spare.pop() ?? CAST.find((c) => c.id !== a.look)!);
  const b = rival ? dress(rival) : { id: CPU, name: other.name, color: (a.color + 5) % 10, look: other.id };
  const s: State = { seed: randomInt(2 ** 31), startAt: Date.now() + LEAD_MS, fighters: [a, b], queue: line, winner: null, streak: was.winner === champion ? was.streak : 0 };
  await saveRoom(ctx, { phase: "fight", round: ctx.room.round + 1, state: s, turn_player_id: null });
}

export function abandoned(room: { phase: string; state: Record<string, unknown> }): boolean {
  return room.phase === "fight" && Date.now() - Number(room.state.startAt ?? 0) > LONGEST_MS;
}

/** The bell. Only the first to ring it gets through. */
async function finish(ctx: Ctx, loser: string) {
  if (ctx.room.phase !== "fight") return;
  const s = state(ctx);
  const winner = s.fighters.find((f) => f.id !== loser)?.id ?? null;
  const next: State = { ...s, winner: winner === CPU ? null : winner, streak: s.streak + 1, queue: loser === CPU ? s.queue : [...s.queue, loser] };
  if (winner === CPU) next.streak = 0;
  const claimed = check(
    await ctx.db
      .from("play_rooms")
      .update({ phase: "done", state: { ...next, lost: loser }, updated_at: new Date().toISOString() })
      .eq("id", ctx.room.id)
      .eq("phase", "fight")
      .eq("round", ctx.room.round)
      .select("id"),
  ) as { id: string }[];
  if (!claimed?.length) return;
  ctx.room.phase = "done";
  ctx.room.state = { ...next, lost: loser };
  const p = ctx.players.find((x) => x.id === winner);
  if (p) await savePlayer(ctx, p.id, { score: p.score + 1 });
}

export async function act(ctx: Ctx, op: string, body: Record<string, unknown>) {
  if (!["next", "lost", "missing", "here"].includes(op)) fail("op");
  if (Number(body.round) !== ctx.room.round) return;
  // Anybody can call for the next fight. Nobody wants to wait for the host with their gloves on.
  if (op === "next") {
    if (ctx.room.phase === "done") await start(ctx);
    return;
  }
  if (ctx.room.phase !== "fight") return;
  const s = state(ctx);
  const fights = (id: string) => s.fighters.some((f) => f.id === id);
  if (Date.now() < s.startAt) fail("phase");

  if (op === "lost") {
    // You can only throw in your own towel, or the computer's.
    const who = String(body.playerId ?? ctx.me.id);
    if (!fights(ctx.me.id) || !fights(who) || (who !== ctx.me.id && who !== CPU)) fail("phase");
    return finish(ctx, who);
  }
  const { missing } = await marks(ctx);
  if (op === "here") {
    if (missing.has(ctx.me.id)) await mark(ctx, ctx.me.id, { t: "here" });
    return;
  }
  // A phone has gone quiet. It gets a chance to answer first.
  const target = String(body.playerId ?? "");
  if (target === ctx.me.id || target === CPU || !fights(target)) return;
  const since = missing.get(target);
  if (!since) return mark(ctx, target, { t: "missing" });
  if (Date.now() - since >= GRACE_MS) await finish(ctx, target);
}

/** Walking out of a fight loses it. */
export async function left(ctx: Ctx, playerId: string) {
  if (ctx.room.phase === "fight" && state(ctx).fighters.some((f) => f.id === playerId)) await finish(ctx, playerId);
}

export async function view(ctx: Ctx): Promise<FightView> {
  const s = state(ctx);
  const live = ctx.room.phase === "fight";
  const { missing } = live ? await marks(ctx) : { missing: new Map<string, number>() };
  return {
    phase: live ? "fight" : "done",
    round: ctx.room.round,
    seed: s.seed,
    startAt: s.startAt,
    fighters: s.fighters,
    queue: s.queue.filter((id) => ctx.players.some((p) => p.id === id)),
    lost: live ? null : ((ctx.room.state as { lost?: string }).lost ?? null),
    streak: s.streak,
    asked: missing.has(ctx.me.id),
  };
}
