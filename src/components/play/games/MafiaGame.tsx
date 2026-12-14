"use client";

import { motion } from "motion/react";
import { useState } from "react";
import type { MafiaRole } from "@/lib/play/types";
import { Avatar, Confetti, Scoreboard, Waiting } from "../ui";
import { Banner, WinnerActions, nameOf, playerMap, type GameProps } from "./common";

const ROLE: Record<MafiaRole, { emoji: string; name: string; color: string; job: string }> = {
  mafia: { emoji: "🔪", name: "Mafia", color: "var(--pink)", job: "Each night, agree with your partner on who to get rid of. By day, blend in." },
  doctor: { emoji: "🩺", name: "Doctor", color: "var(--lime)", job: "Each night, pick one person to save. You can save yourself." },
  police: { emoji: "👮", name: "Policeman", color: "var(--cyan)", job: "Each night, check one person. Your phone tells you if they're Mafia." },
  civilian: { emoji: "🙂", name: "Civilian", color: "var(--yellow)", job: "No powers, just your nose. Find the Mafia and vote them out by day." },
};

export function MafiaGame({ view, run, busy, isHost }: GameProps) {
  const g = view.mafia!;
  const me = view.meId;
  const alive = g.alive.includes(me);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <span className="chip" style={{ background: "var(--violet)", color: "var(--paper)" }}>
          🔪 Mafia · {g.mafiaCount} hiding
        </span>
        <span className="chip">
          {g.alive.length} alive{g.night ? ` · night ${g.night}` : ""}
        </span>
      </div>

      {g.phase !== "roles" && g.phase !== "done" && <RolePeek role={g.myRole} dead={!alive} />}

      {g.phase === "roles" && <Roles view={view} run={run} busy={busy} isHost={isHost} />}
      {g.phase === "night" && (alive ? <Night key={g.night} view={view} run={run} busy={busy} isHost={isHost} /> : <Ghost />)}
      {g.phase === "morning" && <Morning view={view} run={run} busy={busy} isHost={isHost} />}
      {g.phase === "day" && (alive ? <Day key={g.night} view={view} run={run} busy={busy} isHost={isHost} /> : <Ghost />)}
      {g.phase === "verdict" && <Verdict view={view} run={run} busy={busy} isHost={isHost} />}
      {g.phase === "done" && <Done view={view} run={run} busy={busy} isHost={isHost} />}

      {(g.phase === "night" || g.phase === "day" || g.phase === "roles") && (
        <Progress view={view} ids={g.phase === "roles" ? view.players.map((p) => p.id) : g.alive} done={g.done} />
      )}
      {isHost && (g.phase === "night" || g.phase === "day" || g.phase === "roles") && (
        <button type="button" className="btn btn--ghost btn--block" disabled={busy} onClick={() => void run("force")}>
          {g.phase === "roles" ? "Start the night without waiting" : g.phase === "night" ? "End the night now" : "Count the votes now"}
        </button>
      )}
      {g.phase !== "done" && <Graveyard view={view} />}
      {isHost && g.phase !== "done" && (
        <button type="button" className="btn btn--ghost btn--block" disabled={busy} onClick={() => void run("end")}>
          🏁 End this game and show the roles
        </button>
      )}
    </div>
  );
}

function RoleCard({ role, flipped, onTap }: { role: MafiaRole | null; flipped: boolean; onTap: () => void }) {
  const r = role ? ROLE[role] : null;
  return (
    <button type="button" onClick={onTap} className={`flip h-60 w-full ${flipped ? "flip--flipped" : ""}`}>
      <div className="flip__inner">
        <div className="flip__face card-back-pattern flex flex-col items-center justify-center gap-2" style={{ ["--card-color" as string]: "var(--violet)" }}>
          <span className="qmark">?</span>
          <span className="text-sm font-black">Tap to peek. Hide your screen!</span>
        </div>
        <div className="flip__face flip__back answer-card flex flex-col items-center justify-center gap-2 p-4 text-center" style={{ background: r?.color }}>
          <span className="text-6xl">{r?.emoji}</span>
          <span className="font-display text-3xl text-[color:var(--ink)]">{r?.name ?? "?"}</span>
          <span className="text-sm font-bold text-[color:var(--ink)]">{r?.job}</span>
        </div>
      </div>
    </button>
  );
}

