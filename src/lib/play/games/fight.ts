import "server-only";
import { CPU, P2 } from "../fight/rules";
import { CAST, isCast } from "../race/cast";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { FightRoom, FightView } from "../types";
import { check, fail, savePlayer, saveRoom, type Ctx, type PlayerRow, type RoomRow } from "../server";
import { randomInt, shuffle } from "../util";
import { mark, marks } from "./race";

/*
 * Clash of Clowns.
 *
 * Two fight, the rest watch, and the winner stays on for whoever is in line. The blows are settled
 * between the two phones; the server only says who is up, when the bell goes,
 * and who won. On your own, you get the computer.
 */

const LEAD_MS = 6500;
const GRACE_MS = 13000;
const LONGEST_MS = 9 * 60 * 1000;

/*
 * Rooms. Anybody can open one. The first two in it fight; anybody after that
 * is there to watch, and can get in line for the winner. A player row has no
 * columns of its own for this game, so two that only Who Am I uses are
 * borrowed: `written` says "watch", and `finished_at` is when we last heard
 * from that phone.
 */
export const CODE = /^fight-[a-z0-9]{5}$/;
const LETTERS = "abcdefghjkmnpqrstuvwxyz23456789";
export const newCode = (rnd: (n: number) => number) => `fight-${Array.from({ length: 5 }, () => LETTERS[rnd(LETTERS.length)]).join("")}`;

const STAMP_MS = 15_000;
const HOST_GONE_MS = 40_000;
const GONE_MS = 120_000;
const SWEEP_MS = 15 * 60_000;

type Seated = Pick<PlayerRow, "written">;
export const watches = (p: Seated) => p.written === "watch";
const heard = (p: Pick<PlayerRow, "finished_at" | "joined_at">) => Date.parse(p.finished_at ?? p.joined_at);
const inLine = (ctx: Ctx) => ctx.players.filter((p) => !watches(p));

/** What a new arrival is here for. */
export function seatFor(players: Seated[], watch: boolean) {
  return { written: watch || players.filter((p) => !watches(p)).length >= 2 ? "watch" : null, finished_at: new Date().toISOString() };
}

/** Up out of the audience, or back into it. */
export async function seat(ctx: Ctx, watch: boolean) {
  if (watch === watches(ctx.me)) return;
  if (watch && ctx.room.phase === "fight" && state(ctx).fighters.some((f) => f.id === ctx.me.id)) fail("phase");
  if (!watch && inLine(ctx).length >= CAST.length) fail("full");
  await savePlayer(ctx, ctx.me.id, { written: watch ? "watch" : null, assigned: null });
}

/** Notes that this phone is here, and who is not. */
export async function seen(ctx: Ctx): Promise<{ gone: string[]; host: string | null }> {
  const now = Date.now();
  if (now - heard(ctx.me) > STAMP_MS) await savePlayer(ctx, ctx.me.id, { finished_at: new Date(now).toISOString() });
  const others = ctx.players.filter((p) => p.id !== ctx.me.id);
  const gone = others.filter((p) => now - heard(p) > GONE_MS).map((p) => p.id);
  const boss = ctx.players.find((p) => p.id === ctx.room.host_id);
  let host: string | null = null;
  if (!boss || now - heard(boss) > HOST_GONE_MS || (watches(boss) && inLine(ctx).length)) {
    const next = [...inLine(ctx), ctx.me].find((p) => now - heard(p) <= HOST_GONE_MS);
    if (next && next.id !== ctx.room.host_id) host = next.id;
  }
  return { gone, host };
}

/** Every room with somebody in it, for the noticeboard. Sweeps the empty ones on the way. */
export async function rooms(client: SupabaseClient, rows: Pick<RoomRow, "id" | "code" | "phase" | "updated_at">[]): Promise<FightRoom[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  type Person = Pick<PlayerRow, "id" | "name" | "written" | "assigned" | "finished_at" | "joined_at"> & { room_id: string };
  const people = (check(await client.from("play_players").select("id,room_id,name,written,assigned,finished_at,joined_at").in("room_id", ids).order("joined_at", { ascending: true })) ?? []) as Person[];
  const more = (check(await client.from("play_rooms").select("id,host_id,state").in("id", ids)) ?? []) as Pick<RoomRow, "id" | "host_id" | "state">[];
  const now = Date.now();
  const out: FightRoom[] = [];
  const dead: string[] = [];
  for (const r of rows) {
    const all = people.filter((p) => p.room_id === r.id);
    const last = Math.max(Date.parse(r.updated_at), ...all.map(heard));
    if (now - last > SWEEP_MS) dead.push(r.id);
    const here = all.filter((p) => now - heard(p) < GONE_MS);
    if (!here.length) continue;
    const m = more.find((x) => x.id === r.id);
    const ring = r.phase === "lobby" ? null : (m?.state as Partial<State> | undefined)?.fighters;
    const seated = here.filter((p) => !watches(p));
    const fighters = ring?.length ? ring.map((f) => ({ name: f.name, look: f.look })) : seated.map((p) => ({ name: p.name, look: p.assigned }));
    out.push({
      code: r.code, phase: r.phase, host: (all.find((p) => p.id === m?.host_id) ?? here[0]).name, fighters,
      watching: here.filter((p) => !(ring?.length ? ring.some((f) => f.id === p.id) : !watches(p))).map((p) => p.name),
    });
  }
  if (dead.length) await client.from("play_rooms").delete().in("id", dead);
  // Fights first, then whoever is waiting for somebody.
  return out.sort((a, b) => Number(b.phase === "fight") - Number(a.phase === "fight") || a.fighters.length - b.fighters.length);
}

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

