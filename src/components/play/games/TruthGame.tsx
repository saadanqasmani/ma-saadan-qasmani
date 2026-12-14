"use client";

import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { Avatar, Confetti, Podium, Scoreboard, Waiting, colorOf } from "../ui";
import { Banner, WinnerActions, nameOf, playerMap, type GameProps } from "./common";

export function TruthGame({ view, run, busy, isHost }: GameProps) {
  const g = view.truth!;
  const me = view.meId;
  const find = playerMap(view);
  const current = find(g.currentId);
  const mine = g.currentId === me;

  if (g.phase === "done") {
    return (
      <div className="flex flex-col gap-5">
        <Podium players={view.players} title="NO FEAR" />
        <Scoreboard players={view.players} highlight={g.winnerId} />
        <WinnerActions isHost={isHost} run={run} busy={busy} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <span className="chip" style={{ background: "var(--orange)" }}>
          🍾 First to {g.target}
        </span>
        <span className="chip">Truth 1 pt · Dare 2 pts</span>
      </div>

      <Wheel view={view} spinning={g.phase === "spin"} />

      {g.phase === "spin" && (
        <button
          type="button"
          disabled={busy}
          className="btn btn--orange btn--big btn--block btn--pulse"
          onClick={() => void run("spin")}
        >
          🌀 SPIN
        </button>
      )}

      {g.phase === "choosing" &&
        (mine ? (
          <div className="flex flex-col gap-3">
            <Banner k={`c${g.spins}`} color="var(--lime)">
              It&apos;s YOU. Pick your poison.
            </Banner>
            <div className="grid grid-cols-2 gap-3">
              <motion.button
                type="button"
                whileTap={{ scale: 0.9, rotate: -4 }}
                disabled={busy}
                onClick={() => void run("choose", { choice: "truth" })}
                className="sticker flex h-36 flex-col items-center justify-center gap-1 bg-[color:var(--cyan)]"
              >
                <span className="text-4xl">🫢</span>
                <span className="font-display text-2xl">TRUTH</span>
                <span className="text-xs font-black">+1</span>
              </motion.button>
              <motion.button
                type="button"
                whileTap={{ scale: 0.9, rotate: 4 }}
                disabled={busy}
                onClick={() => void run("choose", { choice: "dare" })}
                className="sticker flex h-36 flex-col items-center justify-center gap-1 bg-[color:var(--pink)] text-[color:var(--paper)]"
              >
                <span className="text-4xl">😈</span>
                <span className="font-display text-2xl">DARE</span>
                <span className="text-xs font-black">+2</span>
              </motion.button>
            </div>
          </div>
        ) : (
          <Banner k={`c${g.spins}`}>{nameOf(current, me)} is choosing… truth or dare? 👀</Banner>
        ))}

      {(g.phase === "doing" || g.phase === "result") && (
        <PromptFlip key={g.spins} choice={g.choice} prompt={g.prompt} k={g.spins} who={nameOf(current, me)} />
      )}

      {g.phase === "doing" &&
        (mine ? (
          <div className="flex flex-col gap-2">
            <Waiting text="Do it! The others vote if you did it" />
            <VoteRow view={view} />
          </div>
        ) : g.votes[me] ? (
          <div className="flex flex-col gap-2">
            <p className="text-center font-bold">You voted {g.votes[me] === "done" ? "✅ did it" : "🐔 chicken"}</p>
            <VoteRow view={view} />
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <button type="button" disabled={busy} className="btn btn--lime btn--big" onClick={() => void run("vote", { verdict: "done" })}>
              ✅ Did it
            </button>
            <button type="button" disabled={busy} className="btn btn--orange btn--big" onClick={() => void run("vote", { verdict: "chicken" })}>
              🐔 Chicken
            </button>
          </div>
        ))}
      {g.phase === "doing" && isHost && (
        <button type="button" disabled={busy} className="btn btn--ghost btn--block" onClick={() => void run("force")}>
          Count the votes now
        </button>
      )}

      {g.phase === "result" && (
        <div className="flex flex-col gap-3">
          <Confetti fire={g.verdict === "done" ? g.spins : 0} count={60} />
          <motion.div
            initial={{ scale: 0, rotate: -20 }}
            animate={{ scale: 1, rotate: -2 }}
            transition={{ type: "spring", stiffness: 260, damping: 12 }}
            className="sticker p-5 text-center"
            style={{ background: g.verdict === "done" ? "var(--lime)" : "var(--orange)" }}
          >
            <div className="font-display text-3xl">{g.verdict === "done" ? "LEGEND 🔥" : "CHICKEN 🐔"}</div>
            <div className="font-bold">
              {g.verdict === "done"
                ? `${nameOf(current, me)} ${mine ? "get" : "gets"} +${g.choice === "dare" ? 2 : 1}`
                : `${nameOf(current, me)} ${mine ? "get" : "gets"} nothing. Bawk.`}
            </div>
          </motion.div>
          <button type="button" disabled={busy} className="btn btn--lime btn--big btn--block" onClick={() => void run("next")}>
            {g.winnerId ? "See the winner 🏆" : "Next spin ➜"}
          </button>
        </div>
      )}

      <Scoreboard players={view.players} highlight={g.currentId} />
      {isHost && (
        <button type="button" disabled={busy} className="btn btn--ghost btn--block" onClick={() => void run("end")}>
          🏁 Finish and crown the leader
        </button>
      )}
    </div>
  );
}

function VoteRow({ view }: { view: GameProps["view"] }) {
  const g = view.truth!;
  return (
    <div className="panel flex flex-wrap justify-center gap-3 p-3">
      {view.players
        .filter((p) => p.id !== g.currentId)
        .map((p) => {
          const v = g.votes[p.id];
          return (
            <div key={p.id} className="flex flex-col items-center gap-1">
              <Avatar name={p.name} color={p.color} size={34} dim={!v} />
              <span className="text-[11px] font-bold">{v === "done" ? "✅" : v === "chicken" ? "🐔" : "…"}</span>
            </div>
          );
        })}
    </div>
  );
}

function PromptFlip({ choice, prompt, k, who }: { choice: "truth" | "dare" | null; prompt: string | null; k: number; who: string }) {
  const [flipped, setFlipped] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setFlipped(true), 500);
    return () => clearTimeout(t);
  }, [k]);
  const dare = choice === "dare";
  return (
    <div className={`flip h-56 ${flipped ? "flip--flipped" : ""}`}>
      <div className="flip__inner">
        <div
          className="flip__face card-back-pattern flex items-center justify-center"
          style={{ ["--card-color" as string]: dare ? "var(--pink)" : "var(--cyan)" }}
        >
          <span className="font-display stroke-text text-5xl text-[color:var(--paper)]">{dare ? "DARE" : "TRUTH"}</span>
        </div>
        <div className="flip__face flip__back prompt-card flex flex-col items-center justify-center gap-3 p-5 text-center">
          <span className="chip" style={{ background: dare ? "var(--pink)" : "var(--cyan)", color: "var(--ink)" }}>
            {dare ? "😈 DARE" : "🫢 TRUTH"} for {who}
          </span>
          <p className="font-display text-xl leading-snug">{prompt}</p>
        </div>
      </div>
    </div>
  );
}

