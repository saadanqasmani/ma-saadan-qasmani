"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CAST, castOf } from "@/lib/play/race/cast";
import type { Mood } from "@/lib/play/race/moods";
import { CPU, DROPS, FLASH, HP, kitOf, specialsOf, superOf, WINS, XP } from "@/lib/play/fight/rules";
import type { FightView } from "@/lib/play/types";
import { makeRescue, whatHappened } from "../race/power";
import { clockOffset, realtimeClient, useKeys, type Realtime } from "../hooks";
import { Arena } from "../fight/arena";
import { Engine, type FightEvent, type Msg, type Stage } from "../fight/engine";
import { Sound } from "../fight/sound";
import { Confetti, colorOf } from "../ui";
import type { GameProps } from "./common";
import { Face } from "./Face";

type Side = { id: string; name: string; color: number; look: string; hp: number; ghost: number; xp: number; losses: number; mood: Mood; hot: boolean; charm: boolean; mine: boolean };
type Hud = { t: number; stage: Stage; clock: number; f: [Side, Side]; powered: boolean; special: boolean; playing: boolean; ace: string; live: number };
/** Words across the middle of the screen. */
type Shout = { id: number; text: string; small?: string; tone: "gold" | "red" | "cyan" };
type Title = { id: number; look: string; title: string; left: boolean };

function read(g: Engine): Hud {
  const side = (i: 0 | 1): Side => {
    const f = g.f[i];
    return { id: f.id, name: f.name, color: f.color, look: f.look, hp: f.hp, ghost: f.ghost, xp: f.xp, losses: f.losses, mood: g.mood(f), hot: f.hot > 0, charm: f.charm, mine: f === g.me };
  };
  return { t: g.t, stage: g.stage, clock: Math.ceil(g.clock), f: [side(0), side(1)], powered: g.powered, special: Boolean(g.special), playing: Boolean(g.me), ace: g.me ? g.aceOf(g.me) : "", live: g.special?.id === "pleeboo" ? g.special.t : 0 };
}

/**
 * A phone held upright gets the whole game turned on its side, so it is
 * landscape from the first second whatever the phone's own lock says.
 */
function useSideways(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(orientation: portrait) and (pointer: coarse)");
    const set = () => setOn(q.matches);
    set();
    q.addEventListener("change", set);
    return () => q.removeEventListener("change", set);
  }, []);
  return on;
}

/** Android can really turn the screen, once somebody has touched it. */
function goWide() {
  if (!window.matchMedia("(pointer: coarse)").matches || document.fullscreenElement) return;
  const lock = (screen.orientation as unknown as { lock?: (o: string) => Promise<void> } | undefined)?.lock;
  void document.documentElement.requestFullscreen?.({ navigationUI: "hide" }).then(() => lock?.call(screen.orientation, "landscape")).catch(() => undefined);
}

