import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Lines, RunQuiz, RunView } from "../types";
import { loadFriends, personFor } from "../friends";
import { ASK_MS, LANE_ORDER, SLOT_MS, potAt } from "../run";
import { bySeat, check, fail, requireHost, saveRoom, savePlayer, type Ctx, type PlayerRow, type RoomRow } from "../server";
import { randomInt, shuffle } from "../util";

/*
 * Don't Get Cooked.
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
 *
 * Trivia answers are one play_plays row per player per race, so two phones
 * answering at once never write over each other.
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

type State = { seed: number; startAt: number; lanes: Record<string, number>; winner: string | null; quiz: Asked[]; quizFrom: number; tags: Record<string, string>; lines: Record<string, Lines> };

function state(ctx: Ctx): State {
  const s = ctx.room.state as Partial<State>;
  return { seed: s.seed ?? 1, startAt: s.startAt ?? 0, lanes: s.lanes ?? {}, winner: s.winner ?? null, quiz: s.quiz ?? [], quizFrom: s.quizFrom ?? 0, tags: s.tags ?? {}, lines: s.lines ?? {} };
}

type Asked = { q: string; options: string[]; answer: number; note: string | null; about: string[] };
const QUIZ_LENGTH = 4;

/** Half about people in the room when there are any, half what the group voted. */
function pickQuestions(friends: NonNullable<Awaited<ReturnType<typeof loadFriends>>>, players: PlayerRow[]): Asked[] {
  const here = new Map(players.map((p) => [personFor(friends, p.name)?.name.toLowerCase(), p.id]));
  const good = friends.questions
    .filter((q) => q.options.includes(q.answer))
    .map((q) => ({ ...q, ids: q.kind === "vote" ? [] : (q.about ?? []).flatMap((n) => here.get(n.toLowerCase()) ?? []) }));
  const votes = shuffle(good.filter((q) => q.kind === "vote"));
  const facts = shuffle(good.filter((q) => q.kind !== "vote"));
  facts.sort((a, b) => Number(b.ids.length > 0) - Number(a.ids.length > 0));
  const half = Math.ceil(QUIZ_LENGTH / 2);
  const mix = [...facts.slice(0, half), ...votes.slice(0, half), ...facts.slice(half), ...votes.slice(half)].slice(0, QUIZ_LENGTH);
  return shuffle(mix).map((q) => {
    const options = shuffle(q.options);
    return { q: q.q, options, answer: options.indexOf(q.answer), note: q.note ?? null, about: q.ids };
  });
}

