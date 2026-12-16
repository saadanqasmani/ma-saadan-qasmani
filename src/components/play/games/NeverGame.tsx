"use client";

import { motion } from "motion/react";
import { useState } from "react";
import { Avatar, Confetti, Podium, Scoreboard, Waiting } from "../ui";
import { Banner, WinnerActions, nameOf, playerMap, type GameProps } from "./common";

/*
 * Never Has Saadan Ever, phone side. One line on every phone; a secret
 * I have / I haven't; the count; everyone picks who; the names come out.
 */
export function NeverGame({ view, run, busy, isHost }: GameProps) {
  const g = view.never!;
  const me = view.meId;

  if (g.phase === "done") {
    return (
      <div className="flex flex-col gap-5">
        <Podium players={view.players} title="MIND READER" />
        <Scoreboard players={view.players} highlight={me} />
        <WinnerActions isHost={isHost} run={run} busy={busy} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <span className="chip" style={{ background: "var(--lime)" }}>
          🫣 Never Has Saadan Ever
        </span>
        <span className="chip">
          {g.turn} / {g.total}
        </span>
      </div>

      <Statement text={g.statement} k={g.turn} />

      {g.phase === "answering" && <Answering view={view} run={run} busy={busy} isHost={isHost} />}
      {g.phase === "voting" && <Voting key={g.turn} view={view} run={run} busy={busy} isHost={isHost} />}
      {g.phase === "reveal" && <Reveal key={g.turn} view={view} run={run} busy={busy} isHost={isHost} />}

      <Scoreboard players={view.players} highlight={me} />
      {isHost && (
        <button type="button" className="btn btn--ghost btn--block" disabled={busy} onClick={() => void run("end")}>
          🏁 Finish the game now
        </button>
      )}
    </div>
  );
}

function Statement({ text, k }: { text: string; k: number }) {
  return (
    <motion.div
      key={k}
      initial={{ rotateY: 90, scale: 0.8 }}
      animate={{ rotateY: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 220, damping: 16 }}
      className="prompt-card p-5 text-center"
    >
      <p className="text-sm font-black uppercase tracking-wide opacity-70">Never have I ever...</p>
      <p className="font-display mt-2 text-2xl leading-snug">{text}</p>
    </motion.div>
  );
}

function Progress({ view, ids, done, label }: { view: GameProps["view"]; ids: string[]; done: string[]; label: [string, string] }) {
  const find = playerMap(view);
  const left = ids.length - done.length;
  return (
    <div className="panel p-3">
      <p className="mb-2 text-center text-sm font-bold">
        {left ? `Waiting on ${left} of ${ids.length}` : "Everyone's in!"}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        {ids.map((id) => {
          const p = find(id);
          if (!p) return null;
          const ok = done.includes(id);
          return (
            <motion.div key={id} animate={{ scale: ok ? [1, 1.2, 1] : 1 }} className="flex w-14 flex-col items-center gap-1">
              <Avatar name={p.name} color={p.color} size={30} dim={!ok} />
              <span className="w-full truncate text-center text-[10px] font-bold">{ok ? label[0] : label[1]}</span>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

function Answering({ view, run, busy, isHost }: GameProps) {
  const g = view.never!;
  const all = view.players.map((p) => p.id);
  return (
    <div className="flex flex-col gap-4">
      {g.myAnswer === null ? (
        <>
          <Banner k={`a${g.turn}`}>🤫 Answer in secret. Nobody sees it.</Banner>
          <div className="grid grid-cols-2 gap-3">
            <button type="button" disabled={busy} className="btn btn--pink btn--big" onClick={() => void run("answer", { has: true })}>
              🙋 I have
            </button>
            <button type="button" disabled={busy} className="btn btn--lime btn--big" onClick={() => void run("answer", { has: false })}>
              😇 I haven&apos;t
            </button>
          </div>
        </>
      ) : (
        <motion.div initial={{ scale: 0.7 }} animate={{ scale: 1 }} className="sticker bg-[color:var(--cyan)] p-4 text-center font-display text-lg">
          You said: {g.myAnswer ? "I HAVE 🙋" : "I HAVEN'T 😇"}
          <span className="mt-1 block text-xs font-bold opacity-70">Keep a straight face.</span>
        </motion.div>
      )}
      <Progress view={view} ids={all} done={g.answeredIds} label={["answered", "thinking"]} />
      {isHost && g.answeredIds.length > 0 && g.answeredIds.length < all.length && (
        <button type="button" className="btn btn--ghost btn--block" disabled={busy} onClick={() => void run("force")}>
          Stop waiting and show the count
        </button>
      )}
    </div>
  );
}

function Count({ n, of }: { n: number; of: number }) {
  return (
    <motion.div
      initial={{ scale: 0, rotate: -20 }}
      animate={{ scale: 1, rotate: -2 }}
      transition={{ type: "spring", stiffness: 260, damping: 12 }}
      className="sticker bg-[color:var(--yellow)] p-4 text-center text-[color:var(--ink)]"
    >
      <span className="font-display text-5xl">{n}</span>
      <span className="block font-display text-lg">
        of {of} {n === 1 ? "person has" : "people have"} 👀
      </span>
    </motion.div>
  );
}

function Voting({ view, run, busy, isHost }: GameProps) {
  const g = view.never!;
  const me = view.meId;
  const find = playerMap(view);
  const [picks, setPicks] = useState<string[]>([]);
  const toggle = (id: string) =>
    setPicks((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= g.needed ? [...cur.slice(1), id] : [...cur, id]));

  return (
    <div className="flex flex-col gap-4">
      <Count n={g.haveCount ?? 0} of={g.answeredIds.length} />

      {g.canVote && !g.myPicks && (
        <>
          <Banner k={`v${g.turn}`} color="var(--lime)">
            🕵️ Who {g.needed === 1 ? "is the one" : `are the ${g.needed}`}? Tap {g.needed === 1 ? "a name" : `${g.needed} names`}.
          </Banner>
          {g.myAnswer && <p className="text-center text-xs font-bold opacity-70">You count as one of them, so pick the others.</p>}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {g.pool.map((id) => {
              const p = find(id);
              const on = picks.includes(id);
              return (
                <motion.button
                  type="button"
                  key={id}
                  whileTap={{ scale: 0.92 }}
                  onClick={() => toggle(id)}
                  className="flex items-center gap-2 rounded-2xl border-4 border-[color:var(--ink)] px-2 py-2 text-left font-bold"
                  style={{ background: on ? "var(--pink)" : "rgba(255,255,255,0.08)", color: on ? "var(--ink)" : undefined }}
                >
                  <Avatar name={p?.name ?? "?"} color={p?.color ?? 0} size={26} />
                  <span className="flex-1 truncate text-sm">{p?.name}</span>
                  {on && <span aria-hidden>🙋</span>}
                </motion.button>
              );
            })}
          </div>
          <button
            type="button"
            disabled={busy || picks.length !== g.needed}
            className="btn btn--lime btn--big btn--block"
            onClick={() => void run("vote", { picks })}
          >
            {picks.length === g.needed ? "🗳️ Lock it in" : `Pick ${g.needed - picks.length} more`}
          </button>
        </>
      )}

      {g.myPicks && (
        <div className="sticker bg-[color:var(--cyan)] p-3 text-center font-bold">
          🗳️ You picked: {g.myPicks.map((id) => nameOf(find(id), me)).join(", ")}
        </div>
      )}
      {!g.canVote && <p className="text-center text-sm font-bold opacity-80">Nothing for you to guess this time. Watch the others sweat.</p>}

      <Progress view={view} ids={g.voters} done={g.voted} label={["voted", "thinking"]} />
      {g.voted.length < g.voters.length && <Waiting text="Waiting for the votes" />}
      {isHost && (
        <button type="button" className="btn btn--ghost btn--block" disabled={busy} onClick={() => void run("force")}>
          Show the names now
        </button>
      )}
    </div>
  );
}

function Reveal({ view, run, busy, isHost }: GameProps) {
  const g = view.never!;
  const me = view.meId;
  const find = playerMap(view);
  const r = g.reveal;
  if (!r) return <Waiting text="Counting" />;
  const mine = r.votes.find((v) => v.playerId === me);
  const best = Math.max(0, ...r.votes.map((v) => v.points));
  const stars = r.votes.filter((v) => v.points === best && best > 0);

  return (
    <div className="flex flex-col gap-4">
      <Confetti fire={mine && mine.points > 0 ? `n${g.turn}` : null} count={70} />
      <Count n={r.haves.length} of={g.answeredIds.length} />

      {r.haves.length ? (
        <div className="panel p-4">
          <p className="mb-3 text-center font-display text-lg">🙋 They have!</p>
          <div className="flex flex-wrap justify-center gap-3">
            {r.haves.map((id, i) => {
              const p = find(id);
              return (
                <motion.div
                  key={id}
                  initial={{ y: 30, opacity: 0, scale: 0.5 }}
                  animate={{ y: 0, opacity: 1, scale: 1 }}
                  transition={{ delay: 0.3 + Math.min(i, 15) * 0.15, type: "spring", stiffness: 300, damping: 14 }}
                  className="flex w-16 flex-col items-center gap-1"
                >
                  <Avatar name={p?.name ?? "?"} color={p?.color ?? 0} size={44} />
                  <span className="w-full truncate text-center text-xs font-black">{nameOf(p, me)}</span>
                </motion.div>
              );
            })}
          </div>
          <p className="mt-3 text-center text-sm font-bold opacity-80">🎤 Story time. Spill it.</p>
        </div>
      ) : (
        <div className="sticker bg-[color:var(--lime)] p-4 text-center font-display text-lg text-[color:var(--ink)]">Nobody has. Saints, all of you. 😇</div>
      )}

      {mine && (
        <div className="sticker bg-[color:var(--cyan)] p-3 text-center font-display text-lg">
          {mine.points ? `You got ${mine.points} right! +${mine.points}` : "You got none right 🙈"}
        </div>
      )}
      {stars.length > 0 && (
        <p className="text-center text-sm font-bold">
          🔮 Best guess: {stars.slice(0, 5).map((v) => nameOf(find(v.playerId), me)).join(", ")}
          {stars.length > 5 ? ` and ${stars.length - 5} more` : ""}
        </p>
      )}

      {isHost ? (
        <button type="button" disabled={busy} className="btn btn--lime btn--big btn--block btn--pulse" onClick={() => void run("next")}>
          {g.turn >= g.total ? "🏆 See who won" : "Next line ➡️"}
        </button>
      ) : (
        <Waiting text="The host moves on when the stories are done" />
      )}
    </div>
  );
}
