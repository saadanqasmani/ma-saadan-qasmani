import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { GAMES, MAX_PLAYERS, maxPlayers, type FightRoom, type GameId, type RoomView } from "./types";
import { isCast } from "./race/cast";
import { hashToken, newPlayerToken, nudge, randomInt } from "./util";
import * as who from "./games/who";
import * as cards from "./games/cards";
import * as never from "./games/never";
import * as truth from "./games/truth";
import * as mafia from "./games/mafia";
import * as run from "./games/run";
import * as fight from "./games/fight";
import * as race from "./games/race";

/*
 * The one place the game state is read and written.
 *
 * Every phone sends its own secret token with every call, and gets back a
 * view built for it alone: its own hand, never anyone else's; everyone's
 * character but its own. The tables have no public policy, so this filter
 * is not a courtesy of the interface; it is the only door.
 */

export type RoomRow = {
  id: string;
  code: string;
  game: GameId;
  phase: string;
  state: Record<string, unknown>;
  round: number;
  host_id: string | null;
  turn_player_id: string | null;
  updated_at: string;
};

export type PlayerRow = {
  id: string;
  room_id: string;
  name: string;
  token_hash: string;
  color: number;
  seat: number;
  written: string | null;
  assigned: string | null;
  assigned_from: string | null;
  finished_at: string | null;
  place: number | null;
  round_points: number;
  score: number;
  hand: number[];
  joined_at: string;
  /** When their phone last asked for the room. See CLOSED. */
  seen_at?: string;
};

export type Ctx = {
  db: SupabaseClient;
  room: RoomRow;
  players: PlayerRow[];
  me: PlayerRow;
};

export class PlayError extends Error {
  constructor(public code: string, public status = 400) {
    super(code);
  }
}

export function fail(code: string, status = 400): never {
  throw new PlayError(code, status);
}

function db(): SupabaseClient {
  const client = getSupabaseServerClient();
  if (!client) fail("offline", 503);
  return client;
}

export function check<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) fail(`db: ${result.error.message}`, 500);
  return result.data;
}

function cleanName(raw: unknown): string {
  const name = String(raw ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 16);
  if (!name) fail("name");
  return name;
}

async function loadRoom(client: SupabaseClient, code: string): Promise<RoomRow> {
  const room = check(await client.from("play_rooms").select("*").eq("code", code).maybeSingle()) as RoomRow | null;
  if (!room) fail("no-room", 404);
  return room;
}

async function loadPlayers(client: SupabaseClient, roomId: string): Promise<PlayerRow[]> {
  const rows = check(
    await client.from("play_players").select("*").eq("room_id", roomId).order("joined_at", { ascending: true }),
  ) as PlayerRow[];
  return rows ?? [];
}

async function context(code: string, token: string): Promise<Ctx> {
  const client = db();
  const room = await loadRoom(client, String(code ?? "").toLowerCase());
  const players = await loadPlayers(client, room.id);
  const hash = await hashToken(String(token ?? ""));
  const me = players.find((p) => p.token_hash === hash);
  if (!me) fail("not-in-room", 403);
  return { db: client, room, players, me };
}

export async function saveRoom(ctx: Ctx, patch: Partial<RoomRow>) {
  check(
    await ctx.db
      .from("play_rooms")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", ctx.room.id),
  );
  Object.assign(ctx.room, patch);
}

export async function savePlayer(ctx: Ctx, id: string, patch: Partial<PlayerRow>) {
  check(await ctx.db.from("play_players").update(patch).eq("id", id));
  const row = ctx.players.find((p) => p.id === id);
  if (row) Object.assign(row, patch);
}

/* --- who is still here --------------------------------------------------- */

/** A phone that said goodbye is stamped this far in the past, so a shut page reads differently from a locked phone. */
const CLOSED = 365 * 24 * 3600 * 1000;
/** Long enough to reload the page. */
const SHUT_MS = 30_000;
/** A locked phone keeps its seat this long before a game, and much longer during one: people talk with the phone on the table. */
const AWAY_MS = { lobby: 3 * 60_000, game: 10 * 60_000 };
const HOST_AWAY_MS = 60_000;
const STAMP_MS = 10_000;