/** A fresh start opens with trivia; "race again" goes straight to the gun. */
export async function start(ctx: Ctx, trivia: boolean) {
  const friends = await loadFriends(ctx.db);
  const quiz = trivia && friends && ctx.players.length > 1 ? pickQuestions(friends, ctx.players) : [];
  const tags: State["tags"] = {};
  const lines: State["lines"] = {};
  for (const p of ctx.players) {
    const person = friends && personFor(friends, p.name);
    if (person?.nick) tags[p.id] = person.nick;
    // Nobody gets arrested here. There is a pot.
    if (person?.lines) lines[p.id] = { ...person.lines, out: person.lines.out?.replace("arrested", "cooked") };
  }
  // A moment for the street to load before the first question.
  const quizFrom = Date.now() + 3000;
  const startAt = quiz.length ? quizFrom + quiz.length * SLOT_MS + 5000 : Date.now() + LEAD_MS;
  const lanes: Record<string, number> = {};
  bySeat(ctx.players).forEach((p, i) => {
    lanes[p.id] = LANE_ORDER[i % LANE_ORDER.length];
  });
  await Promise.all(
    ctx.players.map((p) =>
      savePlayer(ctx, p.id, { finished_at: null, round_points: 0, written: new Date(startAt).toISOString() }),
    ),
  );
  const s: State = { seed: 1 + randomInt(1_000_000), startAt, lanes, winner: null, quiz, quizFrom, tags, lines };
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
  if (!["beat", "out", "answer", "skip"].includes(op)) fail("op");
  // A late message from the race before this one.
  if (Number(body.race) !== ctx.room.round) return false;

  const s = state(ctx);
  const now = Date.now();
  const metres = metresOf(body.metres);
  const running = ctx.me.id in s.lanes && !ctx.me.finished_at && ctx.room.phase === "racing";

  if (op === "answer") {
    if (running) await answer(ctx, s, now, Number(body.question), Number(body.choice));
    return false;
  }

  if (op === "skip") {
    requireHost(ctx);
    if (ctx.room.phase !== "racing" || !s.quiz.length || s.startAt - now <= LEAD_MS) return false;
    const startAt = now + LEAD_MS;
    // Questions not reached yet were never asked.
    const asked = Math.max(0, Math.ceil((now - s.quizFrom) / SLOT_MS));
    await saveRoom(ctx, { state: { ...s, startAt, quiz: s.quiz.slice(0, asked) } });
    await Promise.all(ctx.players.map((p) => savePlayer(ctx, p.id, { written: new Date(startAt).toISOString() })));
    return true;
  }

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

type PlayRow = { id: string; player_id: string; cards: number[] };

async function plays(ctx: Ctx): Promise<PlayRow[]> {
  return (check(await ctx.db.from("play_plays").select("id,player_id,cards").eq("room_id", ctx.room.id).eq("round", ctx.room.round)) as PlayRow[]) ?? [];
}

const closesAt = (s: State, i: number) => Math.min(s.quizFrom + i * SLOT_MS + ASK_MS, s.startAt - 5000);

/** First answer counts, and only while the question is up. */
async function answer(ctx: Ctx, s: State, now: number, i: number, choice: number) {
  const q = s.quiz[i];
  if (!q || !Number.isInteger(choice) || choice < 0 || choice >= q.options.length || q.about.includes(ctx.me.id)) fail("op");
  // A little grace for a tap that spent a moment in the air.
  if (now < s.quizFrom + i * SLOT_MS - 500 || now > closesAt(s, i) + 300) return;
  const mine = (await plays(ctx)).find((p) => p.player_id === ctx.me.id);
  const cards = mine?.cards ?? s.quiz.map(() => -1);
  if (cards[i] >= 0) return;
  cards[i] = choice;
  if (mine) check(await ctx.db.from("play_plays").update({ cards }).eq("id", mine.id));
  else check(await ctx.db.from("play_plays").insert({ room_id: ctx.room.id, player_id: ctx.me.id, round: ctx.room.round, cards }));
}

async function quizView(ctx: Ctx, s: State): Promise<RunQuiz | null> {
  if (!s.quiz.length) return null;
  const rows = await plays(ctx);
  const now = Date.now();
  const points: Record<string, number> = {};
  const questions = s.quiz.map((q, i) => {
    const closed = now >= closesAt(s, i);
    const picks: Record<string, number> = {};
    for (const id of Object.keys(s.lanes)) {
      const pick = rows.find((r) => r.player_id === id)?.cards[i] ?? -1;
      if (closed && pick >= 0) picks[id] = pick;
      if (closed && (pick === q.answer || q.about.includes(id))) points[id] = (points[id] ?? 0) + 1;
    }
    const mine = rows.find((r) => r.player_id === ctx.me.id)?.cards[i] ?? -1;
    return { q: q.q, options: q.options, answer: closed ? q.answer : null, note: closed ? q.note : null, aboutMe: q.about.includes(ctx.me.id), myPick: mine >= 0 ? mine : null, picks };
  });
  return { from: s.quizFrom, questions, points };
}

export async function left(ctx: Ctx) {
  await finish(ctx);
}

export async function view(ctx: Ctx): Promise<RunView> {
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
    quiz: await quizView(ctx, s),
    tags: s.tags,
    lines: s.lines,
    metres: ctx.me.round_points,
    out,
    winnerId: s.winner,
  };
}
