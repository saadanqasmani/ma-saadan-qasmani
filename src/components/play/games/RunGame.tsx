"use client";

import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ASK_MS, ITEMS, ITEM_KINDS, SLOT_MS, type ItemGroup } from "@/lib/play/run";
import type { RoomView } from "@/lib/play/types";
import { realtimeClient, type Realtime } from "../hooks";
import { GROUP_COLOR, iconUrl, type IconName } from "../run/icons";
import type { Engine, Hud, Msg } from "../run/engine";
import type { Sound } from "../run/sound";
import { Avatar, Confetti, colorOf } from "../ui";
import { WinnerActions, playerMap, type GameProps } from "./common";

/*
 * Don't Get Cooked on one phone: the canvas, the buttons over it, and the wires.
 *
 * Runners talk to each other over a broadcast channel. The server hears from
 * each phone every few seconds, and is told once when it is cooked.
 */

type Props = GameProps & {
  act: (op: string, data?: Record<string, unknown>) => Promise<{ view?: RoomView } | undefined>;
  realtime: Realtime;
  onLeave: () => void;
};

const BEAT_MS = 4000;
/** 3D code is only fetched once somebody opens this room. */
const loadEngine = () => Promise.all([import("../run/engine"), import("../run/sound")]);

function Icon({ name, size = 32, className }: { name: IconName; size?: number; className?: string }) {
  // A data URI drawn in code: nothing for the image optimiser to do.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={iconUrl(name)} alt="" width={size} height={size} className={className} draggable={false} />;
}

const METRES_KEY = "play:run-metres";

/** How far this phone had run in this very race before the page was reloaded. */
function savedMetres(race: { seed: number }): number {
  const [seed, metres] = (sessionStorage.getItem(METRES_KEY) ?? "").split(":").map(Number);
  return seed === race.seed && Number.isFinite(metres) ? metres : 0;
}

const ordinal = (n: number) => `${n}${["th", "st", "nd", "rd"][n] ?? "th"}`;

