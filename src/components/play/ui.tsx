"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import type { PublicPlayer } from "@/lib/play/types";

export const PLAYER_COLORS = [
  "#ff3d9a",
  "#ffe14d",
  "#2de2e6",
  "#a6ff4d",
  "#ff8a3d",
  "#8a5cff",
  "#ff5e5b",
  "#3dffb8",
  "#4db8ff",
  "#e04dff",
];

export const colorOf = (i: number) => PLAYER_COLORS[((i % 10) + 10) % 10];

export function Background() {
  const bits = ["🃏", "🎲", "🔥", "😈", "🍛", "⭐", "💥", "🫣", "🎉", "👑"];
  return (
    <div className="play-bg" aria-hidden>
      <div className="blob blob--1" />
      <div className="blob blob--2" />
      <div className="blob blob--3" />
      <div className="blob blob--4" />
      {bits.map((b, i) => (
        <span
          key={i}
          className="floaty"
          style={{ left: `${(i * 37) % 95}%`, animationDelay: `${-i * 1.7}s`, animationDuration: `${12 + (i % 5) * 3}s` }}
        >
          {b}
        </span>
      ))}
    </div>
  );
}

export function Avatar({
  name,
  color,
  size = 44,
  host,
  online,
  dim,
}: {
  name: string;
  color: number;
  size?: number;
  host?: boolean;
  online?: boolean;
  dim?: boolean;
}) {
  return (
    <span
      className="avatar"
      style={{
        width: size,
        height: size,
        background: colorOf(color),
        fontSize: size * 0.42,
        opacity: dim ? 0.45 : 1,
      }}
      title={name}
    >
      {host && <span className="crown">👑</span>}
      {name.slice(0, 1).toUpperCase()}
      {online && <span className="online-dot" />}
    </span>
  );
}

export function PlayerChip({ player, active, note }: { player: PublicPlayer; active?: boolean; note?: React.ReactNode }) {
  return (
    <motion.div
      layout
      initial={{ scale: 0, rotate: -20 }}
      animate={{ scale: active ? 1.08 : 1, rotate: 0 }}
      exit={{ scale: 0, opacity: 0 }}
      transition={{ type: "spring", stiffness: 420, damping: 18 }}
      className="flex flex-col items-center gap-1"
      style={{ width: 64 }}
    >
      <Avatar name={player.name} color={player.color} host={player.isHost} size={active ? 52 : 44} />
      <span className="max-w-full truncate text-xs font-bold">{player.name}</span>
      {note}
    </motion.div>
  );
}

/** A burst of confetti from the top of the screen. Re-fires when `fire` changes. */
export function Confetti({ fire, count = 90 }: { fire: unknown; count?: number }) {
  const [prev, setPrev] = useState<unknown>(null);
  const [burst, setBurst] = useState(0);
  if (fire !== prev) {
    setPrev(fire);
    if (fire) setBurst((b) => b + 1);
  }
  const pieces = useMemo(() => {
    // A small seeded random, so the same burst always looks the same.
    const rand = (i: number, k: number) => {
      const x = Math.sin(burst * 1013 + i * 97 + k * 7919) * 43758.5453;
      return x - Math.floor(x);
    };
    return Array.from({ length: count }, (_, i) => ({
      id: `${burst}-${i}`,
      left: rand(i, 1) * 100,
      delay: rand(i, 2) * 0.5,
      duration: 1.8 + rand(i, 3) * 1.6,
      rotate: rand(i, 4) * 720 - 360,
      drift: rand(i, 5) * 160 - 80,
      color: PLAYER_COLORS[i % PLAYER_COLORS.length],
      round: rand(i, 6) > 0.6,
    }));
  }, [burst, count]);
  if (!burst) return null;
  return (
    <div key={burst} aria-hidden>
      {pieces.map((p) => (
        <motion.span
          key={p.id}
          className="confetti-piece"
          style={{ left: `${p.left}%`, background: p.color, borderRadius: p.round ? "50%" : 3 }}
          initial={{ y: -30, x: 0, rotate: 0, opacity: 1 }}
          animate={{ y: "110vh", x: p.drift, rotate: p.rotate, opacity: [1, 1, 0.8] }}
          transition={{ duration: p.duration, delay: p.delay, ease: "easeIn" }}
        />
      ))}
    </div>
  );
}

export function Toast({ message }: { message: { id: number; text: string; tone?: "good" | "bad" } | null }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-50 flex justify-center px-4">
      <AnimatePresence>
        {message && (
          <motion.div
            key={message.id}
            initial={{ y: -80, scale: 0.6, rotate: -6 }}
            animate={{ y: 0, scale: 1, rotate: 0 }}
            exit={{ y: -80, opacity: 0 }}
            transition={{ type: "spring", stiffness: 500, damping: 22 }}
            className="sticker px-5 py-3 text-center text-base font-black"
            style={{ background: message.tone === "bad" ? "#ff5e5b" : message.tone === "good" ? "#a6ff4d" : "#ffe14d" }}
          >
            {message.text}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function useToast() {
  const [message, setMessage] = useState<{ id: number; text: string; tone?: "good" | "bad" } | null>(null);
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 2600);
    return () => clearTimeout(t);
  }, [message]);
  return {
    message,
    show: (text: string, tone?: "good" | "bad") => setMessage({ id: Date.now(), text, tone }),
  };
}

