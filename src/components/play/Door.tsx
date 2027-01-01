"use client";

import { motion } from "motion/react";
import { useState } from "react";
import { GAMES, maxPlayers, type GameId, type Lounge } from "@/lib/play/types";
import { openRoom } from "./hooks";

/*
 * The door to a game that already has people in it: what is going on in
 * there, who is really still around, and every way in. A game that everybody
 * left without ending never keeps anybody out.
 */

/** Games you can walk into halfway. */
const WALK_IN: GameId[] = ["cards", "truth", "never", "run"];

export const roomsOf = (rooms: Record<string, Lounge>, game: GameId): Lounge[] =>
  Object.values(rooms).filter((r) => r.game === game && r.players.length).sort((a, b) => a.code.length - b.code.length || a.code.localeCompare(b.code));

/** Worth stopping at the door for? Otherwise you walk straight in. */
export const needsDoor = (list: Lounge[]) => list.length > 1 || list.some((r) => r.code !== r.game || !["lobby", "done"].includes(r.phase));

export function statusOf(r: Lounge): { text: string; color: string } {
  if (r.phase === "lobby") return { text: "Waiting to start", color: "var(--lime)" };
  if (r.phase === "done") return { text: "🏁 Finished", color: "var(--cyan)" };
  return r.here.length ? { text: "● Game running", color: "var(--coral)" } : { text: "💤 Nobody online", color: "var(--paper)" };
}

export function Door({ game, list, name, onEnter, onClose, onError }: {
  game: GameId;
  list: Lounge[];
  name: string;
  onEnter: (code: string, fresh?: boolean) => void;
  onClose: () => void;
  onError: (e: unknown) => void;
}) {
  const [busy, setBusy] = useState(false);
  const title = GAMES.find((g) => g.id === game)?.title;
  const main = list.some((r) => r.code === game);
  const open = async () => {
    // Its own room is free: no need for another.
    if (!main) return onEnter(game);
    setBusy(true);
    try {
      onEnter((await openRoom(name, game)));
    } catch (e) {
      onError(e);
      setBusy(false);
    }
  };
  return (
    <motion.div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 p-4 sm:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        initial={{ y: 300 }}
        animate={{ y: 0 }}
        exit={{ y: 300 }}
        transition={{ type: "spring", stiffness: 320, damping: 28 }}
        className="sticker flex max-h-[85dvh] w-full max-w-md flex-col gap-3 overflow-y-auto bg-[color:var(--paper)] p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="font-display text-lg">{title}</span>
        {list.map((r) => {
          const on = new Set(r.here);
          const mine = r.players.some((n) => n.toLowerCase() === name.toLowerCase());
          const live = !["lobby", "done"].includes(r.phase);
          const full = !mine && r.players.length >= maxPlayers(game);
          const s = statusOf(r);
          return (
            <section key={r.code} className="flex flex-col gap-2 rounded-2xl border-2 border-[color:var(--ink)] p-3" data-room={r.code}>
              <span className="chip self-start" style={{ background: s.color }}>{s.text}</span>
              <ul className="flex flex-col gap-1 text-sm font-bold">
                {r.players.map((n) => (
                  <li key={n} className={`flex justify-between gap-2 ${on.has(n) ? "" : "opacity-60"}`}>
                    <span className="truncate">{n}</span>
                    <span className="flex-none">{on.has(n) ? "🟢 online" : "⚪ offline"}</span>
                  </li>
                ))}
              </ul>
              {live && !r.here.length ? (
                <>
                  <button type="button" className="btn btn--lime btn--block" onClick={() => onEnter(r.code, true)}>🧹 Close it and start fresh</button>
                  {mine && <button type="button" className="btn btn--cyan btn--block" onClick={() => onEnter(r.code)}>Go back in</button>}
                </>
              ) : full ? (
                <span className="text-sm font-bold opacity-70">Full.</span>
              ) : mine || !live || WALK_IN.includes(game) ? (
                <button type="button" className="btn btn--lime btn--block" onClick={() => onEnter(r.code)}>{mine ? "Go back in" : "Join"}</button>
              ) : (
                <span className="text-sm font-bold opacity-70">You can join when this one ends. Or open a room of your own below.</span>
              )}
            </section>
          );
        })}
        <button type="button" disabled={busy} className="btn btn--cyan btn--block" onClick={() => void open()}>{busy ? "Opening…" : "➕ Open a new room"}</button>
        <button type="button" className="btn btn--ghost btn--block !text-[color:var(--ink)]" onClick={onClose}>Never mind</button>
      </motion.div>
    </motion.div>
  );
}