/** A wheel of everyone. It spins while waiting, and lands on whoever the server picked. */
function Wheel({ view, spinning }: { view: GameProps["view"]; spinning: boolean }) {
  const g = view.truth!;
  const players = view.players;
  const n = Math.max(players.length, 1);
  const slice = 360 / n;
  const idx = Math.max(
    0,
    players.findIndex((p) => p.id === g.currentId),
  );
  // The pointer is at the top; land the chosen slice under it, five turns per spin.
  const target = g.spins * 360 * 5 - (idx * slice + slice / 2);
  const gradient = players
    .map((p, i) => `${colorOf(p.color)} ${i * slice}deg ${(i + 1) * slice}deg`)
    .join(", ");

  return (
    <div className="relative mx-auto my-2 h-64 w-64">
      <div className="absolute left-1/2 top-[-14px] z-10 -translate-x-1/2 text-4xl drop-shadow">🔻</div>
      <motion.div
        className="wheel relative h-full w-full"
        style={{ background: `conic-gradient(${gradient})` }}
        animate={spinning && !g.currentId ? { rotate: [0, 360] } : { rotate: g.currentId ? target : 0 }}
        transition={
          spinning && !g.currentId
            ? { repeat: Infinity, duration: 8, ease: "linear" }
            : { duration: 3.2, ease: [0.15, 0.85, 0.25, 1] }
        }
      >
        {players.map((p, i) => {
          const angle = i * slice + slice / 2;
          return (
            <div
              key={p.id}
              className="absolute left-1/2 top-1/2 origin-left"
              style={{ transform: `rotate(${angle - 90}deg)`, width: "50%" }}
            >
              <span
                className="absolute right-3 top-1/2 -translate-y-1/2 max-w-[80px] truncate text-xs font-black text-[color:var(--ink)]"
                style={{ transform: "translateY(-50%) rotate(90deg)" }}
              >
                {n > 12 ? p.name.slice(0, 2) : p.name}
              </span>
            </div>
          );
        })}
        <div className="absolute left-1/2 top-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-4 border-[color:var(--ink)] bg-[color:var(--paper)] text-2xl">
          🍾
        </div>
      </motion.div>
      {g.currentId && !spinning && (
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ delay: 3.1, type: "spring", stiffness: 300, damping: 12 }}
          className="absolute -bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full border-4 border-[color:var(--ink)] bg-[color:var(--yellow)] px-3 py-1"
        >
          {(() => {
            const p = players.find((x) => x.id === g.currentId);
            return p ? (
              <>
                <Avatar name={p.name} color={p.color} size={28} />
                <span className="font-display text-sm text-[color:var(--ink)]">{p.id === view.meId ? "YOU!" : p.name}</span>
              </>
            ) : null;
          })()}
        </motion.div>
      )}
    </div>
  );
}
