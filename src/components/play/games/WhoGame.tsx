"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { Avatar, Confetti, Podium, Scoreboard, Waiting, colorOf } from "../ui";
import { Banner, WinnerActions, nameOf, playerMap, type GameProps } from "./common";

const PLACES = ["", "🥇", "🥈", "🥉"];

export function WhoGame({ view, run, busy, isHost }: GameProps) {
  const who = view.who!;
  const find = playerMap(view);
  const me = view.meId;
  const [text, setText] = useState("");
  const [guess, setGuess] = useState("");
  const [shake, setShake] = useState(0);
  const myCard = who.cards.find((c) => c.id === me);
  const solved = Boolean(myCard?.place);

  if (who.phase === "writing") {
    const done = who.submitted.includes(me);
    return (
      <div className="flex flex-col gap-5">
        <Banner k="write" color="var(--cyan)">
          Write a character 🕵️
        </Banner>
        <p className="text-center text-sm font-bold opacity-80">
          Anyone: a movie star, a cartoon, a politician, someone in this room. It goes to someone else, never back to you.
        </p>
        <AnimatePresence mode="wait">
          {!done ? (
            <motion.form
              key="form"
              exit={{ rotateY: 90, opacity: 0 }}
              className="sticker flex flex-col gap-3 bg-[color:var(--yellow)] p-5"
              onSubmit={(e) => {
                e.preventDefault();
                if (text.trim()) void run("write", { text });
              }}
            >
              <input
                className="field"
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={60}
                placeholder="e.g. Shrek"
                autoComplete="off"
                autoFocus
              />
              <button type="submit" disabled={busy || !text.trim()} className="btn btn--pink btn--big">
                Seal it 🔒
              </button>
            </motion.form>
          ) : (
            <motion.div
              key="sealed"
              initial={{ rotateY: -90, opacity: 0 }}
              animate={{ rotateY: 0, opacity: 1 }}
              className="sticker card-back-pattern flex h-40 flex-col items-center justify-center gap-1"
              style={{ ["--card-color" as string]: "var(--violet)" }}
            >
              <span className="font-display text-2xl text-[color:var(--paper)]">SEALED</span>
              <span className="text-sm font-bold text-[color:var(--paper)]">{who.myWritten}</span>
            </motion.div>
          )}
        </AnimatePresence>
        <div className="panel flex flex-wrap justify-center gap-4 p-4">
          {view.players.map((p) => {
            const ok = who.submitted.includes(p.id);
            return (
              <motion.div key={p.id} animate={{ scale: ok ? 1 : 0.9 }} className="flex flex-col items-center gap-1">
                <Avatar name={p.name} color={p.color} host={p.isHost} dim={!ok} />
                <span className="text-xs font-bold">{ok ? "✅ ready" : "✍️ writing"}</span>
              </motion.div>
            );
          })}
        </div>
        {isHost ? (
          <button
            type="button"
            className="btn btn--lime btn--block"
            disabled={busy || who.submitted.length < 2}
            onClick={() => void run("deal")}
          >
            🃏 Deal now ({who.submitted.length} written)
          </button>
        ) : (
          <Waiting text="Cards get dealt when everyone has written" />
        )}
      </div>
    );
  }

  if (who.phase === "done") {
    return (
      <div className="flex flex-col gap-5">
        <Podium players={view.players} />
        <CardGrid view={view} reveal />
        <Scoreboard players={view.players} highlight={me} />
        {isHost && (
          <button type="button" className="btn btn--cyan btn--block" disabled={busy} onClick={() => void run("round")}>
            ➕ Another round (keep scores)
          </button>
        )}
        <WinnerActions isHost={isHost} run={run} busy={busy} />
      </div>
    );
  }

  const turn = find(who.turnId);
  const myTurn = who.turnId === me;
  return (
    <div className="flex flex-col gap-5">
      <Confetti fire={solved ? myCard?.place : 0} />
      <Banner k={who.turnId ?? "x"} color={myTurn ? "var(--lime)" : "var(--yellow)"}>
        {myTurn ? "🎤 Your turn: ask a yes/no question!" : `🎤 ${nameOf(turn, me)}'s turn to ask`}
      </Banner>
      {(myTurn || isHost) && (
        <button type="button" disabled={busy} className="btn btn--ghost" onClick={() => void run("next")}>
          Next player ➜
        </button>
      )}

      <CardGrid view={view} />

      {!solved ? (
        <motion.form
          key={shake}
          animate={shake ? { x: [0, -14, 14, -10, 10, 0] } : {}}
          transition={{ duration: 0.45 }}
          className="sticker flex gap-2 bg-[color:var(--pink)] p-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!guess.trim()) return;
            const res = await run("guess", { text: guess });
            const mine = res?.view?.who?.cards.find((c) => c.id === me);
            if (!mine?.place) setShake((s) => s + 1);
            setGuess("");
          }}
        >
          <input
            className="field flex-1"
            value={guess}
            onChange={(e) => setGuess(e.target.value)}
            placeholder="Who am I?"
            maxLength={60}
            autoComplete="off"
          />
          <button type="submit" disabled={busy || !guess.trim()} className="btn btn--lime">
            Guess
          </button>
        </motion.form>
      ) : (
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1, rotate: [0, -6, 6, 0] }}
          className="sticker bg-[color:var(--lime)] p-4 text-center font-display text-xl"
        >
          {PLACES[myCard?.place ?? 0] ?? "🎉"} You got it! +{myCard?.points}
        </motion.div>
      )}

      {who.feed.length > 0 && (
        <div className="panel flex flex-col gap-2 p-3">
          <span className="font-display px-1 text-sm">Guesses</span>
          <AnimatePresence initial={false}>
            {who.feed.map((g) => {
              const p = find(g.playerId);
              return (
                <motion.div
                  key={g.id}
                  layout
                  initial={{ x: -40, opacity: 0 }}
                  animate={{ x: 0, opacity: 1 }}
                  className="flex items-center gap-2 rounded-xl px-2 py-1"
                  style={{ background: g.correct ? "rgba(166,255,77,0.2)" : "rgba(255,255,255,0.05)" }}
                >
                  <Avatar name={p?.name ?? "?"} color={p?.color ?? 0} size={26} />
                  <span className="flex-1 truncate text-sm">
                    <b>{nameOf(p, me)}</b>: {g.guess}
                  </span>
                  <span>{g.correct ? "✅" : "❌"}</span>
                  {isHost && !g.correct && !who.cards.find((c) => c.id === g.playerId)?.place && (
                    <button type="button" className="chip" disabled={busy} onClick={() => void run("accept", { guessId: g.id })}>
                      count it
                    </button>
                  )}
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}

      <Scoreboard players={view.players} highlight={me} />
      {isHost && (
        <button type="button" className="btn btn--ghost btn--block" disabled={busy} onClick={() => void run("end")}>
          🏁 Finish the round now
        </button>
      )}
    </div>
  );
}

function CardGrid({ view, reveal }: { view: GameProps["view"]; reveal?: boolean }) {
  const who = view.who!;
  const find = playerMap(view);
  const big = who.cards.length > 8;
  return (
    <div className={`grid gap-3 ${big ? "grid-cols-3" : "grid-cols-2"}`}>
      {who.cards.map((c, i) => {
        const p = find(c.id);
        const mine = c.id === view.meId;
        const hidden = c.character === null;
        return (
          <motion.div
            key={c.id}
            initial={{ y: 60, opacity: 0, rotate: i % 2 ? 6 : -6 }}
            animate={{ y: 0, opacity: 1, rotate: i % 2 ? 1.5 : -1.5 }}
            transition={{ delay: Math.min(i, 12) * 0.06, type: "spring", stiffness: 240, damping: 16 }}
            className={`flip ${big ? "h-28" : "h-36"} ${hidden ? "" : "flip--flipped"}`}
          >
            <div className="flip__inner">
              <div
                className="flip__face card-back-pattern flex flex-col items-center justify-center"
                style={{ ["--card-color" as string]: colorOf(p?.color ?? i) }}
              >
                <span className="qmark">?</span>
                <span className="text-xs font-black">{mine ? "THAT'S YOU" : p?.name}</span>
              </div>
              <div className="flip__face flip__back answer-card flex flex-col items-center justify-center gap-1 p-2 text-center">
                <span className="text-[11px] font-black uppercase opacity-60">{mine ? "You are" : `${p?.name ?? "?"} is`}</span>
                <span className={`font-display leading-tight ${big ? "text-sm" : "text-lg"}`}>{c.character}</span>
                {c.place ? (
                  <span className="chip" style={{ background: "var(--lime)" }}>
                    {PLACES[c.place] ?? `#${c.place}`} +{c.points}
                  </span>
                ) : reveal ? null : (
                  <span className="text-[11px] font-bold opacity-50">still guessing</span>
                )}
              </div>
            </div>
          </motion.div>
        );
      })}
    </div>
  );
}
