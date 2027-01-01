"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { castOf } from "@/lib/play/race/cast";
import type { Mood } from "@/lib/play/race/moods";
import { DUR, FINISH, HEARTS, ITEMS, PLATES_FOR_TREAT, type ItemId } from "@/lib/play/race/sim";
import { early, makeRescue, whatHappened, slowDriver } from "../race/power";
import { clockOffset, realtimeClient, useKeys, type Realtime } from "../hooks";
import { Engine, SHOUTS, type Flight, type Parcel, type Plea, type Msg, type Note, type Quiz } from "../race/engine";
import { iconUrl } from "../race/icons";
import { Sound } from "../race/sound";
import { World } from "../race/world";
import { Confetti, colorOf } from "../ui";
import type { GameProps } from "./common";
import { Face } from "./Face";

/** What the HUD needs to know, copied out of the engine ten times a second. */
type Hud = {
  t: number;
  hearts: number;
  plates: number;
  items: ItemId[];
  shield: boolean;
  drink: number;
  trip: number;
  reverse: number;
  raita: number;
  boost: number;
  lead: number;
  /** How far whoever is on the screen has got. */
  d: number;
  place: number;
  out: boolean;
  justOut: boolean;
  watching: string | null;
  aim: string | null;
  quiz: Quiz | null;
  incoming: Flight[];
  near: string | null;
  plea: Plea | null;
  van: number | null;
  notes: Note[];
  field: { id: string; name: string; color: number; look: string; d: number; out: boolean; me: boolean; state: string; mood: Mood }[];
};

const ICONS = Object.fromEntries(Object.keys(ITEMS).map((k) => [k, iconUrl(k as ItemId)])) as Record<ItemId, string>;

function read(g: Engine): Hud {
  const m = g.me;
  const live = g.alive;
  return {
    t: g.t,
    hearts: m?.hearts ?? 0,
    plates: g.plates,
    items: g.items,
    shield: Boolean(m?.shield),
    drink: m?.drink ?? 0,
    trip: m?.trip ?? 0,
    reverse: m?.reverse ?? 0,
    raita: g.raita,
    boost: m?.boost ?? 0,
    lead: g.lead,
    d: g.focus.d,
    place: m ? 1 + live.filter((r) => r.d > m.d).length : 0,
    out: !m || m.out,
    justOut: Boolean(m?.out && g.t - m.outAt < 3.2),
    watching: (!m || m.out) && !g.winner ? g.focus.name : null,
    aim: g.aim?.id ?? null,
    quiz: g.quiz ? { ...g.quiz } : null,
    incoming: g.incoming,
    near: g.near?.name ?? null,
    plea: g.plea,
    van: g.van,
    notes: g.notes,
    field: g.runners.map((r) => ({
      id: r.id, name: r.name, color: r.color, look: r.look, d: r.d, out: r.out, me: r.me, mood: g.mood(r),
      state: r.saying ? r.saying.emoji : r.out ? "🚔" : r.quiz ? "❓" : r.drink > 0 ? "🍺" : r.trip > 0 ? "😵‍💫" : r.boost > 0 ? "🌶️" : r.stumble > 0 ? "💥" : "",
    })),
  };
}

