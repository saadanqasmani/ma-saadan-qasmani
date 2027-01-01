"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { castOf } from "@/lib/play/race/cast";
import type { FightRoom, PublicPlayer, RoomView } from "@/lib/play/types";
import { openRoom, useRooms, type Invitation, type Online } from "./hooks";
import { Avatar } from "./ui";

/*
 * The fights' noticeboard: who is in the ring right now, who is waiting for
 * somebody, and a door to a room of your own.
 */

function Portrait({ look }: { look: string | null }) {
  return look ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`/play/race/${castOf(look).id}.webp`} alt="" className="h-16 w-14 flex-none object-contain" />
  ) : (
    <span className="grid h-16 w-14 flex-none place-items-center text-3xl" aria-hidden>❔</span>
  );
}

export function FightRooms({ name, onBack, onEnter, onError }: { name: string; onBack: () => void; onEnter: (code: string, watch: boolean) => void; onError: (e: unknown) => void }) {
  const { fights } = useRooms(true);
  const [busy, setBusy] = useState(false);
  const live = (fights ?? []).filter((f) => f.phase !== "lobby");
  const open = (fights ?? []).filter((f) => f.phase === "lobby");
  const create = async (tag = false) => {
    setBusy(true);
    try {
      onEnter(await openRoom(name, "fight", tag), false);
    } catch (e) {
      onError(e);
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-5 pb-10">
      <header className="flex items-center gap-2 pt-1">
        <button type="button" className="btn btn--ghost" onClick={onBack}>← Exit</button>
        <span className="font-display flex-1 text-center text-base">🤡 Clash of Clowns</span>
        <span className="w-[72px]" />
      </header>

      <button type="button" disabled={busy} className="btn btn--lime btn--big btn--block btn--pulse" onClick={() => void create()}>
        {busy ? "Opening…" : "➕ Create a room"}
      </button>
      <button type="button" disabled={busy} className="btn btn--cyan btn--block -mt-2" onClick={() => void create(true)}>
        👥 Create a 2 vs 2 room
      </button>

      <section className="flex flex-col gap-3">
        <h2 className="font-display text-lg">In a match right now</h2>
        {fights === null ? <p className="text-sm font-bold opacity-70">Looking around…</p> : !live.length && <p className="text-sm font-bold opacity-70">Nobody is fighting. Be the first.</p>}
        {live.map((f) => <Card key={f.code} f={f} onEnter={onEnter} me={name} />)}
      </section>

      {open.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="font-display text-lg">Open rooms</h2>
          {open.map((f) => <Card key={f.code} f={f} onEnter={onEnter} me={name} />)}
        </section>
      )}
    </div>
  );
}

function Card({ f, me, onEnter }: { f: FightRoom; me: string; onEnter: (code: string, watch: boolean) => void }) {
  const on = f.phase !== "lobby";
  const mine = [...f.fighters.map((p) => p.name), ...f.watching].some((n) => n.toLowerCase() === me.toLowerCase());
  const free = !on && f.fighters.length < (f.tag ? 4 : 2);
  const [left, right] = f.tag ? [0, 1].map((t) => f.fighters.filter((p) => p.team === t)) : [f.fighters.slice(0, 1), f.fighters.slice(1, 2)];
  const names = (s: typeof left) => s.map((p) => p.name).join(" & ");
  return (
    <motion.article layout initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="sticker relative flex flex-col gap-3 p-4" style={{ background: on ? "var(--coral)" : "var(--cyan)" }} data-room={f.code}>
      {f.tag && <span aria-hidden className="circus -mx-4 -mt-4 h-3 rounded-t-[inherit]" />}
      {f.phase === "fight" && <span className="chip absolute -top-3 right-3" style={{ background: "var(--yellow)" }}>● live</span>}
      <div className="flex items-center gap-2">
        {(left.length ? left : [null]).map((p, i) => <Portrait key={i} look={p?.look ?? null} />)}
        <span className="flex min-w-0 flex-1 flex-col items-center text-center">
          <span className="font-display max-w-full truncate text-base">{names(left) || (f.tag ? "???" : "Nobody")}</span>
          <span className="text-xs font-black opacity-70">{f.tag ? "2 VS 2" : "VS"}</span>
          <span className="font-display max-w-full truncate text-base">{names(right) || "???"}</span>
        </span>
        {(right.length ? right : [null]).map((p, i) => <Portrait key={i} look={p?.look ?? null} />)}
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate text-xs font-bold opacity-80">
          {f.phase === "done" ? "Between fights" : on ? "Fighting now" : `${f.host}'s room`}{f.watching.length ? ` · 👁 ${f.watching.join(", ")}` : ""}
        </span>
        <span className="flex flex-none gap-2">
          {mine ? <button type="button" className="btn btn--lime" onClick={() => onEnter(f.code, false)}>Go back in</button> : (
            <>
              {free && <button type="button" className="btn btn--lime" onClick={() => onEnter(f.code, false)}>🥊 Join</button>}
              <button type="button" className="btn btn--pink" onClick={() => onEnter(f.code, true)}>👁 Watch</button>
            </>
          )}
        </span>
      </div>
    </motion.article>
  );
}

