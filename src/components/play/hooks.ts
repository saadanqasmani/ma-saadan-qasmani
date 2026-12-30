"use client";

import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import { useCallback, useEffect, useRef, useState } from "react";
import type { GameId, RoomView } from "@/lib/play/types";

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
  started: "A game is already running in there. Wait for the next one!",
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
  taken: "Somebody just took that one!",
  offline: "The game server isn't connected.",
};

export function errorText(e: unknown): string {
  const code = e instanceof Error ? e.message : String(e);
  return ERRORS[code] ?? "Something went wrong. Try again.";
}

/** Who is online, and which room they are in, over a presence channel. */
export function usePresence(cfg: Realtime, name: string | null, room: GameId | null, color: number) {
  const [online, setOnline] = useState<{ name: string; room: GameId | null; color: number }[]>([]);
  const channel = useRef<RealtimeChannel | null>(null);

  useEffect(() => {
    const sb = realtimeClient(cfg);
    if (!sb || !name) return;
    const ch = sb.channel("play-lobby", { config: { presence: { key: name.toLowerCase() } } });
    channel.current = ch;
    ch.on("presence", { event: "sync" }, () => {
      const state = ch.presenceState<{ name: string; room: GameId | null; color: number }>();
      const list = Object.values(state)
        .map((metas) => metas[metas.length - 1])
        .filter(Boolean)
        .map((m) => ({ name: m.name, room: m.room ?? null, color: m.color ?? 0 }));
      setOnline(list);
    });
    ch.subscribe((status) => {
      if (status === "SUBSCRIBED") void ch.track({ name, room: null, color: 0 });
    });
    return () => {
      channel.current = null;
      void sb.removeChannel(ch);
    };
  }, [cfg, name]);

  useEffect(() => {
    if (channel.current && name) void channel.current.track({ name, room, color });
  }, [name, room, color]);

  return online;
}

/** The lobby's view of the rooms: who is sitting where, and what's running. */
export function useRooms(enabled: boolean) {
  const [rooms, setRooms] = useState<Record<string, { phase: string; players: string[] }>>({});
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const load = async () => {
      try {
        const data = await call<{ rooms: Record<string, { phase: string; players: string[] }> }>({ op: "rooms" });
        if (alive) setRooms(data.rooms ?? {});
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
  return rooms;
}

const tokenKey = (game: GameId) => `play:token:${game}`;

/**
 * Being in a room: joins on mount, then keeps the view fresh. A broadcast
 * ping from the server triggers a refetch at once; a slow poll covers the
 * case where the ping never arrives.
 */
export function useRoom(cfg: Realtime, game: GameId, name: string, onKicked: (why?: string) => void) {
  const [view, setView] = useState<RoomView | null>(null);
  const [busy, setBusy] = useState(false);
  const token = useRef<string | null>(null);
  const kicked = useRef(onKicked);
  useEffect(() => {
    kicked.current = onKicked;
  }, [onKicked]);
  const [live, setLive] = useState(false);

  const refresh = useCallback(async () => {
    if (!token.current) return;
    try {
      const data = await call({ op: "view", code: game, token: token.current });
      if (data.view) setView(data.view);
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status === 403 || status === 404) kicked.current("You were removed from the room.");
    }
  }, [game]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const saved = typeof window !== "undefined" ? localStorage.getItem(tokenKey(game)) : null;
        const data = await call({ op: "join", game, name, token: saved ?? undefined });
        if (!alive) return;
        if (data.token) {
          token.current = data.token;
          localStorage.setItem(tokenKey(game), data.token);
        }
        if (data.view) setView(data.view);
      } catch (e) {
        if (alive) kicked.current(errorText(e));
      }
    })();
    return () => {
      alive = false;
    };
  }, [game, name]);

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
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, live ? 6000 : 3000);
    const onVisible = () => document.visibilityState === "visible" && void refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [roomId, live, refresh]);

  const act = useCallback(
    async (op: string, data: Record<string, unknown> = {}) => {
      if (!token.current) return;
      setBusy(true);
      try {
        const res = await call({ op, code: game, token: token.current, ...data });
        if (res.view) setView(res.view);
        return res;
      } finally {
        setBusy(false);
      }
    },
    [game],
  );

  const leave = useCallback(async () => {
    if (token.current) await call({ op: "leave", code: game, token: token.current }).catch(() => undefined);
    localStorage.removeItem(tokenKey(game));
    token.current = null;
  }, [game]);

  return { view, act, busy, leave, refresh };
}