function absent(p: Pick<PlayerRow, "seen_at">, phase: string): "shut" | "away" | null {
  if (!p.seen_at) return null;
  const quiet = Date.now() - Date.parse(p.seen_at);
  if (quiet > CLOSED / 2) return quiet - CLOSED > SHUT_MS ? "shut" : null;
  return quiet > (phase === "lobby" ? AWAY_MS.lobby : AWAY_MS.game) ? "away" : null;
}

/**
 * Notes that this phone is here, gives up the seats of those who are not, and
 * passes the host on. `awake` is how long this phone has been watching: when
 * everybody's was locked, the first one back must not throw out the rest.
 */
async function presence(ctx: Ctx, awake: number): Promise<boolean> {
  if (!ctx.me.seen_at) return false;
  const now = Date.now();
  if (now - Date.parse(ctx.me.seen_at) > STAMP_MS) await savePlayer(ctx, ctx.me.id, { seen_at: new Date(now).toISOString() });
  let changed = false;
  for (const p of ctx.players.filter((o) => o.id !== ctx.me.id)) {
    const why = absent(p, ctx.room.phase);
    if (why === "shut" || (why === "away" && awake > 60_000)) changed = (await leave(ctx, p.id, p.seen_at)) || changed;
  }
  // Somebody reloading the page is still here.
  const here = (p: PlayerRow) => {
    const quiet = now - Date.parse(p.seen_at ?? "");
    return (quiet > CLOSED / 2 ? quiet - CLOSED : quiet) < HOST_AWAY_MS;
  };
  const host = ctx.players.find((p) => p.id === ctx.room.host_id);
  if (awake > 20_000 && (!host || !here(host))) {
    await saveRoom(ctx, { host_id: (ctx.players.find(here) ?? ctx.me).id });
    changed = true;
  }
  return changed;
}

export function isHost(ctx: Ctx): boolean {
  return ctx.room.host_id === ctx.me.id;
}

export function requireHost(ctx: Ctx) {
  if (!isHost(ctx)) fail("host-only", 403);
}

/** Players in seat order, for turns. */
export function bySeat(players: PlayerRow[]): PlayerRow[] {
  return [...players].sort((a, b) => a.seat - b.seat || a.joined_at.localeCompare(b.joined_at));
}

function freeColor(players: PlayerRow[]): number {
  const used = new Set(players.map((p) => p.color));
  for (let i = 0; i < MAX_PLAYERS; i += 1) if (!used.has(i)) return i;
  return players.length % MAX_PLAYERS;
}

function joinableMidGame(game: GameId): boolean {
  return game === "cards" || game === "truth" || game === "never" || game === "fight" || game === "run";
}

/** Games where everybody picks one of the friends to be. */
function hasCast(game: GameId): boolean {
  return game === "race" || game === "fight";
}

/* --- views -------------------------------------------------------------- */

async function view(ctx: Ctx): Promise<RoomView> {
  const base: RoomView = {
    room: {
      id: ctx.room.id,
      code: ctx.room.code,
      game: ctx.room.game,
      phase: ctx.room.phase,
      round: ctx.room.round,
      hostId: ctx.room.host_id,
    },
    meId: ctx.me.id,
    players: ctx.players.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      score: p.score,
      isHost: p.id === ctx.room.host_id,
      ...(hasCast(ctx.room.game) && p.assigned ? { look: p.assigned } : {}),
      ...(ctx.room.game === "fight" ? fight.place(ctx, p) : {}),
    })),
  };
  if (ctx.room.game === "fight" && fight.isTag(ctx.room)) base.room.tag = true;
  if (ctx.room.phase === "lobby") return base;
  switch (ctx.room.game) {
    case "who":
      base.who = await who.view(ctx);
      break;
    case "cards":
      base.cards = await cards.view(ctx);
      break;
    case "never":
      base.never = await never.view(ctx);
      break;
    case "truth":
      base.truth = await truth.view(ctx);
      break;
    case "mafia":
      base.mafia = await mafia.view(ctx);
      break;
    case "run":
      base.run = await run.view(ctx);
      break;
    case "race":
      base.race = await race.view(ctx);
      break;
    case "fight":
      base.fight = await fight.view(ctx);
      break;
  }
  return base;
}

/* --- the calls ---------------------------------------------------------- */

type Body = Record<string, unknown>;
type Result = { view?: RoomView; token?: string; code?: string; now?: number };

/**
 * One standing room per game. Walking in creates it if it is not there, and
 * a room nobody has touched for six hours is swept clean on the way in, so
 * last weekend's players are not still sitting in it.
 */