export function FightGame({ view, run, busy, isHost, realtime, onExit }: GameProps & { realtime: Realtime; onExit: () => void }) {
  const fight = view.fight!;
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const engine = useRef<Engine | null>(null);
  const sound = useRef<Sound | null>(null);
  const audience = useRef<((n: number) => void) | null>(null);
  const [hud, setHud] = useState<Hud | null>(null);
  const [shout, setShout] = useState<Shout | null>(null);
  const [title, setTitle] = useState<Title | null>(null);
  const [entrant, setEntrant] = useState<string | null>(null);
  const [combo, setCombo] = useState<{ seat: number; n: number } | null>(null);
  const [error, setError] = useState(false);
  /** Goes up when the phone dropped the picture and it has to be made again. */
  const [attempt, setAttempt] = useState(0);
  const [rescue] = useState(() => makeRescue(() => setAttempt((n) => n + 1), () => setError(true)));
  useEffect(() => rescue.stop, [rescue]);
  const [muted, setMuted] = useState(() => localStorage.getItem("play:race-muted") === "1");
  const [leaving, setLeaving] = useState(false);
  const sideways = useSideways();
  const keys = useKeys();

  const live = useRef({ fight, run, players: view.players });
  useEffect(() => {
    live.current = { fight, run, players: view.players };
  });
  const mute = useRef(muted);
  useEffect(() => {
    mute.current = muted;
    sound.current?.mute(muted);
    localStorage.setItem("play:race-muted", muted ? "1" : "0");
  }, [muted]);

  const here = view.players.find((p) => p.id === view.meId);
  const roomId = view.room.id;
  const meId = view.meId;
  const round = fight.round;

  useEffect(() => {
    let dead = false;
    let raf = 0;
    let undo: (() => void)[] = [];

    void (async () => {
      const offset = await clockOffset();
      if (dead || !canvas.current || !labels.current) return;
      const { fight: f, players } = live.current;
      const watching = players.filter((p) => !f.fighters.some((q) => q.id === p.id));
      // Whoever has nobody to be tonight sits in the crowd as somebody who is not fighting.
      const spare = CAST.filter((c) => !f.fighters.some((q) => q.look === c.id) && !players.some((p) => p.look === c.id));
      const fighting = f.fighters.some((q) => q.id === meId);
      const rivals = fighting && f.fighters.every((q) => q.id !== CPU);

      // Two rooms: a quick one for the pair of them, and a slower one for the audience.
      const sb = realtimeClient(realtime);
      const joined = { duel: false, watch: false };
      const open = (kind: "duel" | "watch", hear: (m: Msg) => void) => {
        const ch = sb?.channel(`fight-${kind}-${roomId}-${round}`, { config: { broadcast: { self: false, ack: false } } });
        ch?.on("broadcast", { event: "m" }, ({ payload }) => hear(payload as Msg)).subscribe((s) => { joined[kind] = s === "SUBSCRIBED"; });
        undo.push(() => { if (ch) void sb?.removeChannel(ch); });
        return ch;
      };
      const chans: Record<"duel" | "watch", ReturnType<typeof open> | undefined> = { duel: undefined, watch: undefined };
      const g = new Engine({
        corners: f.fighters, meId, seed: f.seed, startAt: f.startAt - offset, round, saveKey: `play:fight:${roomId}:${round}`,
        // Before the socket is up, send() would quietly go over HTTP instead.
        send: (m, to) => { if (joined[to]) void chans[to]?.send({ type: "broadcast", event: "m", payload: m }); },
        onLost: (id) => {
          // Told again until the server agrees it is over.
          const tell = () => {
            const now = live.current.fight;
            if (dead || now.round !== round || now.phase !== "fight") return;
            void live.current.run("lost", { round, playerId: id });
            setTimeout(tell, 3000);
          };
          tell();
        },
        onQuiet: (id) => { if (joined.duel) void live.current.run("missing", { round, playerId: id }); },
      });
      if (rivals) chans.duel = open("duel", (m) => g.receive(m));
      // An audience can walk in at any point.
      audience.current = (n) => {
        g.watchers = n;
        if ((n || !fighting) && !chans.watch) chans.watch = open("watch", (m) => { if (!fighting) g.receive(m); });
      };
      audience.current(watching.length);

      let a: Arena;
      try {
        a = new Arena(canvas.current, labels.current, g, watching.map((p) => ({ look: p.look ?? spare.pop()?.id ?? "", name: p.name })).filter((p) => p.look));
      } catch (e) {
        console.error(e);
        rescue.failed(e);
        return;
      }
      undo.push(rescue.watch(canvas.current), () => a.dispose());
      const snd = new Sound(g);
      snd.muted = mute.current;
      undo.push(() => snd.stop());
      engine.current = g;
      sound.current = snd;
      if (process.env.NODE_ENV === "development") Object.assign(window, { __fight: g, __arena: a, __sound: snd });
      if (navigator.userActivation?.hasBeenActive) snd.wake();

      const timers = new Set<ReturnType<typeof setTimeout>>();
      const later = (ms: number, fn: () => void) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };
      undo.push(() => timers.forEach(clearTimeout));
      let ids = 0;
      const say = (text: string, tone: Shout["tone"], ms: number, small?: string) => {
        const id = (ids += 1);
        setShout({ id, text, tone, small });
        later(ms, () => setShout((s) => (s?.id === id ? null : s)));
      };
      let run_ = { seat: 0, n: 0, at: 0 };
      undo.push(g.on((e: FightEvent) => {
        snd.play(e);
        if (e.e === "enter") setEntrant(e.who.id);
        if (e.e === "round") { setEntrant(null); say(e.last ? "FINAL ROUND" : `ROUND ${e.n}`, "gold", 1500); }
        if (e.e === "fight") say("FIGHT!", "red", 900);
        if (e.e === "ko") say("K.O.!", "red", 2300);
        if (e.e === "timeup") say("TIME!", "cyan", 1800);
        if (e.e === "perfect") later(1500, () => say("PERFECT!", "gold", 1700));
        if (e.e === "pick") say(DROPS[e.kind].name.toUpperCase(), "cyan", 1000, DROPS[e.kind].does);
        if (e.e === "full" && e.who === g.me) say("XP FULL!", "gold", 1300, "Use your power up");
        if (e.e === "super") {
          const id = (ids += 1);
          setShout(null);
          setTitle({ id, look: e.who.look, title: superOf(e.id).title, left: e.who.seat === 0 });
          if (e.id === "dread") { later(FLASH * 1000 + 300, () => say("⏸ PAUSED", "cyan", 1100)); later(11600, () => say("▶ PLAY", "cyan", 800)); }
          later(FLASH * 1000 + 250, () => setTitle((s) => (s?.id === id ? null : s)));
        }
        if (e.e === "hit" && !e.blocked) {
          const seat = e.by.seat;
          const now = performance.now();
          run_ = run_.seat === seat && now - run_.at < 1100 ? { seat, n: run_.n + 1, at: now } : { seat, n: 1, at: now };
          if (run_.n > 1) {
            setCombo({ seat, n: run_.n });
            later(1150, () => { if (performance.now() - run_.at > 1100) setCombo(null); });
          }
        }
        if (e.e === "swing" || e.e === "pick" || e.e === "super") navigator.vibrate?.(8);
        if (e.e === "hit" && e.who === g.me) navigator.vibrate?.(e.blocked ? 12 : 35);
      }));

      const watchSize = new ResizeObserver(() => a.resize());
      watchSize.observe(canvas.current);
      undo.push(() => watchSize.disconnect());

      let last = performance.now();
      let told = 0;
      const loop = (now: number) => {
        raf = requestAnimationFrame(loop);
        const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
        last = Math.max(last, now);
        const n = Math.max(1, Math.ceil(dt / 0.02));
        for (let i = 1; i <= n; i += 1) g.step(Date.now() - (dt * 1000 * (n - i)) / n, dt / n);
        a.frame(dt);
        snd.tick();
        if (now - told > 60) {
          told = now;
          setHud(read(g));
        }
      };
      raf = requestAnimationFrame(loop);
      undo.push(() => cancelAnimationFrame(raf));

      const held = new Set<string>();
      const pad = () => {
        const on = (...k: string[]) => k.some((x) => held.has(x));
        g.pad.x = on("arrowright", "d") ? (on("arrowleft", "a") ? 0 : 1) : on("arrowleft", "a") ? -1 : 0;
        g.pad.y = on("arrowdown", "s") ? 1 : 0;
        g.pad.block = on("l", "shift");
      };
      const onKey = (e: KeyboardEvent) => {
        const k = e.key.toLowerCase();
        if (!["arrowleft", "arrowright", "arrowup", "arrowdown", "a", "d", "w", "s", "j", "k", "l", "shift", " ", "q"].includes(k)) return;
        e.preventDefault();
        if (e.type === "keyup") { held.delete(k); return pad(); }
        snd.wake();
        if (e.repeat) return;
        held.add(k);
        pad();
        if (k === "arrowup" || k === "w") g.press("jump");
        if (k === "j") g.press("punch");
        if (k === "k") g.press("kick");
        if (k === " ") g.press("power");
        if (k === "q") g.swap();
      };
      const drop = () => { held.clear(); pad(); };
      window.addEventListener("keydown", onKey);
      window.addEventListener("keyup", onKey);
      window.addEventListener("blur", drop);
      undo.push(() => { window.removeEventListener("keydown", onKey); window.removeEventListener("keyup", onKey); window.removeEventListener("blur", drop); });
    })();

    const scroll = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      dead = true;
      document.body.style.overflow = scroll;
      undo.reverse().forEach((f) => f());
      undo = [];
      engine.current = null;
      audience.current = null;
      sound.current = null;
      setHud(null);
      setShout(null);
      setTitle(null);
      setCombo(null);
      setEntrant(null);
    };
  }, [realtime, roomId, meId, round, attempt, rescue]);

  const crowd = view.players.filter((p) => !fight.fighters.some((q) => q.id === p.id)).length;
  useEffect(() => { audience.current?.(crowd); }, [crowd]);

  useEffect(() => () => { if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined); }, []);

  // The server's word on who lost, and whether it can still hear me.
  useEffect(() => {
    engine.current?.settle(fight.lost);
  }, [fight.lost, hud === null]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (fight.asked && fight.phase === "fight") void live.current.run("here", { round });
  }, [fight.asked, fight.phase, round]);

  const touched = () => {
    sound.current?.wake();
    goWide();
  };
  const press = (what: "punch" | "kick" | "power") => { touched(); engine.current?.press(what); };

  const done = fight.phase === "done" && (hud?.stage === "done" || !hud);
  const canPlay = Boolean(hud?.playing && !done && (hud.stage === "fight" || hud.stage === "ready"));

  const body = (
    <div className={`fight ${sideways ? "fight--turned" : ""} ${keys ? "fight--keys" : ""}`} onContextMenu={(e) => e.preventDefault()} onPointerDown={touched}>
      <canvas key={`${round}.${attempt}`} ref={canvas} className="race__view" />
      <div ref={labels} className="race__labels" aria-hidden />

      {error && <div className="race__center"><div className="sticker bg-[color:var(--yellow)] p-5 text-center font-bold">Your phone ran out of graphics memory. Close a few apps and tabs, then: <button type="button" className="btn mt-3 block w-full" onClick={() => location.reload()}>Try again</button><small className="mt-3 block opacity-60">{whatHappened()}</small></div></div>}

      {!error && (!hud || (hud.t < 0 && hud.stage === "enter")) && <Versus fight={fight} meId={meId} t={hud?.t ?? null} />}

      {hud && (
        <>
          {!hud.special && hud.stage !== "enter" && <Bars hud={hud} streak={fight.streak} />}
          <div className={`fight__corner ${hud.t < 0 ? "fight__corner--low" : ""}`}>
            {crowd > 0 && <span className="fight__eyes" aria-label={`${crowd} watching`}>👁 {crowd}</span>}
            <button type="button" className="race__small" aria-label={muted ? "Sound on" : "Sound off"} onClick={() => { sound.current?.wake(); setMuted((m) => !m); }}>{muted ? "🔇" : "🔊"}</button>
            <button type="button" className="race__small" aria-label="Leave the fight" onClick={() => setLeaving(true)}>✕</button>
          </div>

          <AnimatePresence>
            {hud.stage === "enter" && hud.t >= 0 && entrant && <Entrance key={entrant} f={hud.f.find((x) => x.id === entrant)!} left={hud.f[0].id === entrant} />}
          </AnimatePresence>
          <AnimatePresence>{title && <Banner key={title.id} title={title} />}</AnimatePresence>
          <AnimatePresence>
            {shout && !title && !done && (
              <motion.div key={shout.id} className={`fight__shout fight__shout--${shout.tone}`} initial={{ scale: 2.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.7, opacity: 0 }} transition={{ type: "spring", stiffness: 420, damping: 20 }}>
                <b className="font-display stroke-text">{shout.text}</b>
                {shout.small && <span>{shout.small}</span>}
              </motion.div>
            )}
          </AnimatePresence>
          <AnimatePresence>
            {combo && !hud.special && (
              <motion.div key={`${combo.seat}`} className={`fight__combo ${combo.seat ? "fight__combo--right" : ""}`} initial={{ x: combo.seat ? 80 : -80, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ opacity: 0 }}>
                <b className="font-display stroke-text">{combo.n}</b><span>hits!</span>
              </motion.div>
            )}
          </AnimatePresence>

          {hud.live > FLASH + 0.2 && <Stream t={hud.live} />}

          {canPlay && !hud.special && (
            <>
              {keys ? <div className="fight__keys" aria-hidden><span><kbd>A</kbd><kbd>D</kbd> walk</span><span><kbd>W</kbd> jump</span><span><kbd>S</kbd> duck</span></div> : <Stick sideways={sideways} onPad={(x, y) => { const g = engine.current; if (g) { g.pad.x = x; g.pad.y = y; } }} onJump={() => engine.current?.press("jump")} />}
              <Buttons look={hud.f.find((x) => x.mine)?.look ?? ""} ace={hud.ace} onSwap={() => { touched(); engine.current?.swap(); }} powered={hud.powered} xp={hud.f.find((x) => x.mine)?.xp ?? 0} onPress={press} onBlock={(on) => { touched(); if (engine.current) engine.current.pad.block = on; }} />
            </>
          )}
          {!hud.playing && !done && <div className="fight__watch"><b>Watching.</b> {here?.watching ? <button type="button" disabled={busy} onClick={() => void run("seat", { watch: false })}>🥊 Fight the winner</button> : fight.queue.indexOf(meId) > 0 ? `You're number ${fight.queue.indexOf(meId) + 1} in line.` : "You fight the winner!"}</div>}
        </>
      )}

      {done && hud && <After view={view} fight={fight} busy={busy} isHost={isHost} onNext={() => { touched(); void run("next", { round }); }} onSeat={() => void run("seat", { watch: false })} onLobby={() => void run("lobby")} />}

      {leaving && (
        <div className="race__center z-20 bg-black/60 p-5">
          <div className="sticker flex w-full max-w-xs flex-col gap-3 bg-[color:var(--paper)] p-5">
            <span className="font-display text-center text-lg">{hud?.playing && fight.phase === "fight" ? "Throw in the towel?" : "Leave the terrace?"}</span>
            <button type="button" className="btn btn--pink btn--block" onClick={onExit}>Leave</button>
            <button type="button" className="btn btn--lime btn--block" onClick={() => setLeaving(false)}>Stay</button>
          </div>
        </div>
      )}
    </div>
  );
  return createPortal(body, document.body);
}

