"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import type { NeverStatement } from "@/lib/play/types";
import { Avatar, Confetti, Podium, Scoreboard, Waiting } from "../ui";
import { Banner, WinnerActions, nameOf, playerMap, type GameProps } from "./common";

const HAVE_HINTS = ["Snuck into something I wasn't invited to", "Cried at a cartoon", "Lied my way out of a fine"];
const NEVER_HINTS = ["Been on a plane", "Eaten sushi", "Watched a full cricket match"];

export function NeverGame({ view, run, busy, isHost }: GameProps) {
  const g = view.never!;
  const me = view.meId;
  const find = playerMap(view);
  const reader = find(g.readerId);
  const iRead = g.readerId === me;

  if (g.phase === "writing") return <Writing view={view} run={run} busy={busy} isHost={isHost} />;

  if (g.phase === "done") {
    return (
      <div className="flex flex-col gap-5">
        <Podium players={view.players} title="BEST BLUFFER" />
        <Scoreboard players={view.players} highlight={me} />
        <WinnerActions isHost={isHost} run={run} busy={busy} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <span className="chip" style={{ background: "var(--lime)" }}>
          🫣 Double Bluff
        </span>
        <span className="chip">
          {g.left} statement{g.left === 1 ? "" : "s"} left
        </span>
      </div>

      {g.phase === "voting" && (
        <>
          <Banner k={`r${g.turn}`} color={iRead ? "var(--lime)" : "var(--yellow)"}>
            {iRead ? "🎤 You're reading! Say it like it's yours." : `🎤 ${nameOf(reader, me)} is reading`}
          </Banner>
          {iRead ? (
            <StatementCard text={g.statement ?? ""} secret k={g.turn} />
          ) : (
            <motion.div
              key={g.turn}
              initial={{ rotateY: 90 }}
              animate={{ rotateY: 0 }}
              className="sticker card-back-pattern--dots flex h-36 items-center justify-center"
            >
              <span className="font-display text-xl text-[color:var(--ink)]">Listen to {reader?.name} 👂</span>
            </motion.div>
          )}
          {iRead ? (
            <div className="flex flex-col gap-2">
              <p className="text-center text-sm font-bold opacity-80">
                {g.isMine ? "Psst, this one is YOURS." : "Psst, this is NOT yours. Sell it anyway."} Everyone votes on their phones.
              </p>
              <VoteProgress view={view} />
              <button type="button" className="btn btn--ghost btn--block" disabled={busy || !g.voted.length} onClick={() => void run("force")}>
                Reveal now
              </button>
            </div>
          ) : (
            <Vote key={g.turn} view={view} run={run} busy={busy} isHost={isHost} />
          )}
        </>
      )}

      {g.phase === "reveal" && g.reveal && <Reveal key={g.turn} view={view} run={run} busy={busy} isHost={isHost} />}

      <Scoreboard players={view.players} highlight={me} />
    </div>
  );
}

function StatementCard({ text, secret, k }: { text: string; secret?: boolean; k: string | number }) {
  return (
    <motion.div
      key={k}
      initial={{ rotateY: 180, scale: 0.6 }}
      animate={{ rotateY: 0, scale: 1, rotate: -2 }}
      transition={{ type: "spring", stiffness: 180, damping: 14 }}
      className="prompt-card relative mx-2 p-6 text-center"
    >
      {secret && (
        <span className="chip absolute -top-3 left-4" style={{ background: "var(--pink)", color: "var(--paper)" }}>
          🤫 only you see this
        </span>
      )}
      <p className="text-sm font-bold opacity-70">&ldquo;I have...&rdquo; or &ldquo;I have never...&rdquo;</p>
      <p className="font-display mt-2 text-2xl leading-snug">{text}</p>
    </motion.div>
  );
}

function VoteProgress({ view }: { view: GameProps["view"] }) {
  const g = view.never!;
  return (
    <div className="panel flex flex-wrap justify-center gap-3 p-3">
      {view.players
        .filter((p) => p.id !== g.readerId)
        .map((p) => {
          const ok = g.voted.includes(p.id);
          return (
            <motion.div key={p.id} animate={{ scale: ok ? [1, 1.25, 1] : 1 }} className="flex flex-col items-center gap-1">
              <Avatar name={p.name} color={p.color} size={36} dim={!ok} />
              <span className="text-[11px] font-bold">{ok ? "🗳️ voted" : "thinking"}</span>
            </motion.div>
          );
        })}
    </div>
  );
}

function Vote({ view, run, busy }: GameProps) {
  const g = view.never!;
  const me = view.meId;
  const [who, setWho] = useState<string | null>(null);
  const [has, setHas] = useState<boolean | null>(null);

  if (g.myVote) {
    const p = view.players.find((x) => x.id === g.myVote!.who);
    return (
      <div className="flex flex-col gap-3">
        <motion.div initial={{ scale: 0.6 }} animate={{ scale: 1 }} className="sticker bg-[color:var(--cyan)] p-4 text-center font-display text-lg">
          You said: {nameOf(p, me)} {g.myVote.has ? "HAS" : "has NEVER"} 🗳️
        </motion.div>
        <VoteProgress view={view} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <span className="font-display text-center text-lg">Whose is it?</span>
      <div className="grid grid-cols-3 gap-3">
        {view.players.map((p) => (
          <motion.button
            key={p.id}
            type="button"
            whileTap={{ scale: 0.9 }}
            animate={{ scale: who === p.id ? 1.08 : 1, rotate: who === p.id ? -3 : 0 }}
            onClick={() => setWho(p.id)}
            className="sticker flex flex-col items-center gap-1 p-2"
            style={{ background: who === p.id ? "var(--yellow)" : "var(--paper)" }}
          >
            <Avatar name={p.name} color={p.color} size={40} />
            <span className="max-w-full truncate text-xs font-black">{p.id === me ? "Me" : p.name}</span>
          </motion.button>
        ))}
      </div>
      <span className="font-display text-center text-lg">And is it true?</span>
      <div className="grid grid-cols-2 gap-3">
        <button type="button" className={`btn ${has === true ? "btn--lime" : "btn--ghost"}`} onClick={() => setHas(true)}>
          ✅ They HAVE
        </button>
        <button type="button" className={`btn ${has === false ? "btn--orange" : "btn--ghost"}`} onClick={() => setHas(false)}>
          🙅 They NEVER
        </button>
      </div>
      <button
        type="button"
        disabled={busy || !who || has === null}
        className="btn btn--pink btn--big btn--block"
        onClick={() => void run("vote", { who, has })}
      >
        Lock my vote 🔒
      </button>
    </div>
  );
}

function Reveal({ view, run, busy, isHost }: GameProps) {
  const g = view.never!;
  const r = g.reveal!;
  const me = view.meId;
  const find = playerMap(view);
  const owner = find(r.ownerId);
  const [stage, setStage] = useState(0);
  useEffect(() => {
    const a = setTimeout(() => setStage(1), 900);
    const b = setTimeout(() => setStage(2), 2000);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [g.turn]);
  const canNext = isHost || g.readerId === me || r.ownerId === me;

  return (
    <div className="flex flex-col items-center gap-4">
      <Confetti fire={stage === 2 ? g.turn : 0} count={70} />
      <StatementCard text={g.statement ?? ""} k={`rev-${g.turn}`} />
      <AnimatePresence>
        {stage >= 1 && (
          <motion.div
            initial={{ scale: 0, rotate: -40 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 12 }}
            className="flex flex-col items-center gap-2"
          >
            <span className="text-sm font-black opacity-70">IT WAS</span>
            {owner && <Avatar name={owner.name} color={owner.color} size={84} />}
            <span className="font-display stroke-text text-4xl text-[color:var(--yellow)]">{nameOf(owner, me)}!</span>
            {g.readerId === r.ownerId ? (
              <span className="chip" style={{ background: "var(--cyan)" }}>
                The reader read their own 😮
              </span>
            ) : (
              <span className="chip" style={{ background: "var(--orange)" }}>
                Bluffed by {nameOf(find(g.readerId), me)} 🎭
              </span>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {stage >= 2 && (
          <motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="flex w-full flex-col gap-4">
            {r.has ? (
              <motion.div
                animate={{ rotate: [-2, 2, -2] }}
                transition={{ repeat: Infinity, duration: 1.2 }}
                className="sticker bg-[color:var(--pink)] p-5 text-center"
              >
                <div className="font-display text-3xl text-[color:var(--paper)]">STORY TIME! 📖</div>
                <div className="mt-1 font-bold text-[color:var(--paper)]">
                  {r.ownerId === me ? "You HAVE. Spill it." : `${owner?.name} HAS. Make them explain.`}
                </div>
              </motion.div>
            ) : (
              <div className="sticker bg-[color:var(--violet)] p-5 text-center font-display text-2xl text-[color:var(--paper)]">
                NEVER! 😇
              </div>
            )}
            <div className="panel flex flex-col gap-2 p-3">
              <div className="flex items-center gap-2 rounded-xl px-2 py-1" style={{ background: "rgba(255,225,77,0.15)" }}>
                <span className="flex-1 text-sm font-bold">🎤 {nameOf(find(g.readerId), me)} (reader)</span>
                <span className="font-display">+{r.readerPoints}</span>
              </div>
              {r.votes.map((v) => {
                const p = find(v.playerId);
                return (
                  <div key={v.playerId} className="flex items-center gap-2 px-2 text-sm">
                    <Avatar name={p?.name ?? "?"} color={p?.color ?? 0} size={22} />
                    <span className="flex-1 truncate">
                      <b>{nameOf(p, me)}</b> said {nameOf(find(v.who), me)}, {v.has ? "has" : "never"}
                    </span>
                    <span className="font-display">{v.points ? `+${v.points}` : "0"}</span>
                  </div>
                );
              })}
            </div>
            {canNext ? (
              <button type="button" disabled={busy} className="btn btn--lime btn--big btn--block btn--pulse" onClick={() => void run("next")}>
                {g.left ? "Next statement ➜" : "See who won 🏆"}
              </button>
            ) : (
              <Waiting text="Story first, then next statement" />
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Writing({ view, run, busy, isHost }: GameProps) {
  const g = view.never!;
  const me = view.meId;
  const done = g.submitted.includes(me);
  const [haves, setHaves] = useState<string[]>(() => fill(g.mine, true));
  const [nevers, setNevers] = useState<string[]>(() => fill(g.mine, false));
  const ok = (l: string[]) => l.filter((s) => s.trim()).length >= 2;
  const [editing, setEditing] = useState(false);

  if (done && !editing) {
    return (
      <div className="flex flex-col gap-5">
        <Banner k="sealed" color="var(--lime)">
          Locked in 🔒 Waiting for the others
        </Banner>
        <WritersRow view={view} />
        <button type="button" className="btn btn--ghost btn--block" onClick={() => setEditing(true)}>
          ✏️ Change mine
        </button>
        {isHost && (
          <button type="button" className="btn btn--lime btn--block" disabled={busy || g.submitted.length < 2} onClick={() => void run("begin")}>
            ▶ Start reading now ({g.submitted.length} ready)
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <Banner k="write" color="var(--lime)">
        🫣 Double Bluff: write your secrets
      </Banner>
      <p className="text-center text-sm font-bold opacity-80">
        2 or 3 things you HAVE done, and 2 or 3 you have NEVER done. Someone random will read them out as if they were theirs.
      </p>
      <ListBox title="✅ I HAVE…" color="var(--lime)" items={haves} setItems={setHaves} hints={HAVE_HINTS} />
      <ListBox title="🙅 I have NEVER…" color="var(--orange)" items={nevers} setItems={setNevers} hints={NEVER_HINTS} />
      <button
        type="button"
        className="btn btn--pink btn--big btn--block"
        disabled={busy || !ok(haves) || !ok(nevers)}
        onClick={async () => {
          const list: NeverStatement[] = [
            ...haves.filter((s) => s.trim()).map((text) => ({ text, has: true })),
            ...nevers.filter((s) => s.trim()).map((text) => ({ text, has: false })),
          ];
          await run("write", { list });
          setEditing(false);
        }}
      >
        Seal my secrets 🔒
      </button>
      <WritersRow view={view} />
    </div>
  );
}

function fill(mine: NeverStatement[], has: boolean) {
  const list = mine.filter((m) => m.has === has).map((m) => m.text);
  while (list.length < 3) list.push("");
  return list.slice(0, 3);
}

function ListBox({
  title,
  color,
  items,
  setItems,
  hints,
}: {
  title: string;
  color: string;
  items: string[];
  setItems: (l: string[]) => void;
  hints: string[];
}) {
  return (
    <div className="sticker flex flex-col gap-2 p-4" style={{ background: color }}>
      <span className="font-display text-lg">{title}</span>
      {items.map((v, i) => (
        <input
          key={i}
          className="field"
          value={v}
          maxLength={120}
          placeholder={`${hints[i]}${i === 2 ? " (optional)" : ""}`}
          onChange={(e) => setItems(items.map((x, j) => (j === i ? e.target.value : x)))}
        />
      ))}
    </div>
  );
}

function WritersRow({ view }: { view: GameProps["view"] }) {
  const g = view.never!;
  return (
    <div className="panel flex flex-wrap justify-center gap-4 p-4">
      {view.players.map((p) => {
        const ok = g.submitted.includes(p.id);
        return (
          <div key={p.id} className="flex flex-col items-center gap-1">
            <Avatar name={p.name} color={p.color} host={p.isHost} dim={!ok} />
            <span className="text-xs font-bold">{ok ? "✅ ready" : "✍️ writing"}</span>
          </div>
        );
      })}
    </div>
  );
}