function Team({ view }: { view: GameProps["view"] }) {
  const g = view.mafia!;
  const find = playerMap(view);
  const partners = g.team.filter((id) => id !== view.meId);
  if (g.myRole !== "mafia") return null;
  return (
    <p className="sticker bg-[color:var(--pink)] p-3 text-center font-bold text-[color:var(--ink)]">
      {partners.length ? `🤝 Your partner: ${partners.map((id) => find(id)?.name).join(", ")}` : "🐺 You're working alone."}
    </p>
  );
}

function Roles({ view, run, busy }: GameProps) {
  const g = view.mafia!;
  const [open, setOpen] = useState(false);
  const ready = g.myPick === "ready";
  return (
    <div className="flex flex-col gap-4">
      <Banner k="roles" color="var(--violet)">
        <span className="text-[color:var(--paper)]">🃏 Your secret role. Don&apos;t let anyone see!</span>
      </Banner>
      <RoleCard role={g.myRole} flipped={open} onTap={() => setOpen((v) => !v)} />
      {open && <Team view={view} />}
      {ready ? (
        <Waiting text="Waiting for everyone to read their card" />
      ) : (
        <button type="button" disabled={busy} className="btn btn--lime btn--big btn--block" onClick={() => void run("ready")}>
          😶 Got it, I&apos;m ready
        </button>
      )}
    </div>
  );
}

function RolePeek({ role, dead }: { role: MafiaRole | null; dead: boolean }) {
  const [open, setOpen] = useState(false);
  const r = role ? ROLE[role] : null;
  return (
    <button type="button" className="btn btn--ghost btn--block" onClick={() => setOpen((v) => !v)}>
      {dead ? "👻 You're out · " : ""}
      {open && r ? `${r.emoji} You are the ${r.name}` : "🙈 Tap to peek at your role"}
    </button>
  );
}

function Ghost() {
  return (
    <div className="sticker bg-[color:var(--paper)] p-5 text-center text-[color:var(--ink)]">
      <span className="text-5xl">👻</span>
      <p className="mt-2 font-display text-xl">You&apos;re out.</p>
      <p className="text-sm font-bold opacity-70">Watch quietly. No hints, no faces!</p>
    </div>
  );
}

function Picker({ ids, view, picked, onPick, busy, extra }: {
  ids: string[];
  view: GameProps["view"];
  picked: string | null;
  onPick: (id: string) => void;
  busy: boolean;
  extra?: (id: string) => React.ReactNode;
}) {
  const find = playerMap(view);
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {ids.map((id) => {
        const p = find(id);
        const on = picked === id;
        return (
          <motion.button
            type="button"
            key={id}
            disabled={busy}
            whileTap={{ scale: 0.92 }}
            onClick={() => onPick(id)}
            className="flex items-center gap-2 rounded-2xl border-4 border-[color:var(--ink)] px-2 py-2 text-left font-bold"
            style={{ background: on ? "var(--yellow)" : "rgba(255,255,255,0.08)", color: on ? "var(--ink)" : undefined }}
          >
            <Avatar name={p?.name ?? "?"} color={p?.color ?? 0} size={26} />
            <span className="flex-1 truncate text-sm">{nameOf(p, view.meId)}</span>
            {extra?.(id)}
          </motion.button>
        );
      })}
    </div>
  );
}

