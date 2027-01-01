"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { COMBO_GAP, DROPS, FLASH, kitOf, superOf, XP } from "@/lib/play/fight/rules";
import type { Mood } from "@/lib/play/race/moods";
import { COUNT, LEVELS, LIVES, PLATES } from "@/lib/play/story/levels";
import { early, makeRescue, slowDriver, whatHappened } from "../race/power";
import { useKeys } from "../hooks";
import { Story, type Line, type Mode } from "../story/engine";
import { StorySound } from "../story/sound";
import { Stage } from "../story/stage";
import type { Press } from "../fight/engine";
import { Confetti } from "../ui";
import { Face } from "./Face";
import { Banner, Buttons, Combo, goWide, HALVES, Stick, Stream, useSideways, type Title } from "./FightGame";

/*
 * Saving Lilichka: one player, no room, no server. Everything it needs to
 * remember is where you got to.
 */

type Save = { level: number; lives: number; plates: number };
const KEY = "play:story";
const FRESH: Save = { level: 0, lives: LIVES, plates: 0 };
function remembered(): Save | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Save | null;
    if (!s || !(s.level > 0 && s.level < LEVELS.length && s.lives > 0)) return null;
    // Saved when a life cost more plates, or when there could be more than five: made to fit.
    const lives = Math.min(LIVES, Math.floor(s.lives)), plates = Math.floor(s.plates) || 0;
    return plates >= PLATES && lives < LIVES ? { level: s.level, lives: lives + 1, plates: plates - PLATES } : { level: s.level, lives, plates: Math.min(PLATES, plates) };
  } catch { return null; }
}
function remember(s: Save | null) {
  try { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch { /* then it starts over next time */ }
}

type Boss = { id: string; look: string; name: string; hp: number; mood: Mood; big: boolean };
type Hud = {
  mode: Mode; hp: number; ghost: number; xp: number; lives: number; plates: number; mood: Mood; hot: boolean; charm: boolean;
  powered: boolean; ace: string; special: boolean; live: number; line: Line | null; bosses: Boss[]; wave: string; left: number;
  go: 1 | -1 | 0; hint: string; run: number; ripe: boolean; drawn: boolean;
};
function read(g: Story, drawn: boolean): Hud {
  const me = g.me;
  const recent = g.life - g.run.at < COMBO_GAP;
  return {
    mode: g.mode, hp: (me.hp / me.max) * 100, ghost: (me.ghost / me.max) * 100, xp: me.xp, lives: g.lives, plates: g.plates, mood: g.mood(me), hot: me.hot > 0, charm: me.charm,
    powered: g.powered, ace: g.aceOf(me), special: Boolean(g.special && !g.special.show), live: g.live ? g.liveFor : 0, line: g.mode === "talk" ? g.line : null,
    bosses: g.foes().filter((a) => a.look !== "soldier" && a.look !== "mujahid" && (a.key !== "pleeboo" || a.special)).slice(0, 3).map((a) => ({ id: a.id, look: a.look, name: a.name, hp: (a.hp / a.max) * 100, mood: g.mood(a), big: a.scale > 1.3 })),
    wave: g.wave?.name ?? "", left: g.wave ? g.left : 0,
    go: g.mode === "play" && g.goal ? (g.goal.x >= me.x ? 1 : -1) : 0, hint: g.goal?.hint ?? "",
    run: recent ? g.run.n : 0, ripe: recent && g.run.n === 3, drawn,
  };
}
type Shout = { id: number; text: string; small?: string; tone: "gold" | "red" | "cyan" | "fin" };

export function StoryGame({ onExit }: { onExit: () => void }) {
  const [old] = useState(remembered);
  const [now, setNow] = useState<Save | null>(null);
  const [end, setEnd] = useState<"over" | "saved" | null>(null);
  /** The same level twice in a row is still a new one. */
  const [go, setGo] = useState(0);
  const sideways = useSideways();
  const [muted, setMuted] = useState(() => localStorage.getItem("play:race-muted") === "1");
  useEffect(() => { localStorage.setItem("play:race-muted", muted ? "1" : "0"); }, [muted]);
  useEffect(() => {
    const scroll = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = scroll; if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined); };
  }, []);

  const begin = (s: Save) => { goWide(); remember(s.level ? s : null); setEnd(null); setNow(s); setGo((n) => n + 1); };
  const cleared = (lives: number, plates: number) => {
    if (!now) return;
    if (now.level === COUNT) { remember(null); setEnd("saved"); return; }
    // Every level finished is a life back, up to all of them.
    begin({ level: now.level + 1, lives: Math.min(LIVES, lives + 1), plates });
  };

  return createPortal(
    <div className={`fight story ${sideways ? "fight--turned" : ""}`} onContextMenu={(e) => e.preventDefault()}>
      {now ? <Run key={go} save={now} sideways={sideways} muted={muted} onMute={() => setMuted((m) => !m)} onCleared={cleared} onOver={() => { remember(null); setEnd("over"); }} onExit={onExit} /> : <Cover old={old} onStart={begin} onExit={onExit} />}
      {end && <Finish end={end} level={now?.level ?? 0} onAgain={() => begin(FRESH)} onExit={onExit} />}
    </div>,
    document.body,
  );
}

