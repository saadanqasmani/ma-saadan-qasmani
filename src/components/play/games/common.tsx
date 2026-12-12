"use client";

import { motion } from "motion/react";
import type { PublicPlayer, RoomView } from "@/lib/play/types";

export type GameProps = {
  view: RoomView;
  run: (op: string, data?: Record<string, unknown>) => Promise<{ view?: RoomView } | undefined>;
  busy: boolean;
  isHost: boolean;
};

export function playerMap(view: RoomView) {
  const map = new Map<string, PublicPlayer>();
  for (const p of view.players) map.set(p.id, p);
  return (id: string | null | undefined) => (id ? map.get(id) : undefined);
}

export const nameOf = (p: PublicPlayer | undefined, meId?: string) =>
  !p ? "Someone" : p.id === meId ? "You" : p.name;

/** Shown under every winner screen: restart and end for the host, a note for everyone else. */
export function WinnerActions({ isHost, run, busy, again = "again", againLabel = "🔁 Restart game" }: {
  isHost: boolean;
  run: GameProps["run"];
  busy: boolean;
  again?: string;
  againLabel?: string;
}) {
  if (!isHost) {
    return (
      <p className="text-center text-sm font-bold opacity-70">
        The host can restart or end the game. Tap ← Exit to leave.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <button type="button" disabled={busy} className="btn btn--lime btn--big btn--block btn--pulse" onClick={() => void run(again)}>
        {againLabel}
      </button>
      <button type="button" disabled={busy} className="btn btn--pink btn--block" onClick={() => void run("lobby")}>
        🛑 End game
      </button>
    </div>
  );
}

/** A big bouncy banner for whose turn it is. */
export function Banner({ children, color = "var(--yellow)", k }: { children: React.ReactNode; color?: string; k: string | number }) {
  return (
    <motion.div
      key={k}
      initial={{ y: -30, scale: 0.8, opacity: 0, rotate: -3 }}
      animate={{ y: 0, scale: 1, opacity: 1, rotate: -1.5 }}
      transition={{ type: "spring", stiffness: 300, damping: 15 }}
      className="sticker px-4 py-3 text-center font-display text-lg leading-tight"
      style={{ background: color }}
    >
      {children}
    </motion.div>
  );
}