export function RaceGame({ view, run, busy, isHost, realtime, onExit }: GameProps & { realtime: Realtime; onExit: () => void }) {
  const race = view.race!;
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const engine = useRef<Engine | null>(null);
  const sound = useRef<Sound | null>(null);
  const [hud, setHud] = useState<Hud | null>(null);
  const [error, setError] = useState(false);
  /** Goes up when the phone dropped the picture and it has to be made again. */
  const [attempt, setAttempt] = useState(0);
  const [rescue] = useState(() => makeRescue(() => { setError(false); setAttempt((n) => n + 1); }, () => setError(true)));
  useEffect(() => { rescue.start(); return rescue.stop; }, [rescue]);
  const [muted, setMuted] = useState(() => localStorage.getItem("play:race-muted") === "1");
  const [leaving, setLeaving] = useState(false);

  // The race is built once per round; these let it read today's props.
  const live = useRef({ race, run });
  useEffect(() => {
    live.current = { race, run };
  });
  const mute = useRef(muted);
  useEffect(() => {
    mute.current = muted;
    sound.current?.mute(muted);
    localStorage.setItem("play:race-muted", muted ? "1" : "0");
  }, [muted]);

  const roomId = view.room.id;
  const meId = view.meId;
  const round = race.round;

  useEffect(() => {
    let dead = false;
    let raf = 0;
    let undo: (() => void)[] = [];

    void (async () => {
      const offset = await clockOffset();
      if (dead || !canvas.current || !labels.current) return;
      const { race: r } = live.current;

      let joined = false;
      const sb = realtimeClient(realtime);
      const ch = sb?.channel(`race-${roomId}-${round}`, { config: { broadcast: { self: false, ack: false } } });
      const g = new Engine({
        racers: r.lanes, asks: r.asks, meId, seed: r.seed, startAt: r.startAt - offset, round, saveKey: `play:race:${roomId}:${round}`, outs: r.outs.map((o) => o.id),
        // Before the socket is up, send() would quietly go over HTTP instead.
        send: (m: Msg) => { if (joined) void ch?.send({ type: "broadcast", event: "m", payload: m }); },
        onOut: (dist) => {
          // Told again until the server's own list has me on it.
          const tell = () => {
            const now = live.current.race;
            if (dead || now.round !== round || now.phase !== "race" || now.outs.some((o) => o.id === meId)) return;
            void live.current.run("out", { round, dist });
            setTimeout(tell, 3500);
          };
          tell();
        },
        onMade: (dists) => {
          const tell = () => {
            const now = live.current.race;
            if (dead || now.round !== round || now.phase !== "race") return;
            void live.current.run("made", { round, dists });
            setTimeout(tell, 2500);
          };
          tell();
        },
        onMissing: (id, dist) => { if (joined) void live.current.run("missing", { round, playerId: id, dist: Math.round(dist) }); },
      });
      ch?.on("broadcast", { event: "m" }, ({ payload }) => g.receive(payload as Msg)).subscribe((s) => { joined = s === "SUBSCRIBED"; });
      undo.push(() => { if (ch) void sb?.removeChannel(ch); });

      let w: World;
      try {
        w = new World(canvas.current, labels.current, g);
      } catch (e) {
        console.error(e);
        rescue.failed(e);
        return;
      }
      undo.push(rescue.watch(canvas.current), () => w.dispose());
      const snd = new Sound(g);
      snd.muted = mute.current;
      undo.push(g.on((e) => snd.play(e)), () => snd.stop());
      engine.current = g;
      if (process.env.NODE_ENV === "development") Object.assign(window, { __race: g, __world: w, __sound: snd });
      sound.current = snd;
      snd.wake();
      g.sync(r.outs.map((o) => o.id), r.phase === "done" ? (r.order[0]?.id ?? null) : null);

      const onResize = () => w.resize();
      window.addEventListener("resize", onResize);
      undo.push(() => window.removeEventListener("resize", onResize));

      let last = performance.now();
      let told = 0;
      const loop = (now: number) => {
        raf = requestAnimationFrame(loop);
        if (early(now, last)) return;
        // After a slow load the first frame can be stamped before we began. Time must not run backwards.
        const dt = Math.max(0, Math.min(0.25, (now - last) / 1000));
        last = Math.max(last, now);
        // Small steps, so a slow phone cannot jump through a wall.
        const n = Math.max(1, Math.ceil(dt / 0.02));
        for (let i = 1; i <= n; i += 1) g.step(Date.now() - (dt * 1000 * (n - i)) / n, dt / n);
        w.frame(dt);
        snd.tick();
        if (now - told > 90) {
          told = now;
          setHud(read(g));
        }
      };
      raf = requestAnimationFrame(loop);
      undo.push(() => cancelAnimationFrame(raf));

      const onKey = (e: KeyboardEvent) => {
        snd.wake();
        const k = e.key.toLowerCase();
        if (g.quiz && !g.quiz.result) {
          if (k === "arrowleft" || k === "a" || k === "1") g.answer(0);
          if (k === "arrowright" || k === "d" || k === "2") g.answer(1);
          e.preventDefault();
          return;
        }
        if (k === "arrowleft" || k === "a") g.move(-1);
        else if (k === "arrowright" || k === "d") g.move(1);
        else if (k === "arrowup" || k === "w") g.jump();
        else if (k === "arrowdown" || k === "s") g.slide();
        else if (k === " ") g.tap();
        else if (k === "e" || k === "1") g.use(0);
        else if (k === "r" || k === "2") g.use(1);
        else if (k === "q") g.cycleAim();
        else if (k === "f") g.slap();
        else if (k >= "3" && k <= "6") g.shout(Number(k) - 3);
        else return;
        e.preventDefault();
      };
      window.addEventListener("keydown", onKey);
      undo.push(() => window.removeEventListener("keydown", onKey));
    })();

    const scroll = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      dead = true;
      document.body.style.overflow = scroll;
      undo.reverse().forEach((f) => f());
      undo = [];
      engine.current = null;
      sound.current = null;
      setHud(null);
    };
  }, [realtime, roomId, meId, round, attempt, rescue]);

  // The server's word on who is out, who won, and whether it can still hear me.
  const outs = race.outs.map((o) => o.id).join();
  const winnerId = race.phase === "done" ? (race.order[0]?.id ?? null) : null;
  useEffect(() => {
    engine.current?.sync(outs ? outs.split(",") : [], winnerId);
  }, [outs, winnerId, hud === null]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (race.asked && race.phase === "race") void live.current.run("here", { round });
  }, [race.asked, race.phase, round]);

  // One finger does everything: swipe to steer, jump and slide, tap to spin.
  const touch = useRef<{ x: number; y: number; at: number; used: boolean } | null>(null);
  const down = (e: React.PointerEvent) => {
    sound.current?.wake();
    touch.current = { x: e.clientX, y: e.clientY, at: performance.now(), used: false };
  };
  const drag = (e: React.PointerEvent) => {
    const t = touch.current;
    const g = engine.current;
    // One swipe, one move, however hard or far: the next one needs the finger off the glass.
    if (!t || t.used || !g) return;
    const dx = e.clientX - t.x;
    const dy = e.clientY - t.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 26) return;
    if (Math.abs(dx) > Math.abs(dy)) g.move(dx > 0 ? 1 : -1);
    else if (dy < 0) g.jump();
    else g.slide();
    t.used = true;
  };
  const up = () => {
    const t = touch.current;
    touch.current = null;
    const g = engine.current;
    if (!t || t.used || !g) return;
    if (g.me?.out || !g.me) g.watchNext();
    else g.tap();
  };

  const done = race.phase === "done";
  const name = (id: string) => race.lanes.find((l) => l.id === id);
  const winner = winnerId ? name(winnerId) : null;
  const iWon = winnerId === meId;

  const body = (
    <div className="race" onContextMenu={(e) => e.preventDefault()}>
      {/* A canvas that has been let go of cannot be drawn on again, so every race gets its own. */}
      <canvas key={`${round}.${attempt}`} ref={canvas} className="race__view" onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={() => { touch.current = null; }} />
      <div ref={labels} className="race__labels" aria-hidden />

      {error && (
        <div className="race__center">
          <div className="sticker bg-[color:var(--yellow)] p-5 text-center font-bold">Your browser switched its 3D graphics off. Getting them back, this can take two minutes. Still stuck? Close the browser completely and open it again. <button type="button" className="btn mt-3 block w-full" onClick={() => location.reload()}>Try again</button><small className="mt-3 block opacity-60">{whatHappened()}</small></div>
        </div>
      )}
      {!hud && !error && (
        <div className="race__center race__loading">
          <span className="font-display shimmer-text text-4xl">BİRYANİ RUN</span>
          <span className="text-sm font-bold opacity-80">Waking up Istanbul…</span>
        </div>
      )}

      {hud && (
        <>
          {!done && <Splats hud={hud} />}
          <div className="race__top">
            <Field hud={hud} onAim={(id) => { if (engine.current) engine.current.target = id; }} />
            <button type="button" className="race__small" aria-label={muted ? "Sound on" : "Sound off"} onClick={() => { sound.current?.wake(); setMuted((m) => !m); }}>{muted ? "🔇" : "🔊"}</button>
            <button type="button" className="race__small" aria-label="Leave the race" onClick={() => setLeaving(true)}>✕</button>
          </div>

          {!done && hud.t > 0 && <Road d={hud.d} />}

          {!hud.out && !done && (
            <>
              <div className="race__vitals">
                <span className="race__place font-display stroke-text">{hud.place}<small>{["st", "nd", "rd"][hud.place - 1] ?? "th"}</small></span>
                <span className="race__hearts" aria-label={`${hud.hearts} hearts`}>
                  {Array.from({ length: HEARTS }, (_, i) => <span key={i} className={i < hud.hearts ? "" : "race__lost"}>❤️</span>)}
                </span>
                <span className="race__plates"><i style={{ width: `${(hud.plates / PLATES_FOR_TREAT) * 100}%` }} /><b>🍛 {hud.plates}/{PLATES_FOR_TREAT}</b></span>
              </div>
              <Danger lead={hud.lead} on={hud.t > 0 && !hud.quiz} />
            </>
          )}

          <Countdown t={hud.t} />

          <div className="race__notes" aria-live="polite">
            <AnimatePresence>
              {!hud.quiz && !done && !hud.plea && latest(hud.notes).map((n) => (
                <motion.div key={n.id} initial={{ x: 30, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.1 } }} className={`race__note race__note--${n.tone}`}>{n.text}</motion.div>
              ))}
            </AnimatePresence>
          </div>

          {!hud.out && !done && !hud.quiz && (
            <>
              <AnimatePresence>
                {hud.incoming.slice(0, 1).map((f) => (
                  <motion.div key={f.id} initial={{ scale: 0, rotate: -20 }} animate={{ scale: [1, 1.15, 1], rotate: 0 }} exit={{ scale: 0 }} className="race__incoming">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={ICONS[f.item]} alt="" />
                    <span>{ITEMS[f.item].dodge ? "DODGE!" : "INCOMING!"}</span>
                  </motion.div>
                ))}
              </AnimatePresence>
              {hud.drink > 0 && (
                <div className="race__drink pointer-events-none">
                  <span className="font-display stroke-text text-4xl text-[color:var(--yellow)]">TAP TO CHUG!</span>
                  <span className="race__glass"><i style={{ height: `${Math.min(100, (hud.drink / DUR.drink) * 100)}%` }} /></span>
                </div>
              )}
              {hud.reverse > 0 && <div className="race__state">🔄 ELAICHI! LEFT IS RIGHT</div>}
              <Near who={hud.near} onSlap={() => { sound.current?.wake(); engine.current?.slap(); }} />
              <Hands hud={hud} onUse={(i) => { sound.current?.wake(); engine.current?.use(i); }} onAim={() => engine.current?.cycleAim()} />
            </>
          )}

          {!done && !hud.quiz && hud.t > 0 && <Shouts onShout={(n) => { sound.current?.wake(); engine.current?.shout(n); }} />}
          <AnimatePresence>{!done && hud.plea && <Whisper key={hud.plea.id} plea={hud.plea} onPick={(n) => engine.current?.whisper(n)} />}</AnimatePresence>

          {hud.quiz && <Trivia quiz={hud.quiz} t={hud.t} onPick={(i) => engine.current?.answer(i)} />}

          {hud.out && !done && !hud.justOut && hud.watching && (
            <div className="race__watch pointer-events-none">
              <span className="chip" style={{ background: "var(--coral)" }}>🚔 You&apos;re under arrest</span>
              <span className="font-bold">Watching {hud.watching}. Tap for the next one.</span>
              {hud.van !== null && <Van wait={hud.van} who={hud.watching} onSend={(g) => engine.current?.parcel(g)} />}
            </div>
          )}
          {hud.out && hud.justOut && !done && (
            <div className="race__center pointer-events-none">
              <motion.span initial={{ scale: 4, opacity: 0, rotate: -30 }} animate={{ scale: 1, opacity: 1, rotate: -12 }} transition={{ type: "spring", stiffness: 320, damping: 18 }} className="race__stamp font-display">ARRESTED</motion.span>
            </div>
          )}
        </>
      )}

      {done && hud && (
        <motion.div className="race__end" initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.7 }}>
          <Confetti fire={`${round}`} count={110} />
          <h2 className="font-display stroke-text text-center text-4xl text-[color:var(--yellow)]">{race.order[0]?.how === "made" ? (iWon ? "THE BIRYANI IS YOURS!" : `${winner?.name ?? "Somebody"} GOT THE BIRYANI!`) : iWon ? "YOU SURVIVED!" : `${winner?.name ?? "Nobody"} WINS!`}</h2>
          <p className="text-center text-sm font-bold opacity-90">{winner?.lines?.win ? winner.lines.win : winner ? race.order[0]?.how === "made" ? `${castOf(winner.look).name} ran all 4 km and got there first.` : `Everybody else got arrested. ${castOf(winner.look).name} is the last one on the street.` : "Everyone went home."}</p>
          <ol className="race__order">
            {race.order.map((o, i) => {
              const l = name(o.id);
              const p = view.players.find((x) => x.id === o.id);
              if (!l) return null;
              return (
                <li key={o.id} style={{ borderColor: colorOf(l.color) }}>
                  <b className="font-display">{i + 1}</b>
                  <span className="flex-1 truncate">{l.name}</span>
                  <span className="text-xs opacity-80">{o.how === "made" ? "🍛 reached the biryani" : o.how === "short" ? `${(FINISH - o.dist).toLocaleString("en")} m short` : i === 0 ? "last one standing" : `🚔 arrested at ${o.dist} m`}</span>
                  {p && p.score > 0 && <span className="text-xs font-black">🏆 {p.score}</span>}
                </li>
              );
            })}
          </ol>
          {isHost ? (
            <div className="flex gap-2">
              <button type="button" disabled={busy} className="btn btn--lime flex-1" onClick={() => void run("again")}>🔁 Again</button>
              <button type="button" disabled={busy} className="btn btn--cyan flex-1" onClick={() => void run("lobby")}>🧑‍🎤 Characters</button>
            </div>
          ) : (
            <p className="text-center text-sm font-bold opacity-80">Waiting for the host to go again.</p>
          )}
        </motion.div>
      )}

      {leaving && (
        <div className="race__center z-20 bg-black/60 p-5">
          <div className="sticker flex w-full max-w-xs flex-col gap-3 bg-[color:var(--paper)] p-5">
            <span className="font-display text-center text-lg">Leave the race?</span>
            <button type="button" className="btn btn--pink btn--block" onClick={onExit}>Leave</button>
            <button type="button" className="btn btn--lime btn--block" onClick={() => setLeaving(false)}>Keep running</button>
          </div>
        </div>
      )}
    </div>
  );
  // Outside the page's own sliding panels, which would trap a fixed box.
  return createPortal(body, document.body);
}