export function RunGame({ view, run, act, busy, isHost, realtime, onLeave }: Props) {
  const race = view.run!;
  const mount = useRef<HTMLDivElement>(null);
  const engine = useRef<Engine | null>(null);
  const sound = useRef<Sound | null>(null);
  const send = useRef<(m: Msg) => void>(() => undefined);
  const early = useRef<Msg[]>([]);
  const [hud, setHud] = useState<Hud | null>(null);
  const [failed, setFailed] = useState(false);
  const [linked, setLinked] = useState(false);
  const [muted, setMuted] = useState(() => localStorage.getItem("play:run-mute") === "1");
  const [menu, setMenu] = useState(false);
  const [podium, setPodium] = useState(false);
  const who = useMemo(() => playerMap(view), [view]);

  // The race as it was when this screen opened. A new race is a new screen.
  const clock = useRef({ offset: 0, startAt: race.startAt });
  const [first] = useState(() => ({
    race,
    me: view.meId,
    room: view.room.id,
    racers: view.players.filter((p) => p.id in race.lanes).map((p) => ({ id: p.id, name: race.tags[p.id] ?? p.name, lines: race.lines[p.id], color: colorOf(p.color), lane: race.lanes[p.id] })),
    offset: race.now - Date.now(),
    metres: Math.max(race.metres, savedMetres(race)),
  }));
  const calls = useRef({ act });
  useEffect(() => {
    calls.current = { act };
  }, [act]);

  useEffect(() => {
    let alive = true;
    clock.current.offset = first.offset;
    let bestTrip = Infinity;
    const id = first.race.race;

    const beat = async () => {
      const t0 = Date.now();
      try {
        const res = await calls.current.act("beat", { race: id, metres: engine.current?.metres ?? first.metres });
        const t1 = Date.now();
        // The quickest answer is the one that says most about the server's clock.
        if (res?.view?.run && t1 - t0 < bestTrip) {
          bestTrip = t1 - t0;
          clock.current.offset = res.view.run.now - (t0 + t1) / 2;
        }
      } catch {
        // The next one will do.
      }
    };
    const tellOut = async (metres: number) => {
      for (let i = 0; alive && i < 12; i += 1) {
        try {
          await calls.current.act("out", { race: id, metres });
          return;
        } catch {
          await new Promise((r) => setTimeout(r, 700 + i * 400));
        }
      }
    };
    void beat().then(() => alive && void beat());
    const timer = setInterval(() => void beat(), BEAT_MS);
    const save = () => engine.current && sessionStorage.setItem(METRES_KEY, `${first.race.seed}:${engine.current.metres}`);
    window.addEventListener("pagehide", save);

    void loadEngine()
      .then(([{ Engine: E }, { Sound: S }]) => {
        if (!alive || !mount.current) return;
        const snd = new S();
        sound.current = snd;
        snd.start();
        engine.current = new E({
          mount: mount.current,
          seed: first.race.seed,
          startAt: clock.current.startAt,
          metres: first.metres,
          now: () => Date.now() + clock.current.offset,
          me: first.me,
          racers: first.racers,
          gone: first.race.out.map((o) => o.id),
          sound: snd,
          send: (m) => send.current(m),
          onHud: setHud,
          onOut: (m) => void tellOut(m),
        });
        for (const m of early.current.splice(0)) engine.current.receive(m);
      })
      .catch((e) => {
        console.error("run", e);
        if (alive) setFailed(true);
      });

    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("pagehide", save);
      engine.current?.dispose();
      engine.current = null;
      sound.current?.stop();
      sound.current = null;
    };
  }, [first]);

  useEffect(() => {
    const sb = realtimeClient(realtime);
    if (!sb || first.racers.length < 2) return;
    const ch = sb.channel(`run-${first.room}-${first.race.race}`, { config: { broadcast: { self: false, ack: false } } });
    ch.on("broadcast", { event: "m" }, ({ payload }) => {
      const m = payload as Msg;
      if (engine.current) engine.current.receive(m);
      else if (m.e !== "s") early.current.push(m);
    });
    let open = false;
    ch.subscribe((status) => {
      open = status === "SUBSCRIBED";
      setLinked(open);
    });
    send.current = (m) => {
      if (open) void ch.send({ type: "broadcast", event: "m", payload: m });
    };
    return () => {
      send.current = () => undefined;
      void sb.removeChannel(ch);
    };
  }, [realtime, first]);

  // The server's word on who is out and who won. `hud` is here because the
  // answer can arrive before the street has finished loading.
  const loaded = hud !== null;
  useEffect(() => {
    engine.current?.setGone(race.out.map((o) => o.id));
  }, [race.out, loaded]);
  useEffect(() => {
    clock.current.startAt = race.startAt;
    engine.current?.setStart(race.startAt);
  }, [race.startAt, loaded]);
  const { quiz } = race;
  const points = quiz?.points[view.meId] ?? 0;
  const perfect = quiz !== null && quiz.questions.length > 2 && points === quiz.questions.length;
  useEffect(() => {
    if (quiz) engine.current?.setBonus(points, perfect);
  }, [quiz, points, perfect, loaded]);
  const serverNow = useCallback(() => Date.now() + clock.current.offset, []);
  const done = race.phase === "done";
  useEffect(() => {
    if (!done) return;
    engine.current?.setWinner(race.winnerId);
    const t = setTimeout(() => setPodium(true), race.winnerId ? 3200 : 2400);
    return () => clearTimeout(t);
  }, [done, race.winnerId, loaded]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const en = engine.current;
      if (!en) return;
      sound.current?.unlock();
      const k = e.key.toLowerCase();
      if (["arrowleft", "arrowright", "arrowup", "arrowdown", " "].includes(k)) e.preventDefault();
      if (k === "shift" || k === " ") en.setTurbo(true);
      if (e.repeat) return;
      if (k === "arrowleft" || k === "a") en.steer(-1);
      if (k === "arrowright" || k === "d") en.steer(1);
      if (k === "arrowup" || k === "w") en.jump();
      if (k === "arrowdown" || k === "s") en.duck();
      const n = Number(k);
      const rivals = first.racers.filter((r) => r.id !== first.me);
      if (n >= 1 && rivals[n - 1]) en.throwAt(rivals[n - 1].lane);
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === "Shift" || e.key === " ") engine.current?.setTurbo(false);
    };
    const drop = () => engine.current?.setTurbo(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", drop);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", drop);
    };
  }, [first]);

  // Keep the screen on, and the page behind still, for as long as the race runs.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let alive = true;
    const hold = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock
        ?.request("screen")
        .then((l) => {
          if (alive) lock = l;
          else void l.release();
        })
        .catch(() => undefined);
    };
    hold();
    document.addEventListener("visibilitychange", hold);
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => {
      alive = false;
      void lock?.release().catch(() => undefined);
      document.removeEventListener("visibilitychange", hold);
      document.body.style.overflow = overflow;
    };
  }, []);

  /* One swipe, one move, however hard or far. It counts as soon as it is long enough; the next one needs the finger off the glass. */
  const swipe = useRef<{ id: number; x: number; y: number } | null>(null);
  const onDown = (e: React.PointerEvent) => {
    sound.current?.unlock();
    swipe.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const onMove = (e: React.PointerEvent) => {
    const s = swipe.current;
    if (!s || s.id !== e.pointerId || !engine.current) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 26) return;
    if (Math.abs(dx) > Math.abs(dy)) engine.current.steer(dx > 0 ? 1 : -1);
    else if (dy < 0) engine.current.jump();
    else engine.current.duck();
    swipe.current = null;
  };

  const turbo = useCallback((on: boolean) => {
    if (on) sound.current?.unlock();
    engine.current?.setTurbo(on);
  }, []);

  const rivals = first.racers.filter((r) => r.id !== first.me);
  const count = hud ? Math.ceil(-hud.t) : null;
  const danger = hud && !hud.out && !hud.won && hud.t > 0 ? Math.max(0, Math.min(1, 1 - hud.gap / 26)) : 0;
  const place = race.out.find((o) => o.id === view.meId)?.place;

  return createPortal(
    <div className="run" onContextMenu={(e) => e.preventDefault()}>
      <div ref={mount} className="run-stage" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={() => (swipe.current = null)} onPointerCancel={() => (swipe.current = null)} />
      <div className="run-danger" style={{ opacity: danger * 0.95 }} aria-hidden />
      {hud?.turboOn && <div className="run-lines" aria-hidden />}

      {failed ? (
        <div className="run-centre">
          <p className="sticker bg-[color:var(--yellow)] p-5 text-center font-black">This browser can&apos;t draw the street. Try another one, or update it.</p>
        </div>
      ) : !hud ? (
        <div className="run-centre run-loading">
          <Icon name="pot" size={96} className="run-roll" />
          <span className="font-display text-xl">Building Istanbul…</span>
        </div>
      ) : null}

      {hud && (
        <div className="run-hud">
          <header className="run-top">
            {rivals.length > 0 ? (
              <div className="run-place">
                <b>{hud.out ? (place ? ordinal(place) : "OUT") : ordinal(hud.place)}</b>
                <span>{Math.round(hud.dist)} m</span>
              </div>
            ) : (
              <div className="run-place">
                <b>{Math.round(hud.dist)}</b>
                <span>metres</span>
              </div>
            )}
            <Strip hud={hud} racers={first.racers} me={first.me} />
            <button
              type="button"
              className="run-round"
              aria-label={muted ? "Sound on" : "Sound off"}
              onClick={() => {
                sound.current?.unlock();
                sound.current?.setMuted(!muted);
                setMuted(!muted);
              }}
            >
              {muted ? "🔇" : "🔊"}
            </button>
            <button type="button" className="run-round" aria-label="Menu" onClick={() => setMenu(true)}>
              ✕
            </button>
          </header>

          {hud.t > 0 && !hud.out && !hud.won && (
            <div className={`run-gap ${hud.gap < 14 ? "run-gap--hot" : ""}`}>
              <Icon name="pot" size={24} /> {Math.max(0, Math.round(hud.gap))} m behind you
            </div>
          )}
          {!linked && rivals.length > 0 && hud.t > 2 && !done && <div className="run-gap">Reconnecting to the others…</div>}

          <div className="run-feed" aria-live="polite">
            <AnimatePresence>
              {hud.feed.map((f) => (
                <motion.div key={f.id} layout initial={{ x: -60, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ opacity: 0, scale: 0.8 }} className="run-note">
                  {f.icon && <Icon name={f.icon} size={22} />} {f.text}
                </motion.div>
              ))}
            </AnimatePresence>
          </div>

          {hud.racers.filter((r) => r.side !== 0).map((r) => {
            const p = first.racers.find((x) => x.id === r.id)!;
            const by = Math.round(r.dist - hud.dist);
            const slot = Math.min(1, Math.abs(r.lane - first.racers.find((x) => x.id === first.me)!.lane) - 1);
            return (
              <div key={r.id} className={`run-side ${r.side < 0 ? "run-side--l" : "run-side--r"}`} style={{ background: p.color, top: `${50 + slot * 7}%` }}>
                {r.side < 0 && "◀ "}
                {p.name} {by > 0 ? `+${by}` : by}
                {r.side > 0 && " ▶"}
              </div>
            );
          })}

          <AnimatePresence>
            {hud.incoming && (
              <motion.div key="incoming" className="run-incoming" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0 }}>
                <Icon name={hud.incoming.kind} size={44} />
                <span>
                  <b>DODGE!</b>
                  {hud.incoming.from} sent a {ITEMS[hud.incoming.kind].name.toLowerCase()}
                </span>
              </motion.div>
            )}
          </AnimatePresence>

          {hud.status && (
            <div className="run-status">
              {hud.status.kind !== "crash" && <Icon name={hud.status.kind} size={40} />}
              <div>
                <b>{STATUS[hud.status.kind]}</b>
                <i>
                  <i style={{ transform: `scaleX(${Math.max(0, hud.status.left / hud.status.of)})` }} />
                </i>
              </div>
            </div>
          )}

          {count !== null && count > 0 && count <= (quiz ? 5 : 99) && (
            <div className="run-count">
              {count > 3 ? (
                <div className="run-how">
                  <span className="font-display">Get ready</span>
                  <span>Swipe ← → to dodge</span>
                  <span>↑ jump low things</span>
                  <span>↓ slide under high things</span>
                  <span>Don&apos;t let the pot catch you</span>
                </div>
              ) : (
                <motion.b key={count} initial={{ scale: 2.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
                  {count}
                </motion.b>
              )}
            </div>
          )}
          {hud.t > 0 && hud.t < 0.9 && (
            <div className="run-count">
              <motion.b key="go" initial={{ scale: 0.4 }} animate={{ scale: 1.2 }}>
                RUN!
              </motion.b>
            </div>
          )}

          {hud.out && !podium && (
            <div className="run-out">
              <span className="font-display">You got cooked</span>
              {hud.watching && !done && <span>Watching {hud.watching}</span>}
            </div>
          )}
          {hud.won && !podium && (
            <div className="run-out run-out--won">
              <span className="font-display">Last one standing!</span>
            </div>
          )}

          {!hud.out && !hud.won && hud.t > -3 && (
            <footer className="run-bottom">
              <div className="run-hand">
                <div className="run-slots" aria-label="Your power-ups">
                  {[0, 1].map((i) => (
                    <span key={i} className={`run-slot ${i ? "run-slot--next" : ""} ${hud.items[i] ? "run-slot--full" : ""}`}>
                      {hud.items[i] ? <Icon name={hud.items[i]} size={i ? 26 : 46} /> : null}
                    </span>
                  ))}
                </div>
                {rivals.length > 0 && (
                  <div className={`run-targets ${hud.items.length ? "run-targets--live" : ""}`}>
                    {rivals.map((r) => {
                      const live = hud.racers.find((x) => x.id === r.id);
                      return (
                        <button
                          key={r.id}
                          type="button"
                          disabled={!hud.items.length || live?.out}
                          style={{ background: r.color }}
                          aria-label={`Throw at ${r.name}`}
                          onPointerDown={() => {
                            sound.current?.unlock();
                            engine.current?.throwAt(r.lane);
                          }}
                        >
                          <b>{live?.out ? "☠" : r.name.slice(0, 1).toUpperCase()}</b>
                          <span>{r.name}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              <button
                type="button"
                className={`run-turbo ${hud.turboOn ? "run-turbo--on" : ""}`}
                style={{ "--full": `${hud.turbo * 3.6}deg` } as React.CSSProperties}
                aria-label="Hold for turbo"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  turbo(true);
                }}
                onPointerUp={() => turbo(false)}
                onPointerCancel={() => turbo(false)}
              >
                <Icon name="turbo" size={40} />
                <span>HOLD</span>
              </button>
            </footer>
          )}
        </div>
      )}

      {quiz && !done && (!hud || hud.t < 0) && <Quiz race={race} me={first.me} racers={first.racers} now={serverNow} act={act} isHost={isHost} busy={busy} onSkip={() => void run("skip", { race: race.race })} />}

      {podium && done && <Podium view={view} who={who} run={run} busy={busy} isHost={isHost} onLeave={onLeave} />}

      {menu && !podium && (
        <div className="run-sheet" onClick={() => setMenu(false)}>
          <div className="sticker flex w-full max-w-sm flex-col gap-3 bg-[color:var(--paper)] p-5" onClick={(e) => e.stopPropagation()}>
            <span className="font-display text-lg">The race is still going!</span>
            <button type="button" className="btn btn--lime btn--block" onClick={() => setMenu(false)}>
              Keep running
            </button>
            {isHost && (
              <button type="button" className="btn btn--orange btn--block" disabled={busy} onClick={() => void run("lobby")}>
                End it for everyone
              </button>
            )}
            <button type="button" className="btn btn--pink btn--block" onClick={onLeave}>
              Leave the race
            </button>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}

/**
 * How well do you know each other? Everyone gets the same question at the
 * same moment, by the server's clock, over the runners on the line.
 */
function Quiz({ race, me, racers, now, act, isHost, busy, onSkip }: {
  race: NonNullable<RoomView["run"]>;
  me: string;
  racers: { id: string; name: string; color: string }[];
  now: () => number;
  act: Props["act"];
  isHost: boolean;
  busy: boolean;
  onSkip: () => void;
}) {
  const quiz = race.quiz!;
  const [at, setAt] = useState(() => race.now);
  const [tapped, setTapped] = useState<Record<number, number>>({});
  useEffect(() => {
    const t = setInterval(() => setAt(now()), 200);
    return () => clearInterval(t);
  }, [now]);

  const since = at - quiz.from;
  const i = Math.floor(since / SLOT_MS);
  const q = quiz.questions[i];
  // A skip can cut a question short, so the gun has a say too.
  const left = Math.min(ASK_MS - (since - i * SLOT_MS), race.startAt - 5000 - at);
  const closed = left <= 0;

  // The answer is only on the server until time is up, so go and ask for it.
  const waiting = Boolean(q) && closed && q.answer === null;
  useEffect(() => {
    if (!waiting) return;
    const ask = () => void act("beat", { race: race.race, metres: 0 }).catch(() => undefined);
    ask();
    const t = setInterval(ask, 900);
    return () => clearInterval(t);
  }, [waiting, act, race.race]);

  if (since < 0) {
    return (
      <div className="run-quiz">
        <div className="run-quiz__card">
          <span className="chip">Before we run</span>
          <h2>How well do you know each other?</h2>
          <p>Every right answer is extra turbo. Get them all for a nazar.</p>
        </div>
      </div>
    );
  }
  // The last seconds belong to the countdown.
  if (!q || race.startAt - at < 2500) return null;
  const mine = q.myPick ?? tapped[i] ?? null;

  const pick = (choice: number) => {
    setTapped((t) => ({ ...t, [i]: choice }));
    // Lost on the way: let them tap again while there is time.
    void act("answer", { race: race.race, question: i, choice }).catch(() =>
      setTapped((t) => Object.fromEntries(Object.entries(t).filter(([k]) => Number(k) !== i))),
    );
  };

  return (
    <div className="run-quiz">
      <motion.div key={i} className="run-quiz__card" initial={{ y: -40, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
        <div className="run-quiz__top">
          <span className="chip">
            {i + 1} / {quiz.questions.length}
          </span>
          <i>
            <i style={{ transform: `scaleX(${Math.max(0, left / ASK_MS)})` }} />
          </i>
          {isHost && (
            <button type="button" disabled={busy} onClick={onSkip}>
              Skip trivia
            </button>
          )}
        </div>
        <h2>{q.q}</h2>
        <div className="run-quiz__options">
          {q.options.map((o, k) => {
            const right = q.answer === k;
            const state = q.answer !== null ? (right ? "right" : mine === k ? "wrong" : "dim") : mine === k ? "mine" : "";
            return (
              <button key={o} type="button" className={state && `run-quiz--${state}`} disabled={closed || mine !== null || q.aboutMe} onClick={() => pick(k)}>
                {q.answer !== null && right ? "✓ " : q.answer !== null && mine === k ? "✗ " : ""}
                {o}
                <span>
                  {racers.filter((r) => q.picks[r.id] === k).map((r) => (
                    <b key={r.id} style={{ background: r.color }} title={r.name}>
                      {r.name.slice(0, 1).toUpperCase()}
                    </b>
                  ))}
                </span>
              </button>
            );
          })}
        </div>
        <p aria-live="polite">
          {q.answer !== null
            ? (q.note ?? (q.aboutMe || mine === q.answer ? "You know your people." : "Now you know."))
            : q.aboutMe
              ? "This one's about you. Free point, act natural."
              : mine !== null
                ? "Locked in…"
                : closed
                  ? "Time!"
                  : " "}
        </p>
        <small>
          Your turbo bonus: {quiz.points[me] ?? 0} ⚡
        </small>
      </motion.div>
    </div>
  );
}

const STATUS: Record<NonNullable<Hud["status"]>["kind"], string> = {
  crash: "Ouch!",
  beer: "Drinking up…",
  cat: "Petting the cat…",
  joint: "You are so high",
  chilli: "Left is right!",
  raki: "Left is right!",
  syrup: "Sticky shoes",
  nargile: "Coughing…",
  soap: "Slipped!",
  carpet: "Flying!",
  coffee: "Coffee sprint!",
  nazar: "Protected",
};

/** The street seen from above: the pot at one end, whoever is winning at the other. */
function Strip({ hud, racers, me }: { hud: Hud; racers: { id: string; name: string; color: string }[]; me: string }) {
  const running = hud.racers.filter((r) => !r.out);
  const lead = Math.max(...running.map((r) => r.dist), hud.pot + 40);
  const at = (d: number) => `${Math.max(0, Math.min(1, (d - hud.pot) / (lead - hud.pot))) * 100}%`;
  return (
    <div className="run-strip" aria-label="Where everyone is">
      <span className="run-strip__pot">
        <Icon name="pot" size={28} />
      </span>
      <div className="run-strip__road">
        {racers.map((r) => {
          const live = hud.racers.find((x) => x.id === r.id);
          if (!live || live.out) return null;
          return (
            <span key={r.id} className={r.id === me ? "run-strip__me" : ""} style={{ left: at(live.dist), background: r.color }}>
              {r.name.slice(0, 1).toUpperCase()}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function Podium({ view, who, run, busy, isHost, onLeave }: { view: RoomView; who: ReturnType<typeof playerMap>; run: GameProps["run"]; busy: boolean; isHost: boolean; onLeave: () => void }) {
  const race = view.run!;
  const nick = (p: { id: string; name: string }) => race.tags[p.id] ?? p.name;
  const winner = who(race.winnerId);
  const mine = race.out.find((o) => o.id === view.meId);
  const rows = [...race.out].sort((a, b) => a.place - b.place);
  return (
    <div className="run-sheet run-sheet--end">
      <Confetti fire={winner ? race.race : 0} />
      <motion.div initial={{ y: 80, scale: 0.85, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 260, damping: 20 }} className="run-podium">
        {winner ? (
          <>
            <Avatar name={winner.name} color={winner.color} size={84} host />
            <h2 className="font-display stroke-text">{winner.id === view.meId ? "You win!" : `${nick(winner)} wins!`}</h2>
            <p>{race.lines[winner.id]?.win ?? "Last one standing in Istanbul"}</p>
          </>
        ) : (
          <>
            <Icon name="pot" size={92} />
            <h2 className="font-display stroke-text">{mine?.metres ?? 0} m</h2>
            <p>Practice run over. Now bring some friends.</p>
          </>
        )}
        {winner && (
          <ol>
            {[{ id: winner.id, place: 1, metres: null as number | null }, ...rows.filter((r) => r.id !== winner.id)].map((r) => {
              const p = who(r.id);
              if (!p) return null;
              return (
                <li key={r.id}>
                  <b>{r.place}</b>
                  <Avatar name={p.name} color={p.color} size={32} />
                  <span>{nick(p)}</span>
                  <em>{r.metres === null ? "Uncooked" : `${r.metres} m`}</em>
                  <small>{p.score} 🏆</small>
                </li>
              );
            })}
          </ol>
        )}
        <WinnerActions isHost={isHost} run={run} busy={busy} againLabel="🏁 Race again" />
        <button type="button" className="btn btn--ghost btn--block" onClick={onLeave}>
          ← Leave
        </button>
      </motion.div>
    </div>
  );
}

/** Walked in while a race was on: in the room, but in the next one. */
export function RunWaiting({ view, act, run, busy, isHost }: GameProps & Pick<Props, "act">) {
  const race = view.run!;
  const who = playerMap(view);
  const calls = useRef(act);
  useEffect(() => {
    calls.current = act;
  }, [act]);
  useEffect(() => {
    // Still reports in, so a race everyone else walked away from gets closed.
    const t = setInterval(() => void calls.current("beat", { race: race.race, metres: 0 }).catch(() => undefined), BEAT_MS);
    return () => clearInterval(t);
  }, [race.race]);
  const cooked = new Set(race.out.map((o) => o.id));
  return (
    <div className="flex flex-col gap-5">
      <section className="panel flex flex-col items-center gap-4 p-5 text-center">
        <Icon name="pot" size={72} />
        <p className="font-display text-xl">{race.phase === "done" ? `${who(race.winnerId)?.name ?? "Nobody"} won that one` : "There's a race on"}</p>
        <p className="font-bold">You have a lane in the next one.</p>
        <div className="flex flex-wrap justify-center gap-3">
          {Object.keys(race.lanes).map((id) => {
            const p = who(id);
            return p && <Avatar key={id} name={p.name} color={p.color} dim={cooked.has(id)} />;
          })}
        </div>
      </section>
      {race.phase === "done" && <WinnerActions isHost={isHost} run={run} busy={busy} againLabel="🏁 Next race" />}
      <RunGuide solo={false} />
    </div>
  );
}

const GROUPS: { group: ItemGroup; title: string }[] = [
  { group: "good", title: "Good for you" },
  { group: "throw", title: "Throw at them" },
  { group: "bad", title: "Bad for you (spiky)" },
];

/** In the room before the race: what everything on the street does. */
export function RunGuide({ solo }: { solo: boolean }) {
  useEffect(() => {
    // Fetch the 3D now, so nobody is still loading when the gun goes.
    void loadEngine().catch(() => undefined);
  }, []);
  return (
    <section className="panel flex flex-col gap-4 p-4">
      <p className="text-center text-sm font-bold">
        {solo ? "On your own? Start it for a practice run. " : ""}
        Swipe to dodge, jump and slide. The giant pot behind you only gets faster. Last one uncooked wins.
      </p>
      {GROUPS.map(({ group, title }) => (
        <div key={group}>
          <span className="chip mb-2" style={{ background: GROUP_COLOR[group] }}>
            {title}
          </span>
          <ul className="run-guide">
            {ITEM_KINDS.filter((k) => ITEMS[k].group === group).map((k) => (
              <li key={k}>
                <Icon name={k} size={38} />
                <span>
                  <b>{ITEMS[k].name}</b>
                  {ITEMS[k].line}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <p className="flex items-center justify-center gap-2 text-sm font-bold">
        <Icon name="bowl" size={28} /> Biryani bowls fill your turbo. Hold ⚡ to sprint.
      </p>
    </section>
  );
}
