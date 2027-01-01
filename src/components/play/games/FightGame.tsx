"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CAST, castOf } from "@/lib/play/race/cast";
import type { Mood } from "@/lib/play/race/moods";
import { COMBO_GAP, CPU, isBot, P2, DROPS, FLASH, HP, kitOf, specialsOf, superOf, WINS, XP } from "@/lib/play/fight/rules";
import { shoutFor, type Shout as Cheer } from "@/lib/play/fight/commentary";
import type { FightView, PublicPlayer } from "@/lib/play/types";
import { audible } from "../race/synth";
import { early, makeRescue, slowDriver, whatHappened } from "../race/power";
import { clockOffset, realtimeClient, useKeys, type Realtime } from "../hooks";
import { Arena, type Fan } from "../fight/arena";
import { Railing } from "../fight/railing";
import { Engine, type Fighter, type FightEvent, type Msg, type Pad, type Press, type Stage } from "../fight/engine";
import { Sound } from "../fight/sound";
import { Confetti, colorOf } from "../ui";
import type { GameProps } from "./common";
import { Face } from "./Face";

type Side = { id: string; name: string; color: number; look: string; hp: number; ghost: number; xp: number; losses: number; mood: Mood; hot: boolean; charm: boolean; mine: boolean; /** How much of their combo is in, and whether the last button is worth something. */ run: number; ripe: boolean };
/** One half of the keyboard. In a fight for one, either half will do. */
export const HALVES: Record<"left" | "right" | "up" | "down" | "lp" | "rp" | "lk" | "rk" | "power" | "tag", string>[] = [
  { left: "KeyA", right: "KeyD", up: "KeyW", down: "KeyS", lp: "KeyT", rp: "KeyY", lk: "KeyF", rk: "KeyG", power: "Space", tag: "KeyQ" },
  { left: "ArrowLeft", right: "ArrowRight", up: "ArrowUp", down: "ArrowDown", lp: "KeyJ", rp: "KeyK", lk: "KeyN", rk: "KeyM", power: "KeyL", tag: "KeyU" },
];
type Hud = { t: number; stage: Stage; clock: number; f: [Side, Side]; powered: boolean; special: boolean; /** Somebody has stopped the game to talk to the camera. */ paused: boolean; playing: boolean; ace: string; live: number; /** Two at one keyboard. */ pair: boolean; tag: Tag | null };
/** Two against two: who is resting on each side, and what that means for me. */
type Bench = { id: string; name: string; look: string; color: number; hp: number; beaten: boolean; mine: boolean };
type Tag = { bench: [Bench, Bench]; /** Seconds until my side can swap; null when there is nobody to swap with. */ wait: number | null; /** My partner has just asked to come in. */ asked: boolean; me: "in" | "resting" | "beaten" | "away" | null; bots: string[] };
/** Words across the middle of the screen. */
type Shout = { id: number; text: string; small?: string; tone: "gold" | "red" | "cyan" | "fin" | "call" };
/** By character, unless somebody else is the same one. */
const called = (g: Engine, f: Fighter) => (!g.teams.flat().some((q) => q !== f && q.look === f.look) ? castOf(f.look).name : f === g.pal ? "Player 2" : g.pal ? "Player 1" : f.name);

/** The two sides of a fight, however many are on each. */
const sidesOf = (fight: FightView) => (fight.tag ? [fight.fighters.slice(0, 2), fight.fighters.slice(2)] : fight.fighters.map((f) => [f]));

/** Who is at the railing. Whoever only came to watch is there once they have said who they are tonight. */
function fansOf(fight: FightView, players: PublicPlayer[], meId: string): Fan[] {
  const spare = CAST.filter((c) => !fight.fighters.some((q) => q.look === c.id) && !players.some((p) => p.look === c.id));
  return players.filter((p) => !fight.fighters.some((q) => q.id === p.id) && (p.look || !p.watching)).map((p, i) => ({ id: p.id, name: p.name, look: p.look ?? (spare[i % spare.length] ?? CAST[0]).id, ...(p.id === meId ? { me: true } : {}) }));
}

function readTag(g: Engine): Tag | null {
  if (!g.tag) return null;
  const at = (i: 0 | 1): Bench => {
    const f = g.partner(g.f[i])!;
    return { id: f.id, name: f.name, look: f.look, color: f.color, hp: f.hp, beaten: Boolean(f.beaten), mine: f === g.me };
  };
  const m = g.me;
  return {
    bench: [at(0), at(1)], wait: m ? g.tagIn(m) : null, asked: Boolean(m && g.isIn(m) && g.life - g.calls[m.seat] < 4),
    me: !m ? null : m.cpu ? "away" : m.beaten ? "beaten" : g.isIn(m) ? "in" : "resting", bots: g.teams.flat().filter((f) => f.cpu).map((f) => f.id),
  };
}

export type Title = { id: number; look: string; title: string; left: boolean };

