"use client";

import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FightRoom, GameId, Lounge, RoomView } from "@/lib/play/types";

export type Realtime = { url: string; key: string } | null;

let client: SupabaseClient | null = null;
export function realtimeClient(cfg: Realtime): SupabaseClient | null {
  if (!cfg) return null;
  if (!client) client = createClient(cfg.url, cfg.key, { auth: { persistSession: false } });
  return client;
}

export async function call<T = { view?: RoomView; token?: string }>(body: Record<string, unknown>): Promise<T> {
  const res = await fetch("/api/play", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw Object.assign(new Error(data.error || `http-${res.status}`), { status: res.status });
  return data;
}

/** The server's clock against ours: the quickest of a few answers is the truest. */
export async function clockOffset(): Promise<number> {
  let best = { rtt: Infinity, off: 0 };
  for (let i = 0; i < 4; i += 1) {
    try {
      const a = Date.now();
      const { now } = await call<{ now: number }>({ op: "time" });
      const b = Date.now();
      if (b - a < best.rtt) best = { rtt: b - a, off: now - (a + b) / 2 };
    } catch {
      // the next one may get through
    }
  }
  return best.off;
}

export const ERRORS: Record<string, string> = {
  full: "That room is full.",
  started: "A game is running in there. Open another room, or wait for the next one!",
  "host-only": "Only the host can do that 👑",
  "need-2": "Need at least 2 players.",
  "need-3": "Need at least 3 players for this one.",
  "need-5": "Mafia needs at least 5 players.",
  "pick-exact": "Pick exactly the number of names shown.",
  "nobody-answered": "Nobody has answered yet.",
  "no-vote": "Nothing for you to guess this time.",
  dead: "You're out. Watch quietly 👻",
  "own-team": "That's your own partner!",
  who: "Pick someone who's still in.",
  "not-everyone-wrote": "Not everyone has written yet.",
  "nobody-played": "Nobody has played a card yet.",
  already: "You've already done that.",
  name: "Type a name first.",
  empty: "Type something first.",
  "not-your-turn": "Not your turn!",
  taken: "Two people already have that one!",
  "no-room": "That room has closed.",
  "nobody-fights": "Somebody has to fight. Take a seat!",
  offline: "The game server isn't connected.",
};

export function errorText(e: unknown): string {
  const code = e instanceof Error ? e.message : String(e);
  return ERRORS[code] ?? "Something went wrong. Try again.";
}

/** A mouse and a keyboard, rather than thumbs. */
export function useKeys(): boolean {
  const [on, setOn] = useState(() => window.matchMedia("(hover: hover) and (pointer: fine)").matches);
  useEffect(() => {
    const q = window.matchMedia("(hover: hover) and (pointer: fine)");
    const set = () => setOn(q.matches);
    q.addEventListener("change", set);
    return () => q.removeEventListener("change", set);
  }, []);
  return on;
}

export type Online = { name: string; room: GameId | null; code: string | null; color: number };
export type Invitation = { from: string; code: string; id: number };
export const FIGHT_CODE = /^fight-[a-z0-9]{5}$/;

/** Who is online, and which room they are in, over a presence channel. Invitations go the same way. */
export function usePresence(cfg: Realtime, name: string | null, room: GameId | null, code: string | null, color: number) {
  const [online, setOnline] = useState<Online[]>([]);
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const channel = useRef<RealtimeChannel | null>(null);
  const where = useRef<Omit<Online, "name">>({ room, code, color });

  useEffect(() => {
    const sb = realtimeClient(cfg);
    if (!sb || !name) return;
    const ch = sb.channel("play-lobby", { config: { presence: { key: name.toLowerCase() } } });
    channel.current = ch;
    ch.on("presence", { event: "sync" }, () => {
      const state = ch.presenceState<Online>();
      const list = Object.values(state)
        .map((metas) => metas[metas.length - 1])
        .filter(Boolean)
        .map((m) => ({ name: m.name, room: m.room ?? null, code: m.code ?? null, color: m.color ?? 0 }));
      setOnline(list);
    });
    ch.on("broadcast", { event: "invite" }, ({ payload }) => {
      const p = payload as { to?: unknown; from?: unknown; code?: unknown };
      if (String(p.to).toLowerCase() !== name.toLowerCase() || !FIGHT_CODE.test(String(p.code))) return;
      setInvitation({ from: String(p.from).slice(0, 16), code: String(p.code), id: Date.now() });
    });
    ch.subscribe((status) => {
      if (status === "SUBSCRIBED") void ch.track({ ...where.current, name });
    });
    return () => {
      channel.current = null;
      void sb.removeChannel(ch);
    };
  }, [cfg, name]);

  useEffect(() => {
    where.current = { room, code, color };
    if (channel.current && name) void channel.current.track({ name, room, code, color });
  }, [name, room, code, color]);

  const invite = useCallback((to: string, where_: string) => {
    void channel.current?.send({ type: "broadcast", event: "invite", payload: { to, from: name, code: where_ } });
  }, [name]);
  const answered = useCallback(() => setInvitation(null), []);
  return { online, invite, invitation, answered };
}

/** The lobby's view of the rooms: who is sitting where, and what's running. */
export function useRooms(enabled: boolean) {
  const [rooms, setRooms] = useState<Record<string, Lounge>>({});
  const [fights, setFights] = useState<FightRoom[] | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const load = async () => {
      try {
        const data = await call<{ rooms: Record<string, Lounge>; fights?: FightRoom[] }>({ op: "rooms" });
        if (alive) { setRooms(data.rooms ?? {}); setFights(data.fights ?? []); }
      } catch {
        // try again on the next tick
      }
    };
    void load();
    const t = setInterval(load, 4000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [enabled]);
  return { rooms, fights };
}

const tokenKey = (code: string) => `play:token:${code}`;

/** Walks out of a room for good, from outside it. */
export async function walkOut(code: string) {
  const token = localStorage.getItem(tokenKey(code));
  localStorage.removeItem(tokenKey(code));
  if (token) await call({ op: "leave", code, token }).catch(() => undefined);
}

/** Opens a new room and sits down in it. */
export async function openRoom(name: string, game: GameId, tag = false): Promise<string> {
  const { code, token } = await call<{ code: string; token: string }>({ op: "join", game, create: true, name });
  localStorage.setItem(tokenKey(code), token);
  if (tag) await call({ op: "tag", code, token, on: true });
  return code;
}

/**
 * Being in a room: joins on mount, then keeps the view fresh. A broadcast
 * ping from the server triggers a refetch at once; a slow poll covers the
 * case where the ping never arrives.
 */
export function useRoom(cfg: Realtime, game: GameId, code: string, watch: boolean, fresh: boolean, name: string, onKicked: (why?: string) => void) {
  const [view, setView] = useState<RoomView | null>(null);
  const [busy, setBusy] = useState(false);
  const token = useRef<string | null>(null);
  const kicked = useRef(onKicked);
  useEffect(() => {
    kicked.current = onKicked;
  }, [onKicked]);
  const [live, setLive] = useState(false);
  /** Since when this phone has been watching without a break. */
  const woke = useRef(0);

  const refresh = useCallback(async () => {
    if (!token.current) return;
    try {
      const data = await call({ op: "view", code, token: token.current, awake: Date.now() - woke.current });
      if (data.view) setView(data.view);
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status === 403 || status === 404) kicked.current("You were away, so your seat was given up. Walk back in!");
    }
  }, [code]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const saved = typeof window !== "undefined" ? localStorage.getItem(tokenKey(code)) : null;
        const data = await call({ op: "join", game, code, watch, fresh, name, token: saved ?? undefined });
        if (!alive) return;
        if (data.token) {
          token.current = data.token;
          localStorage.setItem(tokenKey(code), data.token);
        }
        if (data.view) setView(data.view);
      } catch (e) {
        if (alive) kicked.current(errorText(e));
      }
    })();
    return () => {
      alive = false;
    };
  }, [game, code, watch, fresh, name]);

  const roomId = view?.room.id;
  useEffect(() => {
    const sb = realtimeClient(cfg);
    if (!sb || !roomId) return;
    const ch = sb.channel(`play-${roomId}`).on("broadcast", { event: "sync" }, () => void refresh());
    ch.subscribe((status) => setLive(status === "SUBSCRIBED"));
    return () => {
      setLive(false);
      void sb.removeChannel(ch);
    };
  }, [cfg, roomId, refresh]);

  useEffect(() => {
    if (!roomId) return;
    const bye = () => {
      if (token.current) void fetch("/api/play", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "bye", code, token: token.current }), keepalive: true }).catch(() => undefined);
    };
    window.addEventListener("pagehide", bye);
    return () => window.removeEventListener("pagehide", bye);
  }, [roomId, code]);

  useEffect(() => {
    if (!roomId) return;
    woke.current = Date.now();
  }, [roomId]);

  useEffect(() => {
    if (!roomId) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, live ? 6000 : 3000);
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      woke.current = Date.now();
      void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [roomId, live, refresh]);

  const act = useCallback(
    async (op: string, data: Record<string, unknown> = {}) => {
      if (!token.current) return;
      // A heartbeat is not something the player is waiting for.
      if (op !== "beat" && op !== "answer") setBusy(true);
      try {
        const res = await call({ op, code, token: token.current, ...data });
        if (res.view) setView(res.view);
        return res;
      } finally {
        if (op !== "beat" && op !== "answer") setBusy(false);
      }
    },
    [code],
  );

  const leave = useCallback(async () => {
    if (token.current) await call({ op: "leave", code, token: token.current }).catch(() => undefined);
    localStorage.removeItem(tokenKey(code));
    token.current = null;
  }, [code]);

  return { view, act, busy, leave, refresh };
}
