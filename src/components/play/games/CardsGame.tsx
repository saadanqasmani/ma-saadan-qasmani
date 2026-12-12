"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { Avatar, Confetti, Podium, Scoreboard, Waiting } from "../ui";
import { Banner, WinnerActions, nameOf, playerMap, type GameProps } from "./common";

/** The prompt with the blank filled (or shown as a line). */
function Filled({ prompt, answer }: { prompt: string; answer?: string | null }) {
  const parts = prompt.split("____");
  if (parts.length === 1) {
    return (
      <>
        {prompt} {answer && <span className="text-[color:var(--yellow)]">{answer}</span>}
      </>
    );
  }
  return (
    <>
      {parts.map((part, i) => (
        <span key={i}>
          {part}
          {i < parts.length - 1 &&
            (answer && i === 0 ? (
              <span className="rounded bg-[color:var(--yellow)] px-1 text-[color:var(--ink)]">{answer.replace(/\.$/, "")}</span>
            ) : (
              <span className="inline-block w-16 border-b-4 border-[color:var(--pink)] align-baseline">&nbsp;</span>
            ))}
        </span>
      ))}
    </>
  );
}

function PromptCard({ prompt, answer, round }: { prompt: string; answer?: string | null; round: number }) {
  return (
    <motion.div
      key={round}
      initial={{ rotateX: 90, y: -40, opacity: 0 }}
      animate={{ rotateX: 0, y: 0, opacity: 1, rotate: -1.5 }}
      transition={{ type: "spring", stiffness: 200, damping: 14 }}
      className="prompt-card relative mx-2 p-5"
    >
      <span className="absolute -top-3 left-4 chip" style={{ background: "var(--pink)", color: "var(--paper)" }}>
        🍛 round {round}
      </span>
      <p className="font-display text-xl leading-snug">
        <Filled prompt={prompt} answer={answer} />
      </p>
    </motion.div>
  );
}

export function CardsGame({ view, run, busy, isHost }: GameProps) {
  const g = view.cards!;
  const me = view.meId;
  const find = playerMap(view);
  const judge = find(g.judgeId);
  const iJudge = g.judgeId === me;
  const [picked, setPicked] = useState<number | null>(null);
  const round = view.room.round;

  if (g.phase === "done") {
    return (
      <div className="flex flex-col gap-5">
        <Podium players={view.players} />
        <Scoreboard players={view.players} highlight={g.winnerId} suffix="🍛" />
        <WinnerActions isHost={isHost} run={run} busy={busy} />
      </div>
    );
  }

  const pickedCard = g.hand.find((c) => c.id === picked);
  const winning = g.table.find((t) => t.won);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-2">
        <span className="chip" style={{ background: "var(--yellow)" }}>
          First to {g.target} 🍛
        </span>
        <span className="flex items-center gap-2 text-sm font-bold">
          ⚖️ Judge: {judge && <Avatar name={judge.name} color={judge.color} size={26} />} {nameOf(judge, me)}
        </span>
      </div>

      <PromptCard
        prompt={g.prompt}
        round={round}
        answer={g.phase === "reveal" ? winning?.text : g.phase === "picking" && !iJudge ? pickedCard?.text : null}
      />

      {g.phase === "picking" &&
        (iJudge ? (
          <div className="flex flex-col gap-3">
            <Banner k="judge" color="var(--cyan)">
              You&apos;re the judge ⚖️ Read the card out loud and wait.
            </Banner>
            <PlayedRow view={view} />
            {g.played.length > 0 && (
              <button type="button" className="btn btn--ghost btn--block" disabled={busy} onClick={() => void run("force")}>
                Judge what&apos;s down now ({g.played.length})
              </button>
            )}
          </div>
        ) : g.myPlay !== null ? (
          <div className="flex flex-col gap-3">
            <motion.div initial={{ scale: 0.5, y: 80 }} animate={{ scale: 1, y: 0 }} className="text-center font-display text-lg">
              Card&apos;s down 😏
            </motion.div>
            <PlayedRow view={view} />
            {isHost && (
              <button type="button" className="btn btn--ghost btn--block" disabled={busy} onClick={() => void run("force")}>
                Stop waiting, judge now
              </button>
            )}
            <Hand hand={g.hand} picked={null} onPick={() => undefined} disabled />
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <p className="text-center text-sm font-bold opacity-80">
              {picked === null ? "Tap a card to try it in the blank" : "Tap it again, or press play"}
            </p>
            <Hand
              hand={g.hand}
              picked={picked}
              onPick={(id) => {
                if (picked === id) {
                  setPicked(null);
                  void run("play", { card: id });
                } else setPicked(id);
              }}
            />
            <button
              type="button"
              disabled={busy || picked === null}
              className="btn btn--pink btn--big btn--block"
              onClick={() => {
                const id = picked;
                setPicked(null);
                void run("play", { card: id });
              }}
            >
              Play this card 🃏
            </button>
          </div>
        ))}

      {(g.phase === "judging" || g.phase === "reveal") && (
        <div className="flex flex-col gap-3">
          <Confetti fire={g.phase === "reveal" ? round : 0} />
          {g.phase === "judging" ? (
            <Banner k="judging" color={iJudge ? "var(--lime)" : "var(--yellow)"}>
              {iJudge ? "Read them out. Tap the funniest 👇" : `${nameOf(judge, me)} is choosing…`}
            </Banner>
          ) : (
            <Banner k="reveal" color="var(--lime)">
              🏆 {nameOf(find(g.winnerId), me)} {g.winnerId === me ? "win" : "wins"} the round!
            </Banner>
          )}
          <div className="grid grid-cols-2 gap-3">
            {g.table.map((t, i) => {
              const p = find(t.playerId);
              return (
                <motion.button
                  key={t.key}
                  type="button"
                  disabled={!iJudge || g.phase !== "judging" || busy}
                  onClick={() => void run("pick", { key: t.key })}
                  initial={{ rotateY: 180, y: 40, opacity: 0 }}
                  animate={{
                    rotateY: 0,
                    y: 0,
                    opacity: 1,
                    scale: t.won ? 1.06 : g.phase === "reveal" ? 0.94 : 1,
                    rotate: t.won ? 0 : i % 2 ? 2 : -2,
                  }}
                  whileTap={iJudge && g.phase === "judging" ? { scale: 0.92 } : undefined}
                  transition={{ delay: i * 0.15, type: "spring", stiffness: 220, damping: 16 }}
                  className="answer-card relative flex min-h-32 flex-col justify-between p-3 text-left text-[15px] font-bold leading-snug disabled:cursor-default"
                  style={t.won ? { background: "var(--yellow)", boxShadow: "6px 6px 0 var(--pink)" } : undefined}
                >
                  <span>{t.text}</span>
                  {p && (
                    <span className="mt-2 flex items-center gap-1 text-xs font-black opacity-80">
                      <Avatar name={p.name} color={p.color} size={20} /> {nameOf(p, me)}
                    </span>
                  )}
                  {t.won && <span className="absolute -right-2 -top-3 text-3xl">👑</span>}
                </motion.button>
              );
            })}
          </div>
          {g.phase === "reveal" && (isHost || iJudge || g.winnerId === me) && (
            <button type="button" className="btn btn--lime btn--big btn--block btn--pulse" disabled={busy} onClick={() => void run("next")}>
              Next round ➜
            </button>
          )}
          {g.phase === "reveal" && !(isHost || iJudge || g.winnerId === me) && <Waiting text="Next round coming up" />}
        </div>
      )}

      <Scoreboard players={view.players} highlight={g.winnerId} suffix="🍛" />
    </div>
  );
}