/** Nobody's phone: the computer, or whoever shares a keyboard with somebody. */
const guest = (id: string | null) => id === CPU || id === P2;

/** `pal`: who the second person at the same keyboard wants to be. */
export async function start(ctx: Ctx, pal?: string) {
  const was = state(ctx);
  const fighting = inLine(ctx);
  if (!fighting.length) fail("nobody-fights");
  const here = new Set(fighting.map((p) => p.id));
  const known = was.queue.filter((id) => here.has(id));
  const fresh = shuffle(fighting.map((p) => p.id).filter((id) => !known.includes(id) && id !== was.winner));
  const line = [...known, ...fresh];
  const champion = pal ? ctx.me.id : was.winner && here.has(was.winner) ? was.winner : line.shift()!;
  if (pal && line.includes(champion)) line.splice(line.indexOf(champion), 1);
  // Two at one keyboard stay at it until they go back to the lobby, or somebody else is waiting.
  const again = was.fighters.find((f) => f.id === P2 && was.fighters.some((q) => q.id === ctx.me.id))?.look;
  const beside = pal ?? (ctx.room.phase === "done" && !line.length ? again : undefined);
  const rival = beside ? undefined : line.shift();

  // One of each. Anybody who has not chosen gets somebody nobody has.
  const taken = new Set(ctx.players.map((p) => p.assigned).filter(Boolean));
  const spare = shuffle(CAST.filter((c) => !taken.has(c.id)));
  const dress = (id: string): Fighter => {
    const p = ctx.players.find((x) => x.id === id)!;
    return { id, name: p.name, color: p.color, look: p.assigned && isCast(p.assigned) ? p.assigned : (spare.pop() ?? CAST[0]).id };
  };
  const a = dress(champion);
  const other = (CAST.find((c) => c.id === beside && c.id !== a.look) ?? spare.pop() ?? CAST.find((c) => c.id !== a.look)!);
  const b = rival ? dress(rival) : { id: beside ? P2 : CPU, name: beside ? "Player 2" : other.name, color: (a.color + 5) % 10, look: other.id };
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
  const next: State = { ...s, winner: guest(winner) ? null : winner, streak: s.streak + 1, queue: guest(loser) ? s.queue : [...s.queue, loser] };
  if (guest(winner)) next.streak = 0;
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
  // Anybody in the line can call for the next fight. Nobody wants to wait for the host with their gloves on.
  if (op === "next") {
    if (ctx.room.phase === "done" && !watches(ctx.me)) await start(ctx);
    return;
  }
  if (ctx.room.phase !== "fight") return;
  const s = state(ctx);
  const fights = (id: string) => s.fighters.some((f) => f.id === id);
  if (Date.now() < s.startAt) fail("phase");

  if (op === "lost") {
    // You can only throw in your own towel, or that of whoever has no phone here.
    const who = String(body.playerId ?? ctx.me.id);
    if (!fights(ctx.me.id) || !fights(who) || (who !== ctx.me.id && !guest(who))) fail("phase");
    return finish(ctx, who);
  }
  const { missing } = await marks(ctx);
  if (op === "here") {
    if (missing.has(ctx.me.id)) await mark(ctx, ctx.me.id, { t: "here" });
    return;
  }
  // A phone has gone quiet. It gets a chance to answer first.
  const target = String(body.playerId ?? "");
  if (target === ctx.me.id || guest(target) || !fights(target)) return;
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
    queue: s.queue.filter((id) => inLine(ctx).some((p) => p.id === id)),
    lost: live ? null : ((ctx.room.state as { lost?: string }).lost ?? null),
    streak: s.streak,
    asked: missing.has(ctx.me.id),
  };
}