/** How much of the way is done, and what is at the end of it. */
function Road({ d }: { d: number }) {
  const left = Math.max(0, FINISH - d);
  const say = left >= 1000 ? `${(left / 1000).toFixed(1)} km` : `${Math.ceil(left / 10) * 10} m`;
  return (
    <div className="race__road" role="progressbar" aria-label={`${say} to the biryani`} aria-valuemin={0} aria-valuemax={FINISH} aria-valuenow={Math.round(Math.min(d, FINISH))}>
      <span><i style={{ width: `${Math.min(100, (d / FINISH) * 100)}%` }} /></span><b>{left > 0 ? `${say} to 🍛` : "🍛 You made it!"}</b>
    </div>
  );
}

/** One thing about you and one about the others, the newest of each. The road is for running on. */
const latest = (notes: Note[]) => [notes.findLast((n) => n.tone !== "info"), notes.findLast((n) => n.tone === "info")].filter((n) => n !== undefined);

/** The whole race on one line: a face for everybody, the leader at the right. Tap one to aim. */
function Field({ hud, onAim }: { hud: Hud; onAim: (id: string) => void }) {
  const live = hud.field.filter((f) => !f.out).sort((a, b) => b.d - a.d);
  const gone = hud.field.filter((f) => f.out);
  const top = live[0]?.d ?? 0;
  const span = Math.max(45, top - (live.at(-1)?.d ?? 0));
  const gap = Math.min(10.5, 100 / Math.max(1, hud.field.length - 1));
  // Where they are, but never so close that one face hides another.
  const floor = gone.length * gap * 0.6;
  const at = live.map((f) => floor + (1 - (top - f.d) / span) * (100 - floor));
  for (let i = 1; i < at.length; i += 1) at[i] = Math.min(at[i], at[i - 1] - gap);
  for (let i = at.length - 1, low = floor; i >= 0; i -= 1, low += gap) at[i] = Math.max(at[i], Math.min(low, 100));
  const spots = [...gone.map((f, i) => ({ f, x: i * gap * 0.6 })), ...live.map((f, i) => ({ f, x: at[i] }))];
  // One order in the page whatever the places, so each face slides rather than jumps.
  spots.sort((a, b) => a.f.id.localeCompare(b.f.id));
  return (
    <div className="race__field">
      <div className="race__line">
        {spots.map(({ f, x }) => (
          <button
            key={f.id}
            type="button"
            disabled={f.me || f.out || hud.out}
            onClick={() => onAim(f.id)}
            aria-label={f.me ? "You" : `Aim at ${f.name}`}
            className={`race__face ${f.me ? "race__face--me" : ""} ${f.out ? "race__face--out" : ""} ${hud.aim === f.id && hud.items.length ? "race__face--aim" : ""}`}
            style={{ left: `${x.toFixed(1)}%`, borderColor: f.me ? undefined : colorOf(f.color), }}
          >
            <Face look={f.look} mood={f.mood} />
            {f.state && <i>{f.state}</i>}
          </button>
        ))}
      </div>
    </div>
  );
}