/** The front of the box. */
function Cover({ old, onStart, onExit }: { old: Save | null; onStart: (s: Save) => void; onExit: () => void }) {
  const keys = useKeys();
  return (
    <div className="story__cover">
      <motion.img className="story__her" src="/play/race/lilichka.shocked.webp" alt="" initial={{ x: 120, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 90, damping: 18 }} />
      <motion.img className="story__him" src="/play/race/saddy.fierce.webp" alt="" initial={{ x: -120, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 90, damping: 18 }} />
      <div className="story__logo">
        <span>Story mode</span>
        <h1 className="font-display stroke-text">Saving Lilichka</h1>
        <p>She is in danger. The cat said so.</p>
        <div className="flex flex-wrap justify-center gap-3">
          {old && <button type="button" className="btn btn--lime" onClick={() => onStart(old)}>▶ Level {old.level} <small>❤️ {old.lives}</small></button>}
          <button type="button" className={`btn ${old ? "btn--cyan" : "btn--lime"}`} onClick={() => onStart(FRESH)}>{old ? "Start over" : "▶ Start"}</button>
          <button type="button" className="btn btn--ghost" onClick={onExit}>Leave</button>
        </div>
        <ul>
          {(keys
            ? ["⌨️ A D walk, W jumps, S ducks, J K punch, N M kick", "🧗 Hold W at a ladder or a ledge to climb. S + W drops down", "🛡️ Hold Q or Shift to block, bullets too"]
            : ["🕹️ Walk, flick up to jump, pull down to duck", "🧗 Hold up at a ladder or a ledge to climb", "🛡️ Hold the shield to block, bullets too"]
          ).concat(`🍛 ${PLATES} plates of biryani, or a finished level, are one life back. ${LIVES} at most`, "🎥 Pleeboo is streaming. Do not hit Pleeboo").map((t) => <li key={t}>{t}</li>)}
        </ul>
      </div>
    </div>
  );
}