async function openRoom(client: SupabaseClient, game: GameId): Promise<RoomRow> {
  const existing = check(await client.from("play_rooms").select("*").eq("code", game).maybeSingle()) as RoomRow | null;
  const stale = Date.now() - 6 * 3600 * 1000;
  if (existing && new Date(existing.updated_at).getTime() >= stale) return existing;
  if (existing) await client.from("play_rooms").delete().eq("id", existing.id);
  const made = await client.from("play_rooms").insert({ code: game, game }).select("*").maybeSingle();
  if (made.error) {
    // Two people walked in at once; the other one made it.
    return loadRoom(client, game);
  }
  return made.data as RoomRow;
}

/** A room with nothing going on in it. The fights remember how many a side they were. */
const blank = (room: RoomRow): Record<string, unknown> => (room.game === "fight" && fight.isTag(room) ? { tag: true } : {});

/** Two to a fight, so there can be as many rooms as there are pairs. */
async function fightRoom(client: SupabaseClient, body: Body): Promise<RoomRow> {
  const code = String(body.code ?? "").toLowerCase();
  if (!body.create) {
    if (!fight.CODE.test(code)) fail("no-room", 404);
    return loadRoom(client, code);
  }
  for (let i = 0; i < 4; i += 1) {
    const made = await client.from("play_rooms").insert({ code: fight.newCode(randomInt), game: "fight" }).select("*").maybeSingle();
    if (!made.error && made.data) return made.data as RoomRow;
  }
  return fail("server", 500);
}

async function join(body: Body): Promise<Result> {
  const client = db();
  const game = String(body.game ?? body.code ?? "").toLowerCase() as GameId;
  if (!GAMES.some((g) => g.id === game)) fail("game");
  cleanName(body.name);
  const room = game === "fight" ? await fightRoom(client, body) : await openRoom(client, game);
  if ((game === "race" && race.abandoned(room)) || (game === "fight" && fight.abandoned(room))) {
    check(await client.from("play_rooms").update({ phase: "lobby", state: blank(room) }).eq("id", room.id));
    Object.assign(room, { phase: "lobby", state: blank(room) });
  }
  let players = await loadPlayers(client, room.id);
  if (game === "run") players = await run.reclaim(client, room, players);
  if (game !== "fight" && players.length && players.every((p) => absent(p, room.phase))) {
    // Nobody left but ghosts: a fresh room.
    check(await client.from("play_players").delete().eq("room_id", room.id));
    const clean = { phase: "lobby", state: {}, host_id: null, turn_player_id: null };
    check(await client.from("play_rooms").update(clean).eq("id", room.id));
    Object.assign(room, clean);
    players = [];
  }
  const name = cleanName(body.name);
  const token = String(body.token ?? "");

  // Already in: same phone, or the same name on a new phone. Friends only,
  // so a name is enough to take your seat back.
  const hash = token ? await hashToken(token) : "";
  let me = players.find((p) => hash && p.token_hash === hash) ?? null;
  let issued: string | undefined;
  if (!me) {
    const byName = players.find((p) => p.name.toLowerCase() === name.toLowerCase());
    issued = newPlayerToken();
    if (byName) {
      check(await client.from("play_players").update({ token_hash: await hashToken(issued) }).eq("id", byName.id));
      me = byName;
    } else {
      if (players.length >= maxPlayers(game)) fail("full");
      if (room.phase !== "lobby" && !joinableMidGame(room.game) && !(game === "race" && room.phase === "done")) fail("started");
      const seat = players.reduce((max, p) => Math.max(max, p.seat), -1) + 1;
      me = check(
        await client
          .from("play_players")
          .insert({ room_id: room.id, name, token_hash: await hashToken(issued), color: freeColor(players), seat, ...(game === "fight" ? fight.seatFor(players, Boolean(body.watch), fight.isTag(room)) : {}) })
          .select("*")
          .single(),
      ) as PlayerRow;
      // Two knocks at once (a phone on bad signal, say) must not seat one person twice.
      const first = (await loadPlayers(client, room.id))
        .filter((p) => p.name.toLowerCase() === name.toLowerCase())
        .sort((x, y) => x.joined_at.localeCompare(y.joined_at) || x.id.localeCompare(y.id))[0];
      if (first && first.id !== me.id) {
        check(await client.from("play_players").update({ token_hash: await hashToken(issued) }).eq("id", first.id));
        check(await client.from("play_players").delete().eq("id", me.id));
        me = first;
      }
      if (!players.some((p) => p.id === me!.id)) players.push(me);
      if (game === "run") {
        // Two people can take the last lane at once: whoever sat down later gives it back.
        const seated = await loadPlayers(client, room.id);
        if (seated.findIndex((p) => p.id === me!.id) >= maxPlayers(game)) {
          await client.from("play_players").delete().eq("id", me.id);
          fail("full");
        }
      }
      if (room.phase !== "lobby") {
        const ctx: Ctx = { db: client, room, players, me };
        if (room.game === "cards") await cards.joined(ctx);
      }
    }
  }
  if (!room.host_id || !players.some((p) => p.id === room.host_id)) {
    check(await client.from("play_rooms").update({ host_id: me.id }).eq("id", room.id));
    room.host_id = me.id;
  }
  check(await client.from("play_rooms").update({ updated_at: new Date().toISOString() }).eq("id", room.id));

  const ctx: Ctx = { db: client, room, players, me };
  if (me.seen_at) await savePlayer(ctx, me.id, { seen_at: new Date().toISOString() });
  await nudge(room.id);
  return { view: await view(ctx), token: issued ?? token, code: room.code };
}