function Danger({ lead, on }: { lead: number; on: boolean }) {
  if (!on || lead > 3.4) return null;
  const close = 1 - Math.min(1, lead / 3.4);
  return (
    <div className="race__danger" style={{ transform: `translateX(-50%) scale(${1 + close * 0.35})` }}>
      <span>👮🔦</span>
      <b>{lead < 1.2 ? "RIGHT BEHIND YOU!" : `${lead.toFixed(1)}s behind you`}</b>
    </div>
  );
}

function Countdown({ t }: { t: number }) {
  const keys = useKeys();
  if (t > 1.1) return null;
  const n = Math.ceil(-t);
  const text = t >= 0 ? "KOŞ!" : n <= 3 ? String(n) : "";
  return (
    <div className="race__center pointer-events-none">
      {text ? (
        <motion.span key={text} initial={{ scale: 2.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 420, damping: 18 }} className="font-display race__count stroke-text">{text}</motion.span>
      ) : (
        <div className="race__how">
          <b className="font-display text-xl text-[color:var(--yellow)]">First to the biryani wins! 🍛</b>
          <span>It is 4 km away. The bekçi 👮 is right behind you.</span>
          <span>Lose 3 hearts or get caught, and he asks you a question. Wrong answer: you&apos;re out.</span>
          {slowDriver() && <span>🐢 This browser is not using your graphics chip, so everything looks blocky. In its settings, search for &quot;graphics acceleration&quot; and turn it on.</span>}
          {keys ? (
            <>
              <span>⌨️ A D or arrows change track, or shove whoever is there</span>
              <span>W jump &nbsp; S slide &nbsp; Space spin</span>
              <span>E and R throw what you have &nbsp; Q changes your target</span>
              <span>F slaps whoever is next to you &nbsp; 3 to 6 shout</span>
            </>
          ) : (
            <>
              <span>👈 👉 swipe to change track, or into someone to shove them</span>
              <span>👆 jump &nbsp; 👇 slide</span>
              <span>Tap to spin: smashes crates, bats bottles away</span>
              <span>👋 Get close to slap someone and take their things</span>
            </>
          )}
          <span className="race__kinds">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <span><img src={ICONS.beer} alt="" />throw it</span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <span><img src={ICONS.nazar} alt="" />good</span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <span><img src={ICONS.pickle} alt="" />bad</span>
          </span>
        </div>
      )}
    </div>
  );
}