/** While everybody finds their seat: who it is, and how to hit them. */
function Versus({ fight, meId, t }: { fight: FightView; meId: string; t: number | null }) {
  const [a, b] = fight.fighters;
  const mine = fight.fighters.find((f) => f.id === meId);
  const keys = useKeys();
  return (
    <motion.div className="fight__vs" initial={{ opacity: 1 }} exit={{ opacity: 0 }}>
      {[a, b].map((f, i) => (
        <motion.div key={f.id} className={`fight__poster ${i ? "fight__poster--right" : ""}`} style={{ background: `linear-gradient(${i ? 250 : 110}deg, ${colorOf(f.color)}, #2a1040 78%)` }} initial={{ x: i ? "60%" : "-60%", opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 170, damping: 20 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/play/race/${castOf(f.look).id}.webp`} alt="" />
          <div>
            <b className="font-display stroke-text">{castOf(f.look).name}</b>
            <em className="fight__school">{kitOf(f.look).style}</em>
            <span>{f.id === CPU ? "the computer" : f.name}</span>
          </div>
        </motion.div>
      ))}
      <motion.b className="fight__v font-display stroke-text" initial={{ scale: 4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.35, type: "spring", stiffness: 300, damping: 16 }}>VS</motion.b>
      <div className="fight__how">
        {mine ? (
          <>
            <span>{keys ? "⌨️ A D or arrows walk · W jumps · S ducks · J punch · K kick · L block · Space power" : "🕹️ walk · up jumps · down ducks"}</span>
            <span>👊 ×3 combo · 👇+👊 uppercut · 👇+🦶 sweep</span>
            <span>👉+🦶 <b>{kitOf(mine.look).sig.name}</b></span>
            <span>⚡ fill your XP to unleash <b>{specialsOf(mine.look).map((id) => superOf(id).title).join(" or ")}</b></span>
          </>
        ) : <span>Best of three. Winner stays on.</span>}
        {t === null && <span className="opacity-70">Setting up the terrace…</span>}
      </div>
    </motion.div>
  );
}

function Bars({ hud, streak }: { hud: Hud; streak: number }) {
  return (
    <div className="fight__top">
      {hud.f.map((f, i) => (
        <div key={f.id} className={`fight__side ${i ? "fight__side--right" : ""}`}>
          <span className="fight__face" style={{ borderColor: colorOf(f.color) }}><Face look={f.look} mood={f.mood} /></span>
          <div className="fight__bars">
            <div className="fight__life" role="meter" aria-label={`${f.name} life`} aria-valuenow={Math.round(f.hp)} aria-valuemin={0} aria-valuemax={HP}>
              <i className="fight__ghost" style={{ width: `${(f.ghost / HP) * 100}%` }} />
              <i style={{ width: `${(f.hp / HP) * 100}%`, background: f.hp < 25 ? "linear-gradient(#ff8a6a,#e0142e)" : f.hp < 55 ? "linear-gradient(#ffe27a,#ff9a1f)" : "linear-gradient(#d4ff8a,#46c62e)" }} />
            </div>
            <div className={`fight__xp ${f.xp >= XP ? "fight__xp--full" : ""}`}><i style={{ width: `${(f.xp / XP) * 100}%` }} /><b>{f.xp >= XP ? "XP FULL" : "XP"}</b></div>
            <div className="fight__name">
              <b>{castOf(f.look).name}</b>
              <span>{f.mine ? "you" : f.id === CPU ? "computer" : f.name}</span>
              {f.hot && <span>🌶️</span>}{f.charm && <span>🧿</span>}
              {i === 0 && streak > 1 && <span>🔥{streak}</span>}
            </div>
          </div>
          <div className="fight__wins" aria-label={`${hud.f[i ? 0 : 1].losses} rounds won`}>
            {Array.from({ length: WINS }, (_, k) => <i key={k} className={k < hud.f[i ? 0 : 1].losses ? "fight__won" : ""} />)}
          </div>
        </div>
      ))}
      <div className={`fight__clock font-display ${hud.clock <= 10 ? "fight__clock--low" : ""}`}>{hud.clock}</div>
    </div>
  );
}

function Entrance({ f, left }: { f: Side; left: boolean }) {
  return (
    <motion.div className={`fight__enter ${left ? "" : "fight__enter--right"}`} initial={{ x: left ? "-100%" : "100%" }} animate={{ x: 0 }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 210, damping: 24 }} style={{ borderColor: colorOf(f.color) }}>
      <b className="font-display stroke-text">{castOf(f.look).name}</b>
      <span>{kitOf(f.look).style}. {castOf(f.look).line}</span>
    </motion.div>
  );
}

const CHAT: [number, string, string][] = [
  [1.3, "beanie_gang", "GANG GANG 🔥🔥"], [1.9, "nada.exe", "NOT THE DUMBASS 💀"], [2.5, "chai_papi", "who is bro fighting 😭"], [3.2, "lulu_the_cat", "meow"],
  [4.1, "mods", "respectfully, look at that stance"], [4.7, "kebab4life", "W stream"], [5.5, "ur_ex", "HI DUMBASS 👋"], [6.1, "gang_member_12", "throw something at them"],
  [6.6, "gang_member_13", "THROW IT"], [8.4, "beanie_gang", "BROOOO 💀💀💀"], [8.9, "camera_guy", "that was a rental"], [9.3, "kebab4life", "CLIP IT"],
];
/** What his viewers have to say about it. */
function Stream({ t }: { t: number }) {
  return (
    <div className="fight__stream" aria-hidden>
      <div className="fight__live"><b>● LIVE</b><span>👁 {(4200 + Math.floor(t * 137) + (t > 8 ? 18400 : 0)).toLocaleString("en")}</span></div>
      <ul>{CHAT.filter(([at]) => t > at).slice(-4).map(([at, who, text]) => <motion.li key={at} initial={{ x: -30, opacity: 0 }} animate={{ x: 0, opacity: 1 }}><b>{who}</b> {text}</motion.li>)}</ul>
    </div>
  );
}

function Banner({ title }: { title: Title }) {
  return (
    <motion.div className={`fight__title ${title.left ? "" : "fight__title--right"}`} initial={{ x: title.left ? "-100%" : "100%" }} animate={{ x: 0 }} exit={{ x: title.left ? "100%" : "-100%" }} transition={{ type: "spring", stiffness: 260, damping: 26 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/play/race/${castOf(title.look).id}.fierce.webp`} alt="" />
      <b className="font-display stroke-text">{title.title}</b>
    </motion.div>
  );
}

/** Wherever the left thumb lands is the middle of the stick. */
function Stick({ sideways, onPad, onJump }: { sideways: boolean; onPad: (x: -1 | 0 | 1, y: -1 | 0 | 1) => void; onJump: () => void }) {
  const from = useRef<{ id: number; x: number; y: number; up: boolean } | null>(null);
  const [knob, setKnob] = useState<{ x: number; y: number } | null>(null);
  const cb = useRef(onPad);
  useEffect(() => { cb.current = onPad; });
  // Letting go of the whole stick (a special starts) lets go of the direction too.
  useEffect(() => () => cb.current(0, 0), []);
  const move = (e: React.PointerEvent) => {
    const f = from.current;
    if (!f || f.id !== e.pointerId) return;
    const cx = e.clientX - f.x;
    const cy = e.clientY - f.y;
    let dx = sideways ? cy : cx;
    let dy = sideways ? -cx : cy;
    const far = Math.hypot(dx, dy);
    const R = 46;
    if (far > R) {
      // The middle comes along, so turning back is always a short way.
      const pull = (far - R) / far;
      f.x += cx * pull; f.y += cy * pull;
      dx *= R / far; dy *= R / far;
    }
    setKnob({ x: dx, y: dy });
    const x = dx > 15 ? 1 : dx < -15 ? -1 : 0;
    const down = dy > 24;
    onPad(down && Math.abs(dx) < 34 ? 0 : x, down ? 1 : 0);
    if (dy < -25 && !f.up) { f.up = true; onJump(); }
    if (dy > -12) f.up = false;
  };
  const end = (e: React.PointerEvent) => {
    if (from.current?.id !== e.pointerId) return;
    from.current = null;
    setKnob(null);
    onPad(0, 0);
  };
  return (
    <div
      className="fight__stick"
      aria-label="Move"
      onPointerDown={(e) => {
        if (from.current) return;
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* a finger that is already gone */ }
        from.current = { id: e.pointerId, x: e.clientX, y: e.clientY, up: false };
        setKnob({ x: 0, y: 0 });
      }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <span className="fight__base"><i>▲</i><i>▶</i><i>▼</i><i>◀</i><b style={{ transform: `translate(${knob?.x ?? 0}px, ${knob?.y ?? 0}px)`, opacity: knob ? 1 : 0.6 }} /></span>
    </div>
  );
}

function Buttons({ look, ace, onSwap, powered, xp, onPress, onBlock }: { look: string; ace: string; onSwap: () => void; powered: boolean; xp: number; onPress: (w: "punch" | "kick" | "power") => void; onBlock: (on: boolean) => void }) {
  const cb = useRef(onBlock);
  useEffect(() => { cb.current = onBlock; });
  const holding = useRef(false);
  useEffect(() => () => { if (holding.current) cb.current(false); }, []);
  // For those with two: the one that is not on the button.
  const other = specialsOf(look).find((id) => id !== ace);
  const hold = (on: boolean) => { holding.current = on; onBlock(on); };
  return (
    <div className="fight__buttons">
      <button type="button" className={`fight__btn fight__btn--power ${powered ? "fight__btn--lit" : ""}`} aria-label="Power" disabled={!powered} onPointerDown={() => powered && onPress("power")} style={{ "--xp": `${xp * 3.6}deg` } as React.CSSProperties}><i /><span>{superOf(ace).icon ?? "⚡"}<small>POWER</small></span><kbd>Space</kbd></button>
      {other && <button type="button" className="fight__swap" aria-label={`Change your power to ${superOf(other).title}`} onPointerDown={onSwap}><span>🔄</span>{superOf(other).icon}<kbd>Q</kbd></button>}
      <button type="button" className="fight__btn fight__btn--block" aria-label="Block" onPointerDown={() => hold(true)} onPointerUp={() => hold(false)} onPointerCancel={() => hold(false)} onPointerLeave={() => holding.current && hold(false)}><span>🛡️<small>BLOCK</small></span><kbd>L</kbd></button>
      <button type="button" className="fight__btn fight__btn--kick" aria-label="Kick" onPointerDown={() => onPress("kick")}><span>🦶<small>KICK</small></span><kbd>K</kbd></button>
      <button type="button" className="fight__btn fight__btn--punch" aria-label="Punch" onPointerDown={() => onPress("punch")}><span>👊<small>PUNCH</small></span><kbd>J</kbd></button>
    </div>
  );
}

function After({ view, fight, busy, isHost, onNext, onSeat, onLobby }: { view: GameProps["view"]; fight: FightView; busy: boolean; isHost: boolean; onNext: () => void; onSeat: () => void; onLobby: () => void }) {
  const w = fight.fighters.find((f) => f.id !== fight.lost)!;
  const mine = w.id === view.meId;
  const next = view.players.find((p) => p.id === fight.queue[0]);
  const watching = view.players.find((p) => p.id === view.meId)?.watching;
  const line = view.players.filter((p) => !p.watching).length;
  const solo = fight.fighters.some((f) => f.id === CPU);
  return (
    <motion.div className="fight__after" initial={{ y: 60, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
      {w.id !== CPU && <Confetti fire={`${fight.round}`} count={90} />}
      <h2 className="font-display stroke-text">{mine ? "YOU WIN!" : `${w.id === CPU ? castOf(w.look).name : w.name} WINS!`}</h2>
      <p>{fight.streak > 1 && w.id !== CPU ? `${fight.streak} in a row. ` : ""}{solo ? (mine ? "The computer wants a word." : "Beaten by a phone.") : next ? `${next.id === view.meId ? "You're" : `${next.name} is`} up next.` : ""}</p>
      <div className="flex gap-2">
        {watching
          ? <button type="button" disabled={busy} className="btn btn--lime flex-1" onClick={onSeat}>🥊 I want to fight</button>
          : <button type="button" disabled={busy} className="btn btn--lime flex-1" onClick={onNext}>{line > 2 ? "🥊 Next fight" : "🥊 Rematch"}</button>}
        {isHost && <button type="button" disabled={busy} className="btn btn--cyan flex-1" onClick={onLobby}>🧑‍🎤 Characters</button>}
      </div>
    </motion.div>
  );
}