export function Scoreboard({
  players,
  highlight,
  suffix = "pts",
}: {
  players: PublicPlayer[];
  highlight?: string | null;
  suffix?: string;
}) {
  const [all, setAll] = useState(false);
  const sorted = [...players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const top = sorted[0]?.score ?? 0;
  // A big room shows the top five and you; the rest are one tap away.
  const big = sorted.length > 8;
  const shown = sorted
    .map((p, i) => ({ p, i }))
    .filter(({ p, i }) => !big || all || i < 5 || p.id === highlight);
  return (
    <div className="panel p-3">
      <div className="mb-2 flex items-center justify-between px-1">
        <span className="font-display text-sm">Scoreboard</span>
        <span className="text-xs opacity-70">live</span>
      </div>
      <motion.ol layout className="flex flex-col gap-2">
        {shown.map(({ p, i }) => (
          <motion.li
            layout
            key={p.id}
            transition={{ type: "spring", stiffness: 500, damping: 30 }}
            className="flex items-center gap-3 rounded-2xl px-2 py-1.5"
            style={{ background: p.id === highlight ? "rgba(255,225,77,0.22)" : "rgba(255,255,255,0.05)" }}
          >
            <span className="w-5 text-center font-display text-sm opacity-80">{i + 1}</span>
            <Avatar name={p.name} color={p.color} size={30} host={p.isHost} />
            <span className="flex-1 truncate font-bold">{p.name}</span>
            {p.score === top && top > 0 && <span aria-hidden>🔥</span>}
            <motion.span
              key={p.score}
              initial={{ scale: 1.8, color: "#ffe14d" }}
              animate={{ scale: 1, color: "#fff8ec" }}
              className="font-display text-lg"
            >
              {p.score}
            </motion.span>
            <span className="text-xs opacity-60">{suffix}</span>
          </motion.li>
        ))}
      </motion.ol>
      {big && (
        <button type="button" className="btn btn--ghost btn--block mt-2" onClick={() => setAll((v) => !v)}>
          {all ? "Show top 5" : `Show all ${sorted.length}`}
        </button>
      )}
    </div>
  );
}

/** The winner screen every game ends on. */
export function Podium({ players, title = "WINNER!" }: { players: PublicPlayer[]; title?: string }) {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  const best = sorted[0]?.score ?? 0;
  const winners = sorted.filter((p) => p.score === best);
  const order = [sorted[1], sorted[0], sorted[2]].filter(Boolean) as PublicPlayer[];
  const heights: Record<string, number> = {};
  if (sorted[0]) heights[sorted[0].id] = 150;
  if (sorted[1]) heights[sorted[1].id] = 110;
  if (sorted[2]) heights[sorted[2].id] = 80;
  const places: Record<string, string> = {};
  sorted.slice(0, 3).forEach((p, i) => (places[p.id] = ["1", "2", "3"][i]));

  return (
    <div className="flex flex-col items-center gap-5 py-4">
      <Confetti fire={winners.map((w) => w.id).join()} count={140} />
      <motion.h2
        initial={{ scale: 0, rotate: -30 }}
        animate={{ scale: 1, rotate: -4 }}
        transition={{ type: "spring", stiffness: 260, damping: 12 }}
        className="font-display stroke-text text-5xl text-[color:var(--yellow)]"
      >
        {title}
      </motion.h2>
      <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4 }} className="text-center text-xl font-black">
        {winners.map((w) => w.name).join(" & ")} {winners.length > 1 ? "share the crown" : "takes the crown"} 👑
      </motion.p>
      <div className="flex items-end justify-center gap-3">
        {order.map((p, i) => (
          <motion.div
            key={p.id}
            initial={{ y: 200, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.3 + i * 0.2, type: "spring", stiffness: 200, damping: 16 }}
            className="flex flex-col items-center gap-2"
          >
            <Avatar name={p.name} color={p.color} size={places[p.id] === "1" ? 64 : 50} host={places[p.id] === "1"} />
            <span className="max-w-24 truncate text-sm font-black">{p.name}</span>
            <div
              className="sticker flex w-24 flex-col items-center justify-start pt-2"
              style={{ height: heights[p.id], background: colorOf(p.color) }}
            >
              <span className="font-display text-3xl">{places[p.id]}</span>
              <span className="text-sm font-black">{p.score} pts</span>
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

export function Pop({ children, k, className }: { children: React.ReactNode; k: string | number; className?: string }) {
  return (
    <AnimatePresence mode="popLayout">
      <motion.div
        key={k}
        initial={{ scale: 0.5, opacity: 0, rotate: -6 }}
        animate={{ scale: 1, opacity: 1, rotate: 0 }}
        exit={{ scale: 0.6, opacity: 0, rotate: 6 }}
        transition={{ type: "spring", stiffness: 380, damping: 22 }}
        className={className}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

export function Waiting({ text }: { text: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-3 text-sm font-bold opacity-80">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="inline-block h-2.5 w-2.5 rounded-full bg-[color:var(--yellow)]"
          animate={{ y: [0, -8, 0] }}
          transition={{ duration: 0.8, repeat: Infinity, delay: i * 0.15 }}
        />
      ))}
      <span className="ml-1">{text}</span>
    </div>
  );
}