function read(g: Engine): Hud {
  const side = (i: 0 | 1): Side => {
    const f = g.f[i];
    return { id: f.id, name: f.name, color: f.color, look: f.look, hp: f.hp, ghost: f.ghost, xp: f.xp, losses: f.losses, mood: g.mood(f), hot: f.hot > 0, charm: f.charm, mine: f === g.me, run: g.life - g.run[i].at < COMBO_GAP ? g.run[i].n : 0, ripe: g.run[i].n === 3 && g.life - g.run[i].at < COMBO_GAP };
  };
  return { t: g.t, stage: g.stage, clock: Math.ceil(g.clock), f: [side(0), side(1)], powered: g.powered, special: Boolean(g.special || g.aside), paused: Boolean(g.aside), playing: Boolean(g.me && !g.me.cpu && !g.me.beaten && g.isIn(g.me)), ace: g.me ? g.aceOf(g.me) : "", live: g.special?.id === "pleeboo" ? g.special.t : 0, pair: Boolean(g.pal), tag: readTag(g) };
}

/**
 * A phone held upright gets the whole game turned on its side, so it is
 * landscape from the first second whatever the phone's own lock says.
 */
export function useSideways(): boolean {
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
export function goWide() {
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
  const audience = useRef<((players: PublicPlayer[]) => void) | null>(null);
  /** Says something from the railing, if that is where I am. */
  const shoutOut = useRef<((kind: Cheer) => void) | null>(null);
  /** Choosing who to be at the railing. Null until I have said either way. */
  const [dressing, setDressing] = useState<boolean | null>(null);
  const [hud, setHud] = useState<Hud | null>(null);
  /** The browser is waiting for a tap before it lets anything be heard. */
  const [deaf, setDeaf] = useState(false);
  const [shout, setShout] = useState<Shout | null>(null);
  const [title, setTitle] = useState<Title | null>(null);
  const [entrant, setEntrant] = useState<string | null>(null);
  const [combo, setCombo] = useState<{ seat: number; n: number } | null>(null);
  const [error, setError] = useState(false);
  /** Goes up when the phone dropped the picture and it has to be made again. */
  const [attempt, setAttempt] = useState(0);
  const [rescue] = useState(() => makeRescue(() => { setError(false); setAttempt((n) => n + 1); }, () => setError(true)));
  useEffect(() => { rescue.start(); return rescue.stop; }, [rescue]);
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
      const { fight: f } = live.current;
      const fighting = f.fighters.some((q) => q.id === meId);
      const rivals = fighting && (f.tag ? f.fighters.some((q) => q.id !== meId && !isBot(q.id)) : f.fighters.every((q) => q.id !== CPU && q.id !== P2));

      // Two rooms: a quick one for the pair of them, and a slower one for the audience.
      const sb = realtimeClient(realtime);
      const joined = { duel: false, watch: false };
      const open = (kind: "duel" | "watch", hear: (m: Msg) => void, remark?: (id: string, text: string) => void) => {
        const ch = sb?.channel(`fight-${kind}-${roomId}-${round}`, { config: { broadcast: { self: false, ack: false } } });
        if (remark) ch?.on("broadcast", { event: "say" }, ({ payload }) => { if (typeof payload?.id === "string" && typeof payload?.text === "string") remark(payload.id, payload.text.slice(0, 120)); });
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
      const fans = () => fansOf(live.current.fight, live.current.players, meId);

      let a: Arena;
      try {
        a = new Arena(canvas.current, labels.current, g, fans());
      } catch (e) {
        console.error(e);
        rescue.failed(e);
        return;
      }
      undo.push(rescue.watch(canvas.current), () => a.dispose());
      const snd = new Sound(g);
      snd.talk.show = a;
      snd.mute(mute.current);
      undo.push(() => snd.stop());

      // An audience can walk in at any point, and has opinions.
      const mine = () => live.current.players.find((p) => p.id === meId)?.look;
      const remark = (id: string, text: string) => {
        const who = fans().find((q) => q.id === id);
        if (who && a.remark(id, text)) snd.aside(who.look, text);
      };
      const railing = fighting ? null : new Railing(g, mine, (q) => called(g, q), (text) => {
        remark(meId, text);
        if (joined.watch) void chans.watch?.send({ type: "broadcast", event: "say", payload: { id: meId, text } });
      });
      if (railing) undo.push(() => railing.stop());
      audience.current = (players) => {
        const n = players.filter((p) => !f.fighters.some((q) => q.id === p.id)).length;
        g.watchers = n;
        if ((n || !fighting) && !chans.watch) chans.watch = open("watch", (m) => { if (!fighting) g.receive(m); }, (id, text) => { if (id !== meId) { railing?.heard(); remark(id, text); } });
        a.audience(fans());
      };
      audience.current(live.current.players);
      const spoken: string[] = [];
      let last_ = 0;
      shoutOut.current = (kind) => {
        if (!railing || !mine() || performance.now() - last_ < 900) return;
        last_ = performance.now();
        railing.aloud(shoutFor(kind, called(g, g.f[kind === "right" ? 1 : 0]), spoken));
      };
      engine.current = g;
      sound.current = snd;
      if (process.env.NODE_ENV === "development") Object.assign(window, { __fight: g, __arena: a, __sound: snd });
      snd.wake();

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
        if (e.e === "round") { setEntrant(null); if (g.tag) say("TAG TEAM", "gold", 1500, "Knock both of them out"); else say(e.last ? "FINAL ROUND" : `ROUND ${e.n}`, "gold", 1500); }
        if (e.e === "fight") say("FIGHT!", "red", 900);
        if (e.e === "ko") say("K.O.!", "red", 2300, e.more ? `${called(g, g.partner(e.who)!)} is coming in` : undefined);
        if (e.e === "tag") {
          setCombo(null);
          if (e.who === g.me && !g.me.cpu) { say("YOU'RE IN!", "red", 1100); navigator.vibrate?.([30, 40, 60]); }
          else if (e.from === g.me && !e.from.beaten) say("TAGGED OUT", "cyan", 1200, "Get your breath back");
          else if (!e.from.beaten) say("TAG!", "cyan", 900, called(g, e.who));
        }
        if (e.e === "call" && e.who.seat === g.me?.seat) { say("LET ME IN!", "call", 1300, e.who === g.me ? "They heard you" : called(g, e.who)); if (e.who !== g.me) navigator.vibrate?.([20, 40, 20]); }
        if (e.e === "timeup") say("TIME!", "cyan", 1800);
        if (e.e === "perfect") later(1500, () => say("PERFECT!", "gold", 1700));
        if (e.e === "pick") say(DROPS[e.kind].name.toUpperCase(), "cyan", 1000, DROPS[e.kind].does);
        if (e.e === "full" && e.who === g.me) say("XP FULL!", "gold", 1300, "Use your power up");
        if (e.e === "foil") say("BLOCKED!", "cyan", 1300, `${called(g, e.by)}'s power is wasted`);
        if (e.e === "hit" && e.a === "fin" && e.blocked && !e.saved) say("BLOCKED!", "cyan", 1000, `${called(g, e.by)}'s combo hit their guard`);
        if (e.e === "finisher") say(kitOf(e.who.look).fin.name.toUpperCase(), "fin", 1500, `${called(g, e.who)}'s combo finisher`);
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
        if (early(now, last)) return;
        const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
        last = Math.max(last, now);
        const n = Math.max(1, Math.ceil(dt / 0.02));
        for (let i = 1; i <= n; i += 1) g.step(Date.now() - (dt * 1000 * (n - i)) / n, dt / n);
        a.frame(dt);
        snd.tick();
        railing?.tick(dt);
        if (now - told > 60) {
          told = now;
          setHud(read(g));
          setDeaf(!audible() && !mute.current);
        }
      };
      raf = requestAnimationFrame(loop);
      undo.push(() => cancelAnimationFrame(raf));

      const held = new Set<string>();
      const pad = () => {
        const set = (p: Pad, halves: typeof HALVES) => {
          const on = (k: "left" | "right" | "down") => halves.some((h) => held.has(h[k]));
          p.x = on("right") ? (on("left") ? 0 : 1) : on("left") ? -1 : 0;
          p.y = on("down") ? 1 : 0;
        };
        if (g.pal) { set(g.pad, [HALVES[0]]); set(g.pad2, [HALVES[1]]); } else set(g.pad, HALVES);
      };
      const onKey = (e: KeyboardEvent) => {
        // By where the key is, so it works whatever alphabet the keyboard is set to.
        const k = e.code;
        const half = HALVES.findIndex((h) => Object.values(h).includes(k));
        if (half < 0 || e.ctrlKey || e.metaKey || e.altKey) return;
        e.preventDefault();
        if (e.type === "keyup") { held.delete(k); return pad(); }
        snd.wake();
        if (e.repeat) return;
        held.add(k);
        pad();
        const who = half && g.pal ? g.pal : g.me;
        const h = HALVES[half];
        if (k === h.up) g.press("jump", who);
        if (k === h.tag) g.swapOrCall();
        for (const what of ["lp", "rp", "lk", "rk", "power"] as const) if (k === h[what]) g.press(what, who);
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
      audience.current = shoutOut.current = null;
      sound.current = null;
      setHud(null);
      setShout(null);
      setTitle(null);
      setCombo(null);
      setEntrant(null);
    };
  }, [realtime, roomId, meId, round, attempt, rescue]);

  const crowd = view.players.filter((p) => !fight.fighters.some((q) => q.id === p.id)).length;
  const seats = view.players.map((p) => `${p.id}${p.look ?? ""}${p.watching ? 1 : 0}`).join();
  useEffect(() => { audience.current?.(live.current.players); }, [seats]);

  useEffect(() => () => { if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined); }, []);

  // The server's word on who lost, and whether it can still hear me.
  useEffect(() => {
    engine.current?.settle(fight.lost);
  }, [fight.lost, hud === null]); // eslint-disable-line react-hooks/exhaustive-deps
  const replaced = fight.fighters.some((f) => f.id === meId && f.by);
  useEffect(() => {
    if (!(fight.asked || replaced) || fight.phase !== "fight") return;
    // With a partner there is no harm in saying nothing while this phone is in a pocket: the computer fills in.
    const here = () => { if (!fight.tag || !document.hidden) void live.current.run("here", { round }); };
    here();
    document.addEventListener("visibilitychange", here);
    return () => document.removeEventListener("visibilitychange", here);
  }, [fight.asked, fight.phase, fight.tag, replaced, round]);
  useEffect(() => {
    engine.current?.staff(fight.fighters);
  }, [fight.fighters, hud === null]); // eslint-disable-line react-hooks/exhaustive-deps

  const touched = () => {
    sound.current?.wake();
    goWide();
  };
  const press = (what: Press) => { touched(); engine.current?.press(what); };

  const done = fight.phase === "done" && (hud?.stage === "done" || !hud);
  /** Which side I am on, with two a side. */
  const side = fight.fighters.findIndex((f) => f.id === meId) >> 1 === 1 ? 1 : 0;
  const full = fight.tag && view.players.filter((p) => !p.watching).length > 3;
  /** At the railing, and not in the ring. */
  const spectator = !fight.fighters.some((f) => f.id === meId);
  const choosing = spectator && !done && (dressing ?? !here?.look);
  const canPlay = Boolean(hud?.playing && !done && (hud.stage === "fight" || hud.stage === "ready"));

  const body = (
    <div className={`fight ${fight.tag ? "fight--tag" : ""} ${sideways ? "fight--turned" : ""} ${keys ? "fight--keys" : ""}`} onContextMenu={(e) => e.preventDefault()} onPointerDown={touched}>
      <canvas key={`${round}.${attempt}`} ref={canvas} className="race__view" />
      <div ref={labels} className="race__labels" aria-hidden />

      {error && <div className="race__center"><div className="sticker bg-[color:var(--yellow)] p-5 text-center font-bold">Your browser switched its 3D graphics off. Getting them back, this can take two minutes. Still stuck? Close the browser completely and open it again. <button type="button" className="btn mt-3 block w-full" onClick={() => location.reload()}>Try again</button><small className="mt-3 block opacity-60">{whatHappened()}</small></div></div>}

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
            {hud.stage === "enter" && hud.t >= 0 && entrant && <Entrance key={entrant} f={hud.f.find((x) => x.id === entrant)!} left={hud.f[0].id === entrant} pal={hud.tag?.bench[hud.f[0].id === entrant ? 0 : 1].look} />}
          </AnimatePresence>
          {hud.paused && <div className="fight__paused font-display" role="status">⏸ PAUSED</div>}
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
              {hud.pair ? <Pair hud={hud} /> : keys ? <div className="fight__keys" aria-hidden><span><kbd>A</kbd><kbd>D</kbd> walk</span><span><kbd>W</kbd> jump</span><span><kbd>S</kbd> duck</span><span>back = block</span>{hud.tag && <span><kbd>Q</kbd> swap</span>}</div> : <Stick sideways={sideways} onPad={(x, y) => { const g = engine.current; if (g) { g.pad.x = x; g.pad.y = y; } }} onJump={() => engine.current?.press("jump")} />}
              {!hud.pair && <Buttons ace={hud.ace} powered={hud.powered} next={hud.f.find((x) => x.mine && x.ripe)?.look} onPress={press} />}
              {hud.tag?.me === "in" && hud.tag.wait !== null && (
                <button type="button" className={`fight__tag ${hud.tag.wait > 0 ? "fight__tag--wait" : hud.tag.asked ? "fight__tag--asked" : ""}`} aria-label={`Swap with ${castOf(hud.tag.bench[side].look).name}`} onPointerDown={() => { touched(); engine.current?.swapOrCall(); }}>
                  <Face look={hud.tag.bench[side].look} mood="happy" /><b>{hud.tag.wait > 0 ? Math.ceil(hud.tag.wait) : "SWAP"}</b><kbd>Q</kbd>
                </button>
              )}
            </>
          )}
          {deaf && !canPlay && !done && <button type="button" className="fight__deaf" onClick={() => sound.current?.wake()}>🔊 Tap for sound</button>}
          {!done && hud.tag?.me === "resting" && hud.stage === "fight" && !hud.special && (
            <button type="button" className="fight__rest" onPointerDown={() => { touched(); engine.current?.swapOrCall(); }}><b>🙋 LET ME IN</b><span>resting, {Math.round(hud.tag.bench[side].hp)} life{keys ? " · Q" : ""}</span></button>
          )}
          {!done && hud.tag && (hud.tag.me === "beaten" || hud.tag.me === "away") && <div className="fight__watch">{hud.tag.me === "beaten" ? `You're out. It's all on ${castOf(hud.f[side].look).name} now.` : "The computer is filling in for you…"}</div>}
          {spectator && !done && !choosing && !hud.special && here?.look && (
            <div className="fight__cheer" role="group" aria-label="Shout something">
              {([["clap", "👏", "Applaud"], ["ooh", "😱", "Gasp"], ["laugh", "😂", "Laugh"]] as const).map(([kind, icon, label]) => <button key={kind} type="button" aria-label={label} onPointerDown={() => { touched(); shoutOut.current?.(kind); }}>{icon}</button>)}
              {(["left", "right"] as const).map((kind, i) => <button key={kind} type="button" className="fight__root" style={{ borderColor: colorOf(hud.f[i].color) }} aria-label={`Cheer for ${castOf(hud.f[i].look).name}`} onPointerDown={() => { touched(); shoutOut.current?.(kind); }}><Face look={hud.f[i].look} mood="happy" /><i>📣</i></button>)}
            </div>
          )}
          {!hud.playing && !done && !choosing && !hud.tag?.me && <div className="fight__watch"><b>Watching.</b> <button type="button" onClick={() => setDressing(true)}>🎭 {here?.look ? castOf(here.look).name : "Pick a character"}</button>{" "}{here?.watching ? <button type="button" disabled={busy || full} onClick={() => void run("seat", { watch: false })}>{fight.tag ? (full ? "All four places are taken" : "🥊 Be in the next one") : "🥊 Fight the winner"}</button> : fight.tag ? "You're in the next one." : fight.queue.indexOf(meId) > 0 ? `You're number ${fight.queue.indexOf(meId) + 1} in line.` : "You fight the winner!"}</div>}
        </>
      )}

      {done && hud && <After view={view} fight={fight} busy={busy} isHost={isHost} onNext={() => { touched(); void run("next", { round }); }} onSeat={() => void run("seat", { watch: false })} onLobby={() => void run("lobby")} />}

      {choosing && hud && (
        <div className="fight__dress" role="dialog" aria-label="Pick your character">
          <div className="flex items-center gap-3"><b className="font-display text-lg">Who are you tonight?</b><span>You stand at the railing and say what you think of it.</span><button type="button" className="race__small" aria-label="Just watch" onClick={() => setDressing(false)}>✕</button></div>
          <div className="fight__wardrobe">
            {CAST.map((c) => (
              <button key={c.id} type="button" aria-pressed={here?.look === c.id} disabled={busy} onClick={() => { touched(); setDressing(false); void run("look", { look: c.id }); }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/play/race/${c.id}.webp`} alt="" /><span>{c.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {leaving && (
        <div className="race__center z-20 bg-black/60 p-5">
          <div className="sticker flex w-full max-w-xs flex-col gap-3 bg-[color:var(--paper)] p-5">
            <span className="font-display text-center text-lg">{hud?.playing && fight.phase === "fight" ? "Throw in the towel?" : fight.tag ? "Leave the big top?" : "Leave the terrace?"}</span>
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
  const mine = fight.fighters.find((f) => f.id === meId);
  const keys = useKeys();
  return (
    <motion.div className="fight__vs" initial={{ opacity: 1 }} exit={{ opacity: 0 }}>
      {sidesOf(fight).map(([f, pal], i) => (
        <motion.div key={i} className={`fight__poster ${i ? "fight__poster--right" : ""} ${pal ? "fight__poster--pair" : ""}`} style={{ background: `linear-gradient(${i ? 250 : 110}deg, ${colorOf(f.color)}, #2a1040 78%)` }} initial={{ x: i ? "60%" : "-60%", opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 170, damping: 20 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {pal && <img src={`/play/race/${castOf(pal.look).id}.webp`} alt="" />}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/play/race/${castOf(f.look).id}.webp`} alt="" />
          <div>
            <b className="font-display stroke-text">{castOf(f.look).name}</b>
            {pal ? <b className="font-display stroke-text">& {castOf(pal.look).name}</b> : <em className="fight__school">{kitOf(f.look).style}</em>}
            <span>{[...new Set([f, pal].flatMap((q) => (q ? [isBot(q.id) ? "the computer" : q.name] : [])))].join(" & ")}</span>
          </div>
        </motion.div>
      ))}
      <motion.b className="fight__v font-display stroke-text" initial={{ scale: 4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.35, type: "spring", stiffness: 300, damping: 16 }}>VS</motion.b>
      <div className="fight__how">
        {fight.fighters.some((f) => f.id === P2) ? (
          <>
            <span><b>Player 1</b> A D walk · W jump · S duck · T Y punch · F G kick · Space power</span>
            <span><b>Player 2</b> arrows · J K punch · N M kick · L power</span>
            <span>🛡️ <b>go back to block</b>, power moves too · forward + right kick for your signature</span>
          </>
        ) : mine ? (
          <>
            <span>{keys ? "⌨️ A D or arrows walk · W jumps · S ducks · J K punch · N M kick · Space power" : "🕹️ walk · up jumps · down ducks"}</span>
            <span>🛡️ <b>go back to block</b> · left, right, left punch for a combo</span>
            <span>👇+👊 uppercut · 👇+🦶 sweep</span>
            <span>👉+right kick <b>{kitOf(mine.look).sig.name}</b></span>
            <span>💥 combo <Combo look={mine.look} n={4} ripe={false} /> for <b>{kitOf(mine.look).fin.name}</b></span>
            {fight.tag && <span>🔁 <b>{keys ? "Q" : "SWAP"}</b> brings your partner in while you get your life back. Lose both and it&apos;s over</span>}
            <span>⚡ fill your XP to unleash <b>{specialsOf(mine.look).map((id) => superOf(id).title).join(" or ")}</b> · a block stops it</span>
          </>
        ) : <span>{fight.tag ? "Two against two. Lose both and it's over." : "Best of three. Winner stays on."}</span>}
        {t !== null && slowDriver() && <span>🐢 This browser is not using your graphics chip. In its settings, search for &quot;graphics acceleration&quot; and turn it on.</span>}
        {t === null && <span className="opacity-70">{fight.tag ? "Raising the big top…" : "Setting up the terrace…"}</span>}
      </div>
    </motion.div>
  );
}

function Bars({ hud, streak }: { hud: Hud; streak: number }) {
  return (
    <div className="fight__top">
      {hud.f.map((f, i) => (
        <div key={i} className={`fight__side ${i ? "fight__side--right" : ""}`}>
          <span className="fight__face" style={{ borderColor: colorOf(f.color) }}><Face look={f.look} mood={f.mood} /></span>
          <div className="fight__bars">
            <div className="fight__life" role="meter" aria-label={`${f.name} life`} aria-valuenow={Math.round(f.hp)} aria-valuemin={0} aria-valuemax={HP}>
              <i className="fight__ghost" style={{ width: `${(f.ghost / HP) * 100}%` }} />
              <i style={{ width: `${(f.hp / HP) * 100}%`, background: f.hp < 25 ? "linear-gradient(#ff8a6a,#e0142e)" : f.hp < 55 ? "linear-gradient(#ffe27a,#ff9a1f)" : "linear-gradient(#d4ff8a,#46c62e)" }} />
            </div>
            <div className={`fight__xp ${f.xp >= XP ? "fight__xp--full" : ""}`}><i style={{ width: `${(f.xp / XP) * 100}%` }} /><b>{f.xp >= XP ? "XP FULL" : "XP"}</b></div>
            <div className="fight__name">
              <b>{castOf(f.look).name}</b>
              <span>{hud.pair ? (i ? "player 2" : "player 1") : f.mine ? "you" : isBot(f.id) || hud.tag?.bots.includes(f.id) ? "computer" : f.name}</span>
              {(f.mine || (hud.pair && i === 1)) && <Combo look={f.look} n={f.run} ripe={f.ripe} />}
              {f.hot && <span>🌶️</span>}{f.charm && <span>🧿</span>}
              {i === 0 && streak > 1 && <span>🔥{streak}</span>}
            </div>
          </div>
          {hud.tag ? <Partner b={hud.tag.bench[i]} bot={hud.tag.bots.includes(hud.tag.bench[i].id)} /> : <div className="fight__wins" aria-label={`${hud.f[i ? 0 : 1].losses} rounds won`}>
            {Array.from({ length: WINS }, (_, k) => <i key={k} className={k < hud.f[i ? 0 : 1].losses ? "fight__won" : ""} />)}
          </div>}
        </div>
      ))}
      <div className={`fight__clock font-display ${hud.clock <= 10 ? "fight__clock--low" : ""}`}>{hud.clock}</div>
    </div>
  );
}

/** Two against two: whoever is resting, and how they are doing. */
function Partner({ b, bot }: { b: Bench; bot: boolean }) {
  return (
    <div className={`fight__pal ${b.beaten ? "fight__pal--out" : ""}`} aria-label={`${castOf(b.look).name}, ${b.beaten ? "knocked out" : `resting, ${Math.round(b.hp)} life`}`}>
      <span className="fight__face" style={{ borderColor: colorOf(b.color) }}><Face look={b.look} mood={b.beaten ? "out" : "happy"} /></span>
      <span className="fight__life"><i style={{ width: `${(b.hp / HP) * 100}%`, background: b.hp < 25 ? "#ff5a4a" : b.hp < 55 ? "#ffc12e" : "#7be04a" }} /></span>
      <small>{b.beaten ? "K.O." : b.mine ? "you" : bot ? "computer" : b.name}</small>
    </div>
  );
}

function Entrance({ f, left, pal }: { f: Side; left: boolean; pal?: string }) {
  return (
    <motion.div className={`fight__enter ${left ? "" : "fight__enter--right"}`} initial={{ x: left ? "-100%" : "100%" }} animate={{ x: 0 }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 210, damping: 24 }} style={{ borderColor: colorOf(f.color) }}>
      <b className="font-display stroke-text">{castOf(f.look).name}{pal && <small> & {castOf(pal).name}</small>}</b>
      <span>{kitOf(f.look).style}. {castOf(f.look).line}</span>
    </motion.div>
  );
}

export const CHAT: [number, string, string][] = [
  [1.3, "beanie_gang", "GANG GANG 🔥🔥"], [1.9, "nada.exe", "NOT THE DUMBASS 💀"], [2.5, "chai_papi", "who is bro fighting 😭"], [3.2, "lulu_the_cat", "meow"],
  [4.1, "mods", "respectfully, look at that stance"], [4.7, "kebab4life", "W stream"], [5.5, "ur_ex", "HI DUMBASS 👋"], [6.1, "gang_member_12", "throw something at them"],
  [6.6, "gang_member_13", "THROW IT"], [8.4, "beanie_gang", "BROOOO 💀💀💀"], [8.9, "camera_guy", "that was a rental"], [9.3, "kebab4life", "CLIP IT"],
];
/** What his viewers have to say about it. */
export function Stream({ t }: { t: number }) {
  return (
    <div className="fight__stream" aria-hidden>
      <div className="fight__live"><b>● LIVE</b><span>👁 {(4200 + Math.floor(t * 137) + (t > 8 ? 18400 : 0)).toLocaleString("en")}</span></div>
      <ul>{CHAT.filter(([at]) => t > at).slice(-4).map(([at, who, text]) => <motion.li key={at} initial={{ x: -30, opacity: 0 }} animate={{ x: 0, opacity: 1 }}><b>{who}</b> {text}</motion.li>)}</ul>
    </div>
  );
}

export function Banner({ title }: { title: Title }) {
  return (
    <motion.div className={`fight__title ${title.left ? "" : "fight__title--right"}`} initial={{ x: title.left ? "-100%" : "100%" }} animate={{ x: 0 }} exit={{ x: title.left ? "100%" : "-100%" }} transition={{ type: "spring", stiffness: 260, damping: 26 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/play/race/${castOf(title.look).id}.fierce.webp`} alt="" />
      <b className="font-display stroke-text">{title.title}</b>
    </motion.div>
  );
}

/** Wherever the left thumb lands is the middle of the stick. */
export function Stick({ sideways, onPad, onJump }: { sideways: boolean; onPad: (x: -1 | 0 | 1, y: -1 | 0 | 1) => void; onJump: () => void }) {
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
    // Held up is only asked about where there is something to climb.
    onPad(down && Math.abs(dx) < 34 ? 0 : x, down ? 1 : dy < -25 ? -1 : 0);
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

export function Buttons({ ace, powered, next, onPress }: { ace: string; powered: boolean; next?: string; onPress: (w: Press) => void }) {
  return (
    <div className="fight__buttons">
      <AnimatePresence>
        {powered && (
          <motion.div key="power" className="fight__unlock" initial={{ scale: 0, rotate: -120 }} animate={{ scale: 1, rotate: 0 }} exit={{ scale: 0 }} transition={{ type: "spring", stiffness: 380, damping: 16 }}>
            <button type="button" className="fight__btn fight__btn--power fight__btn--lit" aria-label="Power" onPointerDown={() => onPress("power")}><span>{superOf(ace).icon ?? "⚡"}<small>POWER</small></span><kbd>Space</kbd></button>
          </motion.div>
        )}
      </AnimatePresence>
      {LIMBS.map(([what, label, icon, key]) => (
        <button key={what} type="button" className={`fight__btn fight__btn--${what} ${next && kitOf(next).fin.keys[3] === what ? "fight__btn--now" : ""}`} aria-label={label} onPointerDown={() => onPress(what)}><span><i>{icon}</i><small>{label.toUpperCase()}</small></span><kbd>{key}</kbd></button>
      ))}
    </div>
  );
}
export const LIMBS: [Press, string, string, string][] = [["lp", "Left punch", "🤛", "J"], ["rp", "Right punch", "🤜", "K"], ["lk", "Left kick", "🦶", "N"], ["rk", "Right kick", "🦶", "M"]];

/** Their combo, lighting up as it goes in. */
export function Combo({ look, n, ripe }: { look: string; n: number; ripe: boolean }) {
  return (
    <span className={`fight__run ${ripe ? "fight__run--ripe" : ""}`} aria-label={`Combo: ${kitOf(look).fin.keys.map((k) => LIMBS.find((l) => l[0] === k)![1]).join(", ")}`}>
      {kitOf(look).fin.keys.map((k, i) => <i key={i} className={i < n ? "on" : ripe && i === n ? "next" : ""}>{k[0].toUpperCase()}{k[1] === "p" ? "👊" : "🦶"}</i>)}
    </span>
  );
}

/** Who has which half of the keyboard. */
function Pair({ hud }: { hud: Hud }) {
  return (
    <>
      {[["A D", "W", "S", "T Y", "F G", "Space"], ["← →", "↑", "↓", "J K", "N M", "L"]].map(([walk, jump, duck, punch, kick, power], i) => (
        <div key={i} className={`fight__keys fight__keys--pair ${i ? "fight__keys--right" : ""}`} aria-hidden>
          <b>P{i + 1}</b>
          <span><kbd>{walk}</kbd> walk, back blocks</span><span><kbd>{jump}</kbd> jump</span><span><kbd>{duck}</kbd> duck</span><span><kbd>{punch}</kbd> punch</span><span><kbd>{kick}</kbd> kick</span>
          {hud.f[i].xp >= XP && <span className="fight__go"><kbd>{power}</kbd> POWER!</span>}
        </div>
      ))}
    </>
  );
}

function After({ view, fight, busy, isHost, onNext, onSeat, onLobby }: { view: GameProps["view"]; fight: FightView; busy: boolean; isHost: boolean; onNext: () => void; onSeat: () => void; onLobby: () => void }) {
  const winners = sidesOf(fight).find((s) => !s.some((f) => f.id === fight.lost)) ?? [fight.fighters[0]];
  const w = winners[0];
  const mine = winners.some((f) => f.id === view.meId);
  const next = view.players.find((p) => p.id === fight.queue[0]);
  const watching = view.players.find((p) => p.id === view.meId)?.watching;
  const line = view.players.filter((p) => !p.watching).length;
  const solo = fight.fighters.some((f) => f.id === CPU);
  const pair = fight.fighters.some((f) => f.id === P2);
  if (fight.tag) {
    const human = winners.some((f) => !isBot(f.id));
    const played = fight.fighters.some((f) => f.id === view.meId);
    const by = winners.map((f) => (isBot(f.id) ? "the computer" : f.id === view.meId ? "you" : f.name));
    return (
      <motion.div className="fight__after" initial={{ y: 60, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
        {human && <Confetti fire={`${fight.round}`} count={90} />}
        <h2 className="font-display stroke-text">{mine ? "YOUR TEAM WINS!" : winners.map((f) => castOf(f.look).name).join(" & ") + " WIN!"}</h2>
        <p>{mine ? `${winners.map((f) => castOf(f.look).name).join(" and ")} take it.` : played ? `Beaten by ${by[0] === by[1] ? by[0] : by.join(" and ")}.` : ""}</p>
        <div className="flex gap-2">
          {watching
            ? <button type="button" disabled={busy || line > 3} className="btn btn--lime flex-1" onClick={onSeat}>{line > 3 ? "All four places are taken" : "🥊 I want to fight"}</button>
            : <button type="button" disabled={busy} className="btn btn--lime flex-1" onClick={onNext}>🥊 Again</button>}
          {isHost && <button type="button" disabled={busy} className="btn btn--cyan flex-1" onClick={onLobby}>🧑‍🎤 Teams</button>}
        </div>
      </motion.div>
    );
  }
  return (
    <motion.div className="fight__after" initial={{ y: 60, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
      {w.id !== CPU && <Confetti fire={`${fight.round}`} count={90} />}
      <h2 className="font-display stroke-text">{pair ? `${fight.fighters[0].look === fight.fighters[1].look ? (w.id === P2 ? "Player 2" : "Player 1") : castOf(w.look).name} WINS!` : mine ? "YOU WIN!" : `${w.id === CPU ? castOf(w.look).name : w.name} WINS!`}</h2>
      <p>{pair ? `Player ${mine ? 1 : 2} takes it.` : fight.streak > 1 && w.id !== CPU ? `${fight.streak} in a row. ` : ""}{solo ? (mine ? "The computer wants a word." : "Beaten by a phone.") : next ? `${next.id === view.meId ? "You're" : `${next.name} is`} up next.` : ""}</p>
      <div className="flex gap-2">
        {watching
          ? <button type="button" disabled={busy} className="btn btn--lime flex-1" onClick={onSeat}>🥊 I want to fight</button>
          : <button type="button" disabled={busy} className="btn btn--lime flex-1" onClick={onNext}>{line > 2 ? "🥊 Next fight" : "🥊 Rematch"}</button>}
        {isHost && <button type="button" disabled={busy} className="btn btn--cyan flex-1" onClick={onLobby}>🧑‍🎤 Characters</button>}
      </div>
    </motion.div>
  );
}