/** One on one or two against two, and with two a side, who is with whom. */
export function Sides({ view, isHost, busy, onTag, onTeam }: { view: RoomView; isHost: boolean; busy: boolean; onTag: (on: boolean) => void; onTeam: (team: 0 | 1) => void }) {
  const tag = Boolean(view.room.tag);
  const mine = view.players.find((p) => p.id === view.meId)?.team;
  return (
    <section className="panel flex flex-col gap-3 p-4">
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="How many a side">
        {[false, true].map((on) => (
          <button key={String(on)} type="button" role="radio" aria-checked={tag === on} disabled={busy || !isHost} className={`btn ${tag === on ? "btn--lime" : "btn--ghost"}`} onClick={() => { if (tag !== on) onTag(on); }}>{on ? "👥 2 vs 2" : "🥊 1 vs 1"}</button>
        ))}
      </div>
      {tag && (
        <>
          <div className="grid grid-cols-2 gap-3">
            {([0, 1] as const).map((t) => {
              const here = view.players.filter((p) => p.team === t);
              return (
                <div key={t} className="flex flex-col gap-2 rounded-2xl p-3" style={{ background: t ? "rgba(255, 90, 74, 0.28)" : "rgba(45, 226, 230, 0.24)" }} data-team={t}>
                  <span className="font-display text-center text-sm">Team {t + 1}</span>
                  {[0, 1].map((n) => {
                    const p = here[n];
                    return (
                      <div key={n} className="flex min-w-0 items-center gap-2 text-sm font-bold">
                        {p ? <Avatar name={p.name} color={p.color} size={28} /> : <span className="grid h-7 w-7 flex-none place-items-center" aria-hidden>🤖</span>}
                        <span className={`min-w-0 truncate ${p ? "" : "opacity-60"}`}>{p ? `${p.name}${p.id === view.meId ? " (you)" : ""}` : "the computer"}</span>
                      </div>
                    );
                  })}
                  {mine !== t && here.length < 2 && <button type="button" disabled={busy} className="btn btn--ghost" onClick={() => onTeam(t)}>Join</button>}
                </div>
              );
            })}
          </div>
          <p className="text-center text-sm font-bold opacity-80">One fights, the other rests and gets life back. Swap whenever you like. Lose both and it&apos;s over.</p>
        </>
      )}
    </section>
  );
}

/** In the room, before the bell: get somebody in here, or swap a chair for a corner. */
export function Invite({ code, players, online, me, busy, onInvite, onSeat }: { code: string; players: PublicPlayer[]; online: Online[]; me?: PublicPlayer; busy: boolean; onInvite: (to: string) => void; onSeat: (watch: boolean) => void }) {
  const [asked, setAsked] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);
  const inside = new Set(players.map((p) => p.name.toLowerCase()));
  const around = online.filter((o) => !inside.has(o.name.toLowerCase()));
  const share = async () => {
    const url = `${window.location.origin}/play?room=${code}`;
    try {
      if (window.matchMedia("(pointer: coarse)").matches && navigator.share) return await navigator.share({ title: "Clash of Clowns", text: "Fight me.", url });
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // changed their mind
    }
  };
  return (
    <section className="panel flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="font-display text-sm">Invite somebody</span>
        <button type="button" className="btn btn--pink" onClick={() => void share()}>{copied ? "Copied!" : "🔗 Send the link"}</button>
      </div>
      {around.length ? around.map((o) => (
        <div key={o.name.toLowerCase()} className="flex items-center gap-3">
          <Avatar name={o.name} color={o.color} size={34} online />
          <span className="min-w-0 flex-1 truncate text-sm font-bold">{o.name} <span className="opacity-60">{o.code ? "in a fight room" : o.room ? "in a game" : "in the lobby"}</span></span>
          <button type="button" className="btn btn--cyan" disabled={asked.includes(o.name)} onClick={() => { onInvite(o.name); setAsked((a) => [...a, o.name]); setTimeout(() => setAsked((a) => a.filter((n) => n !== o.name)), 12000); }}>
            {asked.includes(o.name) ? "Asked" : "Invite"}
          </button>
        </div>
      )) : <p className="text-sm font-bold opacity-70">Nobody else is online. Send them the link.</p>}
      {me && <button type="button" disabled={busy} className="btn btn--ghost" onClick={() => onSeat(!me.watching)}>{me.watching ? "🥊 I want to fight" : "👁 I'd rather watch"}</button>}
    </section>
  );
}

/** Somebody wants a fight. */
export function Invited({ invitation, away, onYes, onNo }: { invitation: Invitation; away: boolean; onYes: () => void; onNo: () => void }) {
  useEffect(() => {
    const t = setTimeout(onNo, 20000);
    return () => clearTimeout(t);
  }, [onNo]);
  return (
    <AnimatePresence>
      <motion.div className="fight-invited sticker" initial={{ y: -120 }} animate={{ y: 0 }} exit={{ y: -120 }} role="alert">
        <span className="min-w-0 flex-1 text-sm font-black">🥊 {invitation.from} wants to fight you!{away ? " You'd leave this room." : ""}</span>
        <button type="button" className="btn btn--lime" onClick={onYes}>Go</button>
        <button type="button" className="btn btn--ghost !text-[color:var(--ink)]" onClick={onNo} aria-label="No thanks">✕</button>
      </motion.div>
    </AnimatePresence>
  );
}