function Night({ view, run, busy }: GameProps) {
  const g = view.mafia!;
  const me = view.meId;
  const find = playerMap(view);
  const role = g.myRole ?? "civilian";
  const picked = g.myPick;

  const ids =
    role === "mafia"
      ? g.alive.filter((id) => !g.team.includes(id))
      : role === "doctor"
        ? g.alive
        : g.alive.filter((id) => id !== me);
  const ask =
    role === "mafia"
      ? "🔪 Who goes tonight? You and your partner must pick the same person."
      : role === "doctor"
        ? "🩺 Who do you save tonight?"
        : role === "police"
          ? "👮 Who do you check tonight?"
          : "🤔 Who do you suspect? (Everyone taps, so nobody can tell who's who.)";
  const locked = role === "police" && Boolean(g.checkNow);
  const partnerPicks = Object.entries(g.teamPicks).filter(([id]) => id !== me);

  return (
    <div className="flex flex-col gap-4">
      <Banner k={`n${g.night}`} color="var(--violet)">
        <span className="text-[color:var(--paper)]">🌙 Night {g.night}. Phones close to your chest.</span>
      </Banner>
      <p className="text-center font-bold">{ask}</p>
      {role === "mafia" && partnerPicks.length > 0 && (
        <p className="sticker bg-[color:var(--pink)] p-2 text-center text-sm font-bold text-[color:var(--ink)]">
          {partnerPicks.map(([id, t]) => `${find(id)?.name} wants ${nameOf(find(t), me)}`).join(" · ")}
          {picked && partnerPicks.every(([, t]) => t === picked) ? " ✅ agreed" : " · match them to agree"}
        </p>
      )}
      {locked ? (
        <motion.div
          initial={{ rotateY: 90 }}
          animate={{ rotateY: 0 }}
          className="sticker p-5 text-center font-display text-xl text-[color:var(--ink)]"
          style={{ background: g.checkNow!.isMafia ? "var(--pink)" : "var(--lime)" }}
        >
          {nameOf(find(g.checkNow!.target), me)} {g.checkNow!.isMafia ? "IS MAFIA 🔪" : "is not Mafia ✅"}
          <span className="mt-1 block text-xs font-bold opacity-70">Keep it to yourself. Steer the vote tomorrow.</span>
        </motion.div>
      ) : (
        <Picker ids={ids} view={view} picked={picked} busy={busy} onPick={(id) => void run("night", { target: id })} />
      )}
      {picked && !locked && role !== "mafia" && <Waiting text="Done. Waiting for the night to end" />}
      {role === "police" && g.checks.length > 0 && (
        <div className="panel p-3 text-sm font-bold">
          <p className="mb-1 opacity-70">Your notebook</p>
          {g.checks.map((c) => (
            <p key={`${c.night}-${c.target}`}>
              Night {c.night}: {nameOf(find(c.target), me)} {c.isMafia ? "🔪 Mafia" : "✅ clean"}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

function Morning({ view, run, busy, isHost }: GameProps) {
  const g = view.mafia!;
  const find = playerMap(view);
  const n = g.lastNight;
  const dead = n?.died ? find(n.died) : null;
  return (
    <div className="flex flex-col gap-4">
      <Banner k={`m${g.night}`}>☀️ Good morning!</Banner>
      <motion.div
        initial={{ scale: 0.5, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 240, damping: 14 }}
        className="sticker p-5 text-center text-[color:var(--ink)]"
        style={{ background: dead ? "var(--pink)" : "var(--lime)" }}
      >
        {dead ? (
          <>
            <Avatar name={dead.name} color={dead.color} size={56} />
            <p className="mt-2 font-display text-2xl">{nameOf(dead, view.meId)} didn&apos;t make it. 💀</p>
          </>
        ) : n?.saved ? (
          <p className="font-display text-2xl">The Mafia struck, but the Doctor got there first. 🩺 Nobody died!</p>
        ) : (
          <p className="font-display text-2xl">A quiet night. Nobody died.</p>
        )}
      </motion.div>
      {isHost ? (
        <button type="button" disabled={busy} className="btn btn--lime btn--big btn--block btn--pulse" onClick={() => void run("next")}>
          🗣️ Start the arguing
        </button>
      ) : (
        <Waiting text="The host starts the day" />
      )}
    </div>
  );
}

function Day({ view, run, busy }: GameProps) {
  const g = view.mafia!;
  const me = view.meId;
  const find = playerMap(view);
  const picked = g.myPick;
  return (
    <div className="flex flex-col gap-4">
      <Banner k={`d${g.night}`}>🗳️ Argue it out, then vote someone out.</Banner>
      <Picker ids={g.alive.filter((id) => id !== me)} view={view} picked={picked} busy={busy} onPick={(id) => void run("vote", { target: id })} />
      <button
        type="button"
        disabled={busy}
        className={`btn btn--block ${picked === "skip" ? "btn--cyan" : "btn--ghost"}`}
        onClick={() => void run("vote", { target: "skip" })}
      >
        🤷 Skip, nobody today
      </button>
      {picked && (
        <p className="text-center text-sm font-bold">
          Your vote: {picked === "skip" ? "skip" : nameOf(find(picked), me)}. You can change it until everyone&apos;s voted.
        </p>
      )}
    </div>
  );
}

function Verdict({ view, run, busy, isHost }: GameProps) {
  const g = view.mafia!;
  const find = playerMap(view);
  const d = g.lastDay;
  const out = d?.out ? find(d.out) : null;
  const tally = Object.entries(d?.tally ?? {}).sort((a, b) => b[1] - a[1]);
  return (
    <div className="flex flex-col gap-4">
      {out && d?.role ? (
        <motion.div
          initial={{ rotateY: 90 }}
          animate={{ rotateY: 0 }}
          className="sticker p-5 text-center text-[color:var(--ink)]"
          style={{ background: ROLE[d.role].color }}
        >
          <Avatar name={out.name} color={out.color} size={56} />
          <p className="mt-2 font-display text-2xl">
            {nameOf(out, view.meId)} is out. They were the {ROLE[d.role].name} {ROLE[d.role].emoji}
          </p>
        </motion.div>
      ) : (
        <div className="sticker bg-[color:var(--yellow)] p-5 text-center font-display text-2xl text-[color:var(--ink)]">
          {d?.tie ? "A tie! Nobody goes today." : "The town skipped. Nobody goes today."}
        </div>
      )}
      <div className="panel p-3 text-sm font-bold">
        {tally.map(([id, n]) => (
          <p key={id}>
            {id === "skip" ? "🤷 Skip" : nameOf(find(id), view.meId)}: {n} vote{n === 1 ? "" : "s"}
          </p>
        ))}
      </div>
      {isHost ? (
        <button type="button" disabled={busy} className="btn btn--violet btn--big btn--block btn--pulse" onClick={() => void run("next")}>
          🌙 Night falls
        </button>
      ) : (
        <Waiting text="The host brings on the night" />
      )}
    </div>
  );
}

function Done({ view, run, busy, isHost }: GameProps) {
  const g = view.mafia!;
  const mafiaWon = g.winner === "mafia";
  const iWon = g.myRole && g.winner ? (g.myRole === "mafia") === mafiaWon : false;
  return (
    <div className="flex flex-col gap-5">
      <Confetti fire={iWon ? "won" : null} count={140} />
      <motion.div
        initial={{ scale: 0.3, rotate: -10 }}
        animate={{ scale: 1, rotate: -2 }}
        transition={{ type: "spring", stiffness: 200, damping: 10 }}
        className="sticker p-6 text-center font-display text-3xl text-[color:var(--ink)]"
        style={{ background: !g.winner ? "var(--yellow)" : mafiaWon ? "var(--pink)" : "var(--lime)" }}
      >
        {!g.winner ? "Game ended early" : mafiaWon ? "🔪 The Mafia win!" : "🎉 The town wins!"}
      </motion.div>
      <div className="panel flex flex-col gap-2 p-3">
        <p className="font-display text-sm">Who was who</p>
        {view.players.map((p) => {
          const r = g.roles[p.id];
          return (
            <div key={p.id} className="flex items-center gap-2 font-bold">
              <Avatar name={p.name} color={p.color} size={26} />
              <span className="flex-1 truncate">{nameOf(p, view.meId)}</span>
              {!g.alive.includes(p.id) && <span aria-hidden>💀</span>}
              <span>{r ? `${ROLE[r].emoji} ${ROLE[r].name}` : "?"}</span>
            </div>
          );
        })}
      </div>
      <Scoreboard players={view.players} highlight={view.meId} suffix="wins" />
      <WinnerActions isHost={isHost} run={run} busy={busy} againLabel="🔁 Deal new roles" />
    </div>
  );
}

function Progress({ view, ids, done }: { view: GameProps["view"]; ids: string[]; done: string[] }) {
  const find = playerMap(view);
  return (
    <div className="panel p-3">
      <p className="mb-2 text-center text-sm font-bold">
        {done.length < ids.length ? `Waiting on ${ids.length - done.length} of ${ids.length}` : "Everyone's in!"}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        {ids.map((id) => {
          const p = find(id);
          if (!p) return null;
          const ok = done.includes(id);
          return (
            <div key={id} className="flex w-14 flex-col items-center gap-1">
              <Avatar name={p.name} color={p.color} size={28} dim={!ok} />
              <span className="w-full truncate text-center text-[10px] font-bold">{p.name}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Graveyard({ view }: { view: GameProps["view"] }) {
  const g = view.mafia!;
  const gone = view.players.filter((p) => !g.alive.includes(p.id) && g.phase !== "roles");
  if (!gone.length) return null;
  return (
    <p className="text-center text-xs font-bold opacity-70">
      💀 Out: {gone.map((p) => (g.roles[p.id] ? `${p.name} (${ROLE[g.roles[p.id]].name})` : p.name)).join(", ")}
    </p>
  );
}