/** Who is sitting in each room, for the lobby. Names only. */
async function rooms(): Promise<Result & { rooms: Record<string, { phase: string; players: string[] }>; fights: FightRoom[] }> {
  const client = db();
  const rows = check(await client.from("play_rooms").select("id,code,phase,updated_at")) as RoomRow[];
  const stale = Date.now() - 6 * 3600 * 1000;
  const fights = await fight.rooms(client, (rows ?? []).filter((r) => fight.CODE.test(r.code)));
  const live = (rows ?? []).filter((r) => GAMES.some((g) => g.id === r.code && g.id !== "fight") && new Date(r.updated_at).getTime() >= stale);
  const out: Record<string, { phase: string; players: string[] }> = {};
  if (fights.length) {
    out.fight = { phase: fights.some((f) => f.phase === "fight") ? "fight" : "lobby", players: fights.flatMap((f) => [...f.fighters.map((p) => p.name), ...f.watching]) };
  }
  if (!live.length) return { rooms: out, fights };
  const people = check(
    await client.from("play_players").select("*").in("room_id", live.map((r) => r.id)),
  ) as PlayerRow[];
  for (const r of live) {
    out[r.code] = { phase: r.phase, players: (people ?? []).filter((p) => p.room_id === r.id && !absent(p, r.phase)).map((p) => p.name) };
  }
  return { rooms: out, fights };
}

/** With `seenAt`, only if they have not turned up since. False if they stayed, or somebody else saw them out first. */
async function leave(ctx: Ctx, playerId: string, seenAt?: string): Promise<boolean> {
  const row = ctx.db.from("play_players").delete().eq("id", playerId);
  const out = check(await (seenAt ? row.eq("seen_at", seenAt) : row).select("id")) as { id: string }[];
  if (!out.length) return false;
  ctx.players = ctx.players.filter((p) => p.id !== playerId);
  if (ctx.room.host_id === playerId) {
    await saveRoom(ctx, { host_id: (ctx.players.find((p) => !(ctx.room.game === "fight" && fight.watches(p))) ?? ctx.players[0])?.id ?? null });
  }
  if (!ctx.players.length) {
    await ctx.db.from("play_rooms").delete().eq("id", ctx.room.id);
    return true;
  }
  if (ctx.room.phase !== "lobby") {
    if (ctx.room.game === "who") await who.left(ctx, playerId);
    if (ctx.room.game === "cards") await cards.left(ctx, playerId);
    if (ctx.room.game === "never") await never.left(ctx, playerId);
    if (ctx.room.game === "truth") await truth.left(ctx, playerId);
    if (ctx.room.game === "mafia") await mafia.left(ctx, playerId);
    if (ctx.room.game === "run") await run.left(ctx);
    if (ctx.room.game === "race") await race.left(ctx);
    if (ctx.room.game === "fight") await fight.left(ctx, playerId);
  }
  return true;
}

