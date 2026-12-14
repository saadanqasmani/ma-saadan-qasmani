import "server-only";
import type { MafiaRole, MafiaView } from "../types";
import { check, fail, isHost, saveRoom, savePlayer, type Ctx } from "../server";
import { shuffle } from "../util";

/*
 * Mafia, phone only, no narrator needed.
 *
 * Roles are dealt in secret: one Mafia for exactly five players, two for any
 * more (Saadan's rule), one Doctor, one Policeman, everyone else a Civilian.
 *
 *   roles   everyone peeks at their card and taps Ready
 *   night   Mafia agree on a target, the Doctor saves one, the Policeman
 *           checks one (and sees the answer on their phone at once).
 *           Civilians tap a suspect too, so nobody can tell who is doing what.
 *   morning who died, or that the Doctor saved them
 *   day     everyone alive argues, then votes someone out (or skips)
 *   verdict who went, and what they were
 *
 * Town wins when every Mafia is gone. Mafia win when they are as many as
 * everyone else. Every tap is a play_guesses row for the current step, so
 * phones tapping at once never overwrite each other.
 */

type Tap = { t: "ready" | "kill" | "save" | "check" | "busy" | "vote"; target?: string };
type State = {
  roles: Record<string, MafiaRole>;
  alive: string[];
  night: number;
  checks: { night: number; target: string; isMafia: boolean }[];
  lastNight: MafiaView["lastNight"];
  lastDay: MafiaView["lastDay"];
  winner: "town" | "mafia" | null;
};

function state(ctx: Ctx): State {
  const s = ctx.room.state as Partial<State>;
  return {
    roles: s.roles ?? {},
    alive: s.alive ?? [],
    night: s.night ?? 0,
    checks: s.checks ?? [],
    lastNight: s.lastNight ?? null,
    lastDay: s.lastDay ?? null,
    winner: s.winner ?? null,
  };
}

export const mafiaCount = (players: number) => (players > 5 ? 2 : 1);

async function taps(ctx: Ctx) {
  const rows = (check(
    await ctx.db
      .from("play_guesses")
      .select("player_id,guess,created_at")
      .eq("room_id", ctx.room.id)
      .eq("round", ctx.room.round)
      .order("created_at", { ascending: true }),
  ) ?? []) as { player_id: string; guess: string }[];
  const latest = new Map<string, Tap>();
  for (const r of rows) {
    try {
      const v = JSON.parse(r.guess) as Tap;
      if (v && typeof v.t === "string") latest.set(r.player_id, v);
    } catch {
      // ignore a garbled tap
    }
  }
  return latest;
}

/** What a player has to do at night. */
const nightJob = (role: MafiaRole | undefined): Tap["t"] =>
  role === "mafia" ? "kill" : role === "doctor" ? "save" : role === "police" ? "check" : "busy";

function winnerOf(s: State): State["winner"] {
  const mafia = s.alive.filter((id) => s.roles[id] === "mafia").length;
  const town = s.alive.length - mafia;
  if (mafia === 0) return "town";
  if (mafia >= town) return "mafia";
  return null;
}