function PlayedRow({ view }: { view: GameProps["view"] }) {
  const g = view.cards!;
  const waiting = view.players.filter((p) => p.id !== g.judgeId);
  return (
    <div className="panel flex flex-wrap justify-center gap-3 p-3">
      {waiting.map((p) => {
        const down = g.played.includes(p.id);
        return (
          <motion.div key={p.id} animate={{ y: down ? [0, -10, 0] : 0 }} className="flex flex-col items-center gap-1">
            <Avatar name={p.name} color={p.color} size={36} dim={!down} />
            <span className="text-[11px] font-bold">{down ? "🃏 in" : "thinking"}</span>
          </motion.div>
        );
      })}
    </div>
  );
}

/** Your cards, fanned out like you're holding them. */
function Hand({
  hand,
  picked,
  onPick,
  disabled,
}: {
  hand: { id: number; text: string }[];
  picked: number | null;
  onPick: (id: number) => void;
  disabled?: boolean;
}) {
  const n = hand.length;
  const spread = Math.min(11, 70 / Math.max(n - 1, 1));
  return (
    <div className="hand" style={{ opacity: disabled ? 0.55 : 1 }}>
      <AnimatePresence>
        {hand.map((c, i) => {
          const angle = (i - (n - 1) / 2) * spread;
          const up = picked === c.id;
          return (
            <motion.button
              key={c.id}
              type="button"
              disabled={disabled}
              onClick={() => onPick(c.id)}
              drag={disabled ? false : "y"}
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={0.6}
              onDragEnd={(_, info) => {
                if (info.offset.y < -90 && picked === c.id) onPick(c.id);
                else if (info.offset.y < -60) onPick(c.id);
              }}
              initial={{ y: 300, rotate: 0, opacity: 0 }}
              animate={{
                y: up ? -70 : 0,
                rotate: up ? 0 : angle,
                scale: up ? 1.12 : 1,
                opacity: 1,
                zIndex: up ? 50 : i,
              }}
              exit={{ y: -400, opacity: 0, rotate: 0 }}
              whileHover={disabled || up ? undefined : { y: -24 }}
              transition={{ type: "spring", stiffness: 300, damping: 22, delay: up ? 0 : i * 0.03 }}
              className="hand__card answer-card text-left"
              style={{ boxShadow: up ? "8px 8px 0 var(--pink)" : undefined }}
            >
              {c.text}
            </motion.button>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