async function roomOp(op: string, body: Body): Promise<Result> {
  const ctx = await context(String(body.code ?? ""), String(body.token ?? ""));

  if (op === "view") {
    if (ctx.room.game === "fight") {
      // Anybody whose phone went dark gives up their place, so nobody waits for a ghost.
      const { gone, host } = await fight.seen(ctx);
      for (const id of gone) await leave(ctx, id);
      if (host) await saveRoom(ctx, { host_id: host });
      if (gone.length || host) await nudge(ctx.room.id);
    } else if (await presence(ctx, Number(body.awake) || 0)) await nudge(ctx.room.id);
    return { view: await view(ctx) };
  }

  if (op === "bye") {
    // The page was shut, or is being reloaded. The others find out soon enough.
    if (ctx.me.seen_at) await savePlayer(ctx, ctx.me.id, { seen_at: new Date(Date.now() - CLOSED).toISOString() });
    return {};
  }

  if (op === "leave") {
    await leave(ctx, ctx.me.id);
    await nudge(ctx.room.id);
    return {};
  }

  if (op === "kick") {
    requireHost(ctx);
    const target = String(body.playerId ?? "");
    if (target === ctx.me.id || !ctx.players.some((p) => p.id === target)) fail("kick");
    await leave(ctx, target);
  } else if (op === "start") {
    requireHost(ctx);
    const min = GAMES.find((g) => g.id === ctx.room.game)?.min ?? 2;
    if (ctx.players.length < min) fail(`need-${min}`);
    // Two people at one keyboard: who the second of them is.
    const pal = String(body.pal ?? "");
    await startGame(ctx, false, isCast(pal) ? pal : undefined);
  } else if (op === "look" && hasCast(ctx.room.game)) {
    await (ctx.room.game === "fight" ? fight.dress : race.pick)(ctx, String(body.look ?? ""));
  } else if (op === "seat" && ctx.room.game === "fight") {
    await fight.seat(ctx, Boolean(body.watch));
  } else if (op === "tag" && ctx.room.game === "fight") {
    requireHost(ctx);
    await fight.setTag(ctx, Boolean(body.on));
  } else if (op === "team" && ctx.room.game === "fight") {
    await fight.join(ctx, body.team === 1 ? 1 : 0);
  } else if (op === "again") {
    // Restart: same players, scores back to zero.
    requireHost(ctx);
    await startGame(ctx, ctx.room.game === "run");
  } else if (op === "lobby") {
    // End game: everyone back to the room, still sitting together.
    requireHost(ctx);
    await saveRoom(ctx, { phase: "lobby", state: blank(ctx.room), turn_player_id: null });
  } else {
    if (ctx.room.phase === "lobby") fail("not-started");
    switch (ctx.room.game) {
      case "who":
        await who.act(ctx, op, body);
        break;
      case "cards":
        await cards.act(ctx, op, body);
        break;
      case "never":
        await never.act(ctx, op, body);
        break;
      case "truth":
        await truth.act(ctx, op, body);
        break;
      case "mafia":
        await mafia.act(ctx, op, body);
        break;
      case "run":
        // Phones report in every few seconds; only real news wakes the others.
        if (!(await run.act(ctx, op, body))) return { view: await view(ctx) };
        break;
      case "race":
        await race.act(ctx, op, body);
        break;
      case "fight":
        await fight.act(ctx, op, body);
        break;
    }
  }

  await nudge(ctx.room.id);
  return { view: await view(ctx) };
}

async function startGame(ctx: Ctx, again = false, pal?: string) {
  // A fresh game starts its rounds from 1 again, so last game's taps go.
  check(await ctx.db.from("play_guesses").delete().eq("room_id", ctx.room.id));
  check(await ctx.db.from("play_plays").delete().eq("room_id", ctx.room.id));
  switch (ctx.room.game) {
    case "who":
      return who.start(ctx, again);
    case "cards":
      return cards.start(ctx);
    case "never":
      return never.start(ctx);
    case "truth":
      return truth.start(ctx);
    case "mafia":
      return mafia.start(ctx);
    case "run":
      return run.start(ctx, !again);
    case "race":
      return race.start(ctx);
    case "fight":
      return fight.start(ctx, pal);
  }
}

export async function handle(body: Body): Promise<Result> {
  const op = String(body.op ?? "");
  if (op === "join") return join(body);
  if (op === "rooms") return rooms();
  // The race starts by the server's clock, so the phones ask what it says.
  if (op === "time") return { now: Date.now() };
  return roomOp(op, body);
}