/** The target the Mafia agree on, if they do. */
function mafiaTarget(s: State, cast: Map<string, Tap>, force: boolean): string | null {
  const team = s.alive.filter((id) => s.roles[id] === "mafia");
  const picks = team.map((id) => cast.get(id)).filter((t) => t?.t === "kill").map((t) => t!.target!);
  if (!picks.length) return null;
  if (picks.length === team.length && picks.every((p) => p === picks[0])) return picks[0];
  if (!force) return null;
  // Forced with no agreement: the most picked, then the first.
  const count = new Map<string, number>();
  for (const p of picks) count.set(p, (count.get(p) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

async function claim(ctx: Ctx, from: string, to: string): Promise<boolean> {
  const claimed = check(
    await ctx.db
      .from("play_rooms")
      .update({ phase: to, round: ctx.room.round + 1, updated_at: new Date().toISOString() })
      .eq("id", ctx.room.id)
      .eq("phase", from)
      .eq("round", ctx.room.round)
      .select("id"),
  ) as { id: string }[];
  if (!claimed?.length) return false;
  ctx.room.phase = to;
  ctx.room.round += 1;
  return true;
}

async function finish(ctx: Ctx, s: State) {
  s.winner = winnerOf(s);
  if (!s.winner) return false;
  for (const p of ctx.players) {
    const won = s.roles[p.id] === "mafia" ? s.winner === "mafia" : s.winner === "town";
    if (won) await savePlayer(ctx, p.id, { score: p.score + 1 });
  }
  await saveRoom(ctx, { phase: "done", state: s });
  return true;
}

export async function start(ctx: Ctx) {
  const n = ctx.players.length;
  if (n < 5) fail("need-5");
  const order = shuffle(ctx.players.map((p) => p.id));
  const roles: Record<string, MafiaRole> = {};
  const m = mafiaCount(n);
  order.forEach((id, i) => {
    roles[id] = i < m ? "mafia" : i === m ? "doctor" : i === m + 1 ? "police" : "civilian";
  });
  const s: State = { roles, alive: order, night: 0, checks: [], lastNight: null, lastDay: null, winner: null };
  // Scores carry over between games; a win is a point.
  await saveRoom(ctx, { phase: "roles", round: ctx.room.round + 1, state: s });
}

async function toNight(ctx: Ctx, from: string) {
  const s = state(ctx);
  if (!(await claim(ctx, from, "night"))) return;
  s.night += 1;
  await saveRoom(ctx, { state: s });
}

async function endNight(ctx: Ctx, force = false) {
  const s = state(ctx);
  const cast = await taps(ctx);
  const waiting = s.alive.filter((id) => cast.get(id)?.t !== nightJob(s.roles[id]));
  const target = mafiaTarget(s, cast, force);
  if (!force && (waiting.length || !target)) return;

  const doctor = s.alive.find((id) => s.roles[id] === "doctor");
  const police = s.alive.find((id) => s.roles[id] === "police");
  const save = doctor ? cast.get(doctor)?.target ?? null : null;
  const looked = police ? cast.get(police)?.target ?? null : null;
  if (!(await claim(ctx, "night", "morning"))) return;

  if (looked) s.checks.push({ night: s.night, target: looked, isMafia: s.roles[looked] === "mafia" });
  const saved = Boolean(target && save === target);
  const died = target && !saved ? target : null;
  if (died) s.alive = s.alive.filter((id) => id !== died);
  s.lastNight = { night: s.night, died, saved };
  if (await finish(ctx, s)) return;
  await saveRoom(ctx, { state: s });
}

async function endDay(ctx: Ctx, force = false) {
  const s = state(ctx);
  const cast = await taps(ctx);
  const votes = s.alive.map((id) => cast.get(id)).filter((t) => t?.t === "vote") as Tap[];
  if (!force && votes.length < s.alive.length) return;
  if (!(await claim(ctx, "day", "verdict"))) return;

  const tally: Record<string, number> = {};
  for (const v of votes) tally[v.target ?? "skip"] = (tally[v.target ?? "skip"] ?? 0) + 1;
  const skips = tally.skip ?? 0;
  const ranked = Object.entries(tally)
    .filter(([k]) => k !== "skip")
    .sort((a, b) => b[1] - a[1]);
  const top = ranked[0];
  const tied = ranked.length > 1 && ranked[1][1] === top?.[1];
  const out = top && !tied && top[1] > skips ? top[0] : null;
  if (out) s.alive = s.alive.filter((id) => id !== out);
  s.lastDay = { out, role: out ? s.roles[out] : null, tally, tie: Boolean(tied) };
  if (await finish(ctx, s)) return;
  await saveRoom(ctx, { state: s });
}

async function tap(ctx: Ctx, t: Tap) {
  check(
    await ctx.db.from("play_guesses").insert({
      room_id: ctx.room.id,
      player_id: ctx.me.id,
      round: ctx.room.round,
      guess: JSON.stringify(t),
      correct: false,
    }),
  );
}

export async function act(ctx: Ctx, op: string, body: Record<string, unknown>) {
  const s = state(ctx);
  const phase = ctx.room.phase;
  const alive = s.alive.includes(ctx.me.id);
  const target = String(body.target ?? "");

  if (op === "ready") {
    if (phase !== "roles") fail("phase");
    await tap(ctx, { t: "ready" });
    const cast = await taps(ctx);
    if (ctx.players.every((p) => cast.has(p.id))) await toNight(ctx, "roles");
    return;
  }

  if (op === "night") {
    if (phase !== "night") fail("phase");
    if (!alive) fail("dead");
    const job = nightJob(s.roles[ctx.me.id]);
    if (!s.alive.includes(target)) fail("who");
    if (job === "kill" && s.roles[target] === "mafia") fail("own-team");
    if (job === "check" && target === ctx.me.id) fail("who");
    if (job === "check") {
      // One look a night: the first pick stands.
      const cast = await taps(ctx);
      if (cast.get(ctx.me.id)?.t === "check") fail("already");
    }
    await tap(ctx, { t: job, target });
    return endNight(ctx);
  }

  if (op === "vote") {
    if (phase !== "day") fail("phase");
    if (!alive) fail("dead");
    if (target !== "skip" && (!s.alive.includes(target) || target === ctx.me.id)) fail("who");
    await tap(ctx, { t: "vote", target });
    return endDay(ctx);
  }

  if (op === "force") {
    if (!isHost(ctx)) fail("host-only", 403);
    if (phase === "roles") return toNight(ctx, "roles");
    if (phase === "night") return endNight(ctx, true);
    if (phase === "day") return endDay(ctx, true);
    fail("phase");
  }

  if (op === "next") {
    if (!isHost(ctx)) fail("host-only", 403);
    if (phase === "morning") {
      await claim(ctx, "morning", "day");
      return;
    }
    if (phase === "verdict") return toNight(ctx, "verdict");
    fail("phase");
  }

  if (op === "end") {
    if (!isHost(ctx)) fail("host-only", 403);
    return saveRoom(ctx, { phase: "done", state: s });
  }

  fail("op");
}

export async function left(ctx: Ctx, playerId: string) {
  const s = state(ctx);
  if (!s.roles[playerId]) return;
  s.alive = s.alive.filter((id) => id !== playerId);
  if (ctx.room.phase !== "done" && (await finish(ctx, s))) return;
  await saveRoom(ctx, { state: s });
  if (ctx.room.phase === "roles") {
    const cast = await taps(ctx);
    if (ctx.players.every((p) => cast.has(p.id))) await toNight(ctx, "roles");
  }
  if (ctx.room.phase === "night") await endNight(ctx);
  if (ctx.room.phase === "day") await endDay(ctx);
}

export async function view(ctx: Ctx): Promise<MafiaView> {
  const s = state(ctx);
  const phase = ctx.room.phase as MafiaView["phase"];
  const me = ctx.me.id;
  const role = s.roles[me] ?? null;
  const over = phase === "done";
  const live = phase === "roles" || phase === "night" || phase === "day";
  const cast = live ? await taps(ctx) : new Map<string, Tap>();
  const mine = cast.get(me) ?? null;

  const team = role === "mafia" || over ? Object.keys(s.roles).filter((id) => s.roles[id] === "mafia") : [];
  const teamPicks: Record<string, string> = {};
  if (role === "mafia" && phase === "night") {
    for (const id of team) {
      const t = cast.get(id);
      if (t?.t === "kill" && t.target) teamPicks[id] = t.target;
    }
  }

  let checkNow: MafiaView["checkNow"] = null;
  if (role === "police" && phase === "night" && mine?.t === "check" && mine.target) {
    checkNow = { target: mine.target, isMafia: s.roles[mine.target] === "mafia" };
  }

  const doneIds =
    phase === "roles"
      ? ctx.players.filter((p) => cast.has(p.id)).map((p) => p.id)
      : phase === "night"
        ? s.alive.filter((id) => cast.get(id)?.t === nightJob(s.roles[id]))
        : phase === "day"
          ? s.alive.filter((id) => cast.get(id)?.t === "vote")
          : [];

  return {
    phase,
    night: s.night,
    myRole: role,
    alive: s.alive,
    team,
    teamPicks,
    myPick: mine?.target ?? (mine?.t === "ready" ? "ready" : null),
    checkNow,
    checks: role === "police" ? s.checks : [],
    done: doneIds,
    lastNight: s.lastNight,
    lastDay: s.lastDay,
    winner: s.winner,
    roles: over ? s.roles : s.lastDay?.out ? { [s.lastDay.out]: s.lastDay.role! } : {},
    mafiaCount: Object.values(s.roles).filter((r) => r === "mafia").length,
  };
}