function Finish({ end, level, onAgain, onExit }: { end: "over" | "saved"; level: number; onAgain: () => void; onExit: () => void }) {
  const saved = end === "saved";
  return (
    <motion.div className={`story__end ${saved ? "story__end--saved" : ""}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      {saved && <Confetti fire="story" count={120} />}
      <h2 className="font-display stroke-text">{saved ? "The End" : "GAME OVER"}</h2>
      <p>{saved ? "Six levels, one army, and a cat who wanted her dinner. Lulu has been fed." : level ? `You made it to level ${level}. Lilichka is still in danger. Probably.` : "You never even left the house. It is still dirty."}</p>
      <div className="flex flex-wrap justify-center gap-3">
        <button type="button" className="btn btn--lime" onClick={onAgain}>{saved ? "🐱 Save her again" : "↺ Start again"}</button>
        <button type="button" className="btn btn--cyan" onClick={onExit}>Leave</button>
      </div>
    </motion.div>
  );
}

function Run({ save, sideways, muted, onMute, onCleared, onOver, onExit }: { save: Save; sideways: boolean; muted: boolean; onMute: () => void; onCleared: (lives: number, plates: number) => void; onOver: () => void; onExit: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const story = useRef<Story | null>(null);
  const sound = useRef<StorySound | null>(null);
  const [hud, setHud] = useState<Hud | null>(null);
  const [shout, setShout] = useState<Shout | null>(null);
  const [title, setTitle] = useState<Title | null>(null);
  const [began, setBegan] = useState(false);
  const [error, setError] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [rescue] = useState(() => makeRescue(() => { setError(false); setAttempt((n) => n + 1); }, () => setError(true)));
  useEffect(() => { rescue.start(); return rescue.stop; }, [rescue]);
  const keys = useKeys();
  const level = LEVELS[save.level];

  const mute = useRef(muted);
  useEffect(() => { mute.current = muted; sound.current?.mute(muted); }, [muted]);
  const still = useRef(false);
  useEffect(() => { still.current = leaving; }, [leaving]);
  const done = useRef({ onCleared, onOver });
  useEffect(() => { done.current = { onCleared, onOver }; });

  useEffect(() => {
    const undo: (() => void)[] = [];
    // A moment later: React tries everything on twice while developing, and a canvas only works once.
    const start = setTimeout(() => {
      if (!canvas.current || !labels.current) return;
      const g = new Story(save);
      let a: Stage;
      try { a = new Stage(canvas.current, labels.current, g); } catch (e) {
        console.error(e);
        rescue.failed(e);
        return;
      }
      undo.push(rescue.watch(canvas.current), () => a.dispose());
      const snd = new StorySound(g);
      snd.talk.show = a;
      snd.mute(mute.current);
      undo.push(() => snd.stop());
      g.busy = () => snd.talk.busy;
      story.current = g;
      sound.current = snd;
      if (process.env.NODE_ENV === "development") Object.assign(window, { __story: g, __stage: a, __sound: snd });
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
      undo.push(g.on((e) => {
        snd.hear(e);
        if (e.e === "line") setShout(null);
        if (e.e === "wave" && e.name) say(e.name.toUpperCase(), "red", 1700);
        if (e.e === "pick") say(DROPS[e.kind].name.toUpperCase(), "cyan", 1000, e.kind === "biryani" ? (g.lives >= LIVES && g.plates >= PLATES - 1 ? "Saved for when you lose a life" : `${PLATES} plates for one more life`) : DROPS[e.kind].does);
        if (e.e === "life") say(e.got ? "EXTRA LIFE!" : e.left > 0 ? "OUCH" : "", e.got ? "gold" : "red", 1600, e.got ? "That is a lot of biryani" : e.left > 0 ? `${e.left} ${e.left === 1 ? "life" : "lives"} left` : undefined);
        if (e.e === "full" && e.who === g.me && g.mode === "play") say("XP FULL!", "gold", 1300, "Use your power up");
        if (e.e === "foil") say("BLOCKED!", "cyan", 1200);
        if (e.e === "live") say("PLEEBOO IS LIVE", "fin", 1800, "You just had to hit him");
        if (e.e === "finisher" && e.who === g.me) say(kitOf(e.who.look).fin.name.toUpperCase(), "fin", 1400);
        if (e.e === "clear" && save.level && save.level < COUNT) say("LEVEL CLEAR!", "gold", 2400, g.lives < LIVES ? "❤️ One life back" : "All your lives are still here");
        if (e.e === "clear") later(save.level === 0 ? 300 : save.level === COUNT ? 1500 : 2400, () => done.current.onCleared(g.lives, g.plates));
        if (e.e === "over") later(1700, () => done.current.onOver());
        if (e.e === "super" && !(g.special?.show)) {
          const id = (ids += 1);
          setShout(null);
          setTitle({ id, look: e.who.look, title: superOf(e.id).title, left: e.who === g.me });
          later(FLASH * 1000 + 250, () => setTitle((s) => (s?.id === id ? null : s)));
        }
        if (e.e === "swing" && e.who === g.me) navigator.vibrate?.(8);
        if ((e.e === "hit" && e.who === g.me) || e.e === "ping") navigator.vibrate?.(e.blocked ? 12 : 35);
        if (e.e === "stomp") navigator.vibrate?.(60);
      }));

      const size = new ResizeObserver(() => a.resize());
      size.observe(canvas.current);
      undo.push(() => size.disconnect());

      let raf = 0, last = performance.now(), told = 0, up = false, shown = 0;
      const loop = (now: number) => {
        raf = requestAnimationFrame(loop);
        if (early(now, last)) return;
        const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
        last = Math.max(last, now);
        // The name of the place stays up long enough to be read, and until there is something behind it.
        if (a.drawn) shown += dt;
        if (!up && shown > 1.5) { up = true; setBegan(true); g.start(); }
        if (up && !still.current) { const n = Math.max(1, Math.ceil(dt / 0.02)); for (let i = 0; i < n; i += 1) g.step(dt / n); }
        a.frame(still.current ? 0 : dt);
        if (a.scenery.struck) snd.thunder();
        snd.tick();
        if (now - told > 60) { told = now; setHud(read(g, a.drawn)); }
      };
      raf = requestAnimationFrame(loop);
      undo.push(() => cancelAnimationFrame(raf));

      const held = new Set<string>();
      const pad = () => {
        const on = (k: "left" | "right" | "up" | "down") => HALVES.some((h) => held.has(h[k]));
        g.pad.x = on("right") ? (on("left") ? 0 : 1) : on("left") ? -1 : 0;
        g.pad.y = on("down") ? 1 : on("up") ? -1 : 0;
        g.pad.block = held.has("KeyQ") || held.has("ShiftLeft") || held.has("ShiftRight");
      };
      const onKey = (e: KeyboardEvent) => {
        const k = e.code, h = HALVES.find((q) => Object.values(q).includes(k)), block = k === "KeyQ" || k.startsWith("Shift");
        if ((!h && !block && k !== "Enter") || e.ctrlKey || e.metaKey || e.altKey) return;
        // Enter on a button is for the button.
        if ((k === "Enter" || k === "Space") && e.target instanceof HTMLButtonElement) return;
        e.preventDefault();
        if (e.type === "keyup") { held.delete(k); return pad(); }
        snd.wake();
        if (e.repeat) return;
        held.add(k);
        pad();
        if (g.mode === "talk") { if (k === "Enter" || k === "Space" || (h && [h.lp, h.rp, h.lk, h.rk, h.power].includes(k))) tapped(); return; }
        if (!h) return;
        if (k === h.up) g.press("jump");
        for (const what of ["lp", "rp", "lk", "rk", "power"] as const) if (k === h[what]) g.press(what);
      };
      const tapped = () => { g.tap(); snd.talk.cut(); };
      const drop = () => { held.clear(); pad(); };
      window.addEventListener("keydown", onKey);
      window.addEventListener("keyup", onKey);
      window.addEventListener("blur", drop);
      undo.push(() => { window.removeEventListener("keydown", onKey); window.removeEventListener("keyup", onKey); window.removeEventListener("blur", drop); });
    });

    return () => {
      clearTimeout(start);
      undo.reverse().forEach((f) => f());
      story.current = null;
      sound.current = null;
      setHud(null); setShout(null); setTitle(null); setBegan(false);
    };
  }, [save, attempt, rescue]);

  const wake = () => { sound.current?.wake(); goWide(); };
  const press = (what: Press) => { wake(); story.current?.press(what); };
  const guard = (on: boolean) => { const g = story.current; if (g) g.pad.block = on; };
  const talking = hud?.mode === "talk" && began;
  const playing = hud?.mode === "play" && began;

  return (
    <div className={`story__run ${keys ? "fight--keys" : ""}`} onPointerDown={wake}>
      <canvas key={attempt} ref={canvas} className="race__view" />
      <div ref={labels} className="race__labels" aria-hidden />
      {error && <div className="race__center z-30"><div className="sticker bg-[color:var(--yellow)] p-5 text-center font-bold">Your browser switched its 3D graphics off. Getting them back, this can take two minutes. Still stuck? Close the browser completely and open it again. <button type="button" className="btn mt-3 block w-full" onClick={() => location.reload()}>Try again</button><small className="mt-3 block opacity-60">{whatHappened()}</small></div></div>}

      <AnimatePresence>
        {!began && !error && (
          <motion.div key="card" className={`story__card story__card--${level.scene}`} initial={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.6 }}>
            <span>{save.level ? `Level ${save.level}` : "Our story begins"}</span>
            <motion.h2 className="font-display stroke-text" initial={{ scale: 1.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 180, damping: 18 }}>{level.title}</motion.h2>
            <p>{level.place}</p>
            <small>{slowDriver() ? "🐢 This browser is not using your graphics chip. Turn on graphics acceleration in its settings." : hud?.drawn ? "❤️".repeat(Math.min(save.lives, 9)) : "Everybody is getting into position…"}</small>
          </motion.div>
        )}
      </AnimatePresence>

      {hud && began && (
        <>
          {talking && <><i className="story__bar" /><i className="story__bar story__bar--low" /></>}
          {(playing || (hud.mode === "clear" && save.level > 0)) && !hud.special && <Top hud={hud} />}
          <div className="story__corner">
            {talking && <button type="button" className="story__skip" onClick={() => { sound.current?.talk.cut(); story.current?.skip(); }}>Skip ⏭</button>}
            <button type="button" className="race__small" aria-label={muted ? "Sound on" : "Sound off"} onClick={() => { sound.current?.wake(); onMute(); }}>{muted ? "🔇" : "🔊"}</button>
            <button type="button" className="race__small" aria-label="Leave the story" onClick={() => setLeaving(true)}>✕</button>
          </div>
          {talking && <button type="button" className="story__tap" aria-label="Next" onClick={() => { story.current?.tap(); sound.current?.talk.cut(); }} />}
          {talking && hud.line && <Says line={hud.line} keys={keys} />}

          <AnimatePresence>{title && <Banner key={title.id} title={title} />}</AnimatePresence>
          <AnimatePresence>
            {shout?.text && !title && !talking && (
              <motion.div key={shout.id} className={`fight__shout fight__shout--${shout.tone} story__shout`} initial={{ scale: 2.2, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.7, opacity: 0 }} transition={{ type: "spring", stiffness: 420, damping: 22 }}>
                <b className="font-display stroke-text">{shout.text}</b>
                {shout.small && <span>{shout.small}</span>}
              </motion.div>
            )}
          </AnimatePresence>
          {playing && !hud.special && hud.go !== 0 && <div className={`story__go ${hud.go < 0 ? "story__go--back" : ""}`}><b className="font-display stroke-text">{hud.go > 0 ? "GO ➜" : "⬅ GO"}</b>{hud.hint && <span>{hud.hint}</span>}</div>}
          {hud.live > 0 && !talking && <div className="story__stream"><Stream t={((hud.live - 1) % 12) + 1.3} /></div>}

          {playing && !hud.special && (
            <>
              {keys
                ? <div className="fight__keys" aria-hidden><span><kbd>A</kbd><kbd>D</kbd> walk</span><span><kbd>W</kbd> jump, climb</span><span><kbd>S</kbd> duck</span><span><kbd>Q</kbd> block</span></div>
                : <><Stick sideways={sideways} onPad={(x, y) => { const g = story.current; if (g) { g.pad.x = x; g.pad.y = y; } }} onJump={() => story.current?.press("jump")} />
                  <button type="button" className="story__shield" aria-label="Block" onPointerDown={() => guard(true)} onPointerUp={() => guard(false)} onPointerCancel={() => guard(false)} onPointerLeave={() => guard(false)}>🛡️</button></>}
              <Buttons ace={hud.ace} powered={hud.powered} next={hud.ripe ? "saddy" : undefined} onPress={press} />
            </>
          )}
        </>
      )}

      {leaving && (
        <div className="race__center z-20 bg-black/60 p-5">
          <div className="sticker flex w-full max-w-xs flex-col gap-3 bg-[color:var(--paper)] p-5">
            <span className="font-display text-center text-lg">And who will save Lilichka?</span>
            <small className="text-center font-bold">{save.level ? `You can come back to the start of level ${save.level}.` : "The cat will be very disappointed."}</small>
            <button type="button" className="btn btn--pink btn--block" onClick={onExit}>Leave</button>
            <button type="button" className="btn btn--lime btn--block" onClick={() => setLeaving(false)}>I will</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Lives, life, and how the biryani is coming along. */
function Top({ hud }: { hud: Hud }) {
  return (
    <div className="fight__top story__top">
      <div className="fight__side">
        <span className="fight__face" style={{ borderColor: "var(--yellow)" }}><Face look="saddy" mood={hud.mood} /></span>
        <div className="fight__bars">
          <div className="fight__life" role="meter" aria-label="Your life" aria-valuenow={Math.round(hud.hp)} aria-valuemin={0} aria-valuemax={100}>
            <i className="fight__ghost" style={{ width: `${hud.ghost}%` }} />
            <i style={{ width: `${hud.hp}%`, background: hud.hp < 28 ? "linear-gradient(#ff8a7a, #ff2a3a)" : "linear-gradient(#d8ff7a, #4fc92a)" }} />
          </div>
          <div className={`fight__xp ${hud.xp >= XP ? "fight__xp--full" : ""}`}><i style={{ width: `${Math.min(100, (hud.xp / XP) * 100)}%` }} /><b>XP</b></div>
          <div className="fight__name">
            <b aria-label={`${hud.lives} lives`}>❤️ {hud.lives}</b>
            <span aria-label={`${hud.plates} of ${PLATES} plates of biryani`}>🍛 {hud.plates}/{PLATES}</span>
            {hud.hot && <span>🌶️</span>}{hud.charm && <span>🧿</span>}
            {hud.run > 0 && <Combo look="saddy" n={hud.run} ripe={hud.ripe} />}
          </div>
        </div>
      </div>
      <div className="story__foes">
        {hud.bosses.map((b) => (
          <div key={b.id} className={`fight__side fight__side--right ${b.big ? "story__big" : ""}`}>
            <span className="fight__face" style={{ borderColor: "#ff4a3a" }}><Pic look={b.look} mood={b.mood} /></span>
            <div className="fight__bars">
              <div className="fight__life" role="meter" aria-label={`${b.name} life`} aria-valuenow={Math.round(b.hp)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${b.hp}%`, background: "linear-gradient(#ffb06a, #ff3a2a)" }} /></div>
              <div className="fight__name"><b>{b.big ? "TIME, BUT MORE" : b.name}</b></div>
            </div>
          </div>
        ))}
        {!hud.bosses.length && hud.left > 0 && <b className="story__left">{hud.left} left</b>}
      </div>
    </div>
  );
}

/** Lulu has one face, and it is enough. Soldiers are not supposed to have any. */
function Pic({ look, mood }: { look: string; mood: Mood }) {
  if (look === "soldier") return <span className="story__emoji">🪖</span>;
  if (look !== "lulu") return <Face look={look} mood={mood} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <span className="race__pic story__cat"><img src="/play/race/lulu.webp" alt="" /></span>;
}

function Says({ line, keys }: { line: Line; keys: boolean }) {
  const mine = line.look === "saddy";
  return (
    <motion.div key={line.key} className={`story__says ${mine ? "" : "story__says--right"}`} initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 380, damping: 28 }}>
      <span className="story__pic" style={{ borderColor: mine ? "var(--yellow)" : "var(--pink)" }}><Pic look={line.look} mood={line.mood} /></span>
      <div>
        <b>{line.name}</b>
        <motion.p key={line.id} dir="auto" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>{line.text}</motion.p>
      </div>
      <i>{keys ? "Enter" : "tap"} ▸</i>
    </motion.div>
  );
}