/** Two pockets, and who it is going to. */
function Hands({ hud, onUse, onAim }: { hud: Hud; onUse: (i: number) => void; onAim: () => void }) {
  const aim = hud.field.find((f) => f.id === hud.aim);
  const keys = useKeys();
  return (
    <div className="race__hands">
      {hud.items.length > 0 && aim && (
        <button type="button" className="race__aim" onClick={onAim} style={{ background: colorOf(aim.color) }}>🎯 {aim.name}</button>
      )}
      <div className="flex gap-3">
        {[1, 0].map((i) => {
          const it = hud.items[i];
          return (
            <button key={i} type="button" disabled={!it} onPointerDown={() => it && onUse(i)} className={`race__item ${it ? "race__item--full" : ""}`} aria-label={it ? `Throw ${ITEMS[it].name}` : "Empty hand"}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {it && <img src={ICONS[it]} alt="" />}
              {keys && it && <kbd>{i ? "R" : "E"}</kbd>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Four things to shout, for everybody, arrested or not. */
function Shouts({ onShout }: { onShout: (n: number) => void }) {
  return (
    <div className="race__shouts">
      {SHOUTS.map(([emoji, text], n) => <button key={emoji} type="button" aria-label={text} onPointerDown={() => onShout(n)}>{emoji}</button>)}
    </div>
  );
}

/** Only there while somebody is within reach. */
function Near({ who, onSlap }: { who: string | null; onSlap: () => void }) {
  const keys = useKeys();
  if (!who) return null;
  return <button type="button" className="race__slap" aria-label={`Slap ${who}`} onPointerDown={onSlap}><span>👋</span><b>{who}</b>{keys && <kbd>F</kbd>}</button>;
}

/** A friend is being asked something. Help them, or do not. */
function Whisper({ plea, onPick }: { plea: Plea; onPick: (n: 0 | 1) => void }) {
  return (
    <motion.div className="race__whisper" initial={{ y: -40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -40, opacity: 0 }}>
      <span><b>🤫 {plea.name} is caught!</b> {plea.q}</span>
      <div>{plea.o.map((o, n) => <button key={n} type="button" onPointerDown={() => onPick(n as 0 | 1)}>{o}</button>)}</div>
      <small>Whisper one. It can be a lie.</small>
    </motion.div>
  );
}

/** What the arrested can still do to the ones who are not. */
function Van({ wait, who, onSend }: { wait: number; who: string; onSend: (g: Parcel) => void }) {
  return (
    <div className="race__van">
      {wait > 0 ? <span>Next parcel in {Math.ceil(wait)}</span> : (
        <>
          <button type="button" className="btn btn--lime" onClick={() => onSend("chili")}>🌶️ Help {who}</button>
          <button type="button" className="btn btn--pink" onClick={() => onSend("soap")}>🧼 Soap {who}</button>
        </>
      )}
    </div>
  );
}

function Trivia({ quiz, t, onPick }: { quiz: Quiz; t: number; onPick: (i: 0 | 1) => void }) {
  const left = Math.max(0, Math.min(1, (quiz.until - t) / quiz.think));
  return (
    <motion.div className="race__quiz" initial={{ y: 260 }} animate={{ y: 0 }} transition={{ type: "spring", stiffness: 260, damping: 24 }}>
      <div className="race__quiztop">
        <span className="font-display">👮 DUR! Papers, or an answer.</span>
        <span className="font-display">{quiz.result ? "" : Math.ceil(left * quiz.think)}</span>
      </div>
      <div className="race__time"><i style={{ width: `${left * 100}%`, background: left < 0.35 ? "var(--coral)" : "var(--lime)" }} /></div>
      <p className="race__question">{quiz.question}</p>
      {quiz.tips.length > 0 && !quiz.result && (
        <p className="race__tips">{quiz.tips.map((q) => <span key={q.name}>🤫 {q.name}: <b>&ldquo;{quiz.options[q.n]}&rdquo;</b></span>)}</p>
      )}
      <div className="grid grid-cols-2 gap-3">
        {quiz.options.map((o, i) => {
          const right = quiz.result && i === quiz.right;
          const wrong = quiz.result && quiz.picked === i && i !== quiz.right;
          return (
            <button key={o} type="button" disabled={Boolean(quiz.result)} onClick={() => onPick(i as 0 | 1)} className="btn race__option" style={{ background: right ? "var(--lime)" : wrong ? "var(--coral)" : i ? "var(--cyan)" : "var(--yellow)", filter: "none" }}>{o}</button>
          );
        })}
      </div>
      {quiz.result && <p className="font-display text-center text-lg">{quiz.result === "right" ? "Fine. Go. GO!" : quiz.picked === null ? "Too slow. You're coming with me." : "Wrong. You're coming with me."}</p>}
    </motion.div>
  );
}

const DROPS = Array.from({ length: 13 }, (_, i) => {
  const a = (k: number) => { const x = Math.sin(i * 91.7 + k * 37.1) * 9871.3; return x - Math.floor(x); };
  return { x: 4 + a(1) * 92, y: 6 + a(2) * 78, r: 9 + a(3) * 15, spin: a(4) * 360 };
});

/** What a face full of raita, or a pint, does to the view. */
function Splats({ hud }: { hud: Hud }) {
  return (
    <>
      {hud.raita > 0 && (
        <div className="race__splats" style={{ opacity: Math.min(1, hud.raita / 1.2) }} aria-hidden>
          {DROPS.map((d, i) => (
            <svg key={i} viewBox="-60 -60 120 160" style={{ left: `${d.x}%`, top: `${d.y}%`, width: `${d.r * 2}vmin`, transform: "translate(-50%,-50%)" }}>
              <g transform={`rotate(${d.spin})`}><path d="M0-42C14-58 24-34 38-32c22 2 12 24 14 36 2 16-14 18-20 32-8 14-24 4-34 6-14 2-26 4-32-12-6-12-20-16-14-32 4-12-2-30 14-32 12-2 20 6 34-8z" fill="#fffef8" /><circle cx="46" cy="-44" r="7" fill="#fffef8" /><circle cx="-52" cy="38" r="9" fill="#fffef8" /></g>
              <rect x="-7" y="20" width="13" height={40 + (i % 4) * 11} rx="6.5" fill="#fffef8" />
              <circle cx="-14" cy="-8" r="5" fill="#7cc84c" /><circle cx="14" cy="10" r="4" fill="#d8583f" />
            </svg>
          ))}
        </div>
      )}
      {hud.drink > 0 && <div className="race__foam" aria-hidden />}
    </>
  );
}
