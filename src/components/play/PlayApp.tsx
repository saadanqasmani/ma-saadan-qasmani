"use client";

import { AnimatePresence, motion } from "motion/react";
import dynamic from "next/dynamic";
import { useEffect, useState, useSyncExternalStore } from "react";
import { gameOf, GAMES, maxPlayers, ROOM_CODE, type GameId } from "@/lib/play/types";
import { CAST, castOf } from "@/lib/play/race/cast";
import { Door, needsDoor, roomsOf, statusOf } from "./Door";
import { errorText, useKeys, usePresence, useRoom, useRooms, walkOut, type Online, type Realtime } from "./hooks";
import { FightRooms, Invite, Invited, Sides } from "./FightRooms";
import { Avatar, Background, Pop, Toast, Waiting, useToast } from "./ui";
import { hearTaps } from "./race/synth";
import { WhoGame } from "./games/WhoGame";
import { CardsGame } from "./games/CardsGame";
import { NeverGame } from "./games/NeverGame";
import { TruthGame } from "./games/TruthGame";
import { MafiaGame } from "./games/MafiaGame";
import { RunGame, RunGuide, RunWaiting } from "./games/RunGame";

// The race brings a 3D engine with it. Nobody else in the building pays for that.
const loadRace = () => import("./games/RaceGame").then((m) => m.RaceGame);
const CastPicker = dynamic(() => import("./games/CastPicker").then((m) => m.CastPicker), { ssr: false, loading: () => <Waiting text="Everyone's getting dressed…" /> });
const RaceGame = dynamic(loadRace, { ssr: false, loading: () => <Waiting text="Paving the street…" /> });

const loadFight = () => import("./games/FightGame").then((m) => m.FightGame);
const FightGame = dynamic(loadFight, { ssr: false, loading: () => <Waiting text="Sweeping the terrace…" /> });

const StoryGame = dynamic(() => import("./games/StoryGame").then((m) => m.StoryGame), { ssr: false, loading: () => <Waiting text="The cat is trying to tell you something…" /> });

const LOOK: Record<GameId, { emoji: string; color: string; tilt: number }> = {
  race: { emoji: "🏃", color: "var(--yellow)", tilt: 1 },
  fight: { emoji: "🥊", color: "var(--coral)", tilt: -1.5 },
  who: { emoji: "🕵️", color: "var(--cyan)", tilt: -2 },
  cards: { emoji: "🍛", color: "var(--pink)", tilt: 1.5 },
  never: { emoji: "🫣", color: "var(--lime)", tilt: -1 },
  truth: { emoji: "🍾", color: "var(--orange)", tilt: 2 },
  mafia: { emoji: "🔪", color: "var(--violet)", tilt: -1.5 },
  run: { emoji: "🍲", color: "var(--yellow)", tilt: -1.5 },
};

const noop = () => () => undefined;

export const titleOf = (id: GameId) => GAMES.find((g) => g.id === id)?.title ?? id;

export function PlayApp({ realtime }: { realtime: Realtime }) {
  const ready = useSyncExternalStore(noop, () => true, () => false);
  useEffect(hearTaps, []);
  const [name, setName] = useState<string | null>(() =>
    typeof window === "undefined" ? null : localStorage.getItem("play:name"),
  );
  const [spot, setSpot] = useState<Spot | null>(() => {
    if (typeof window === "undefined") return null;
    // A link from a friend goes first.
    const sent = new URLSearchParams(window.location.search).get("room") ?? "";
    if (ROOM_CODE.test(sent)) return { game: gameOf(sent), code: sent };
    const [last, code] = (localStorage.getItem("play:room") ?? "").split("/") as [GameId, string?];
    if (!GAMES.some((g) => g.id === last)) return null;
    return { game: last, ...(code && ROOM_CODE.test(code) ? { code } : {}) };
  });
  const room = spot?.game ?? null;
  const setRoom = (game: GameId | null) => setSpot(game ? { game } : null);
  const [color, setColor] = useState(0);
  /** The story is for one, so it has no room: it is played right here. */
  const [story, setStory] = useState(false);
  const toast = useToast();

  useEffect(() => {
    if (!ready) return;
    if (spot) localStorage.setItem("play:room", spot.code ? `${spot.game}/${spot.code}` : spot.game);
    else localStorage.removeItem("play:room");
    if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
  }, [spot, ready]);

  const { online, invite, invitation, answered } = usePresence(realtime, name, room, spot?.code ?? null, color);

  if (!ready) return <Background />;

  return (
    <>
      <Background />
      <Toast message={toast.message} />
      {name && invitation && invitation.code !== spot?.code && (
        <Invited key={invitation.id} invitation={invitation} away={Boolean(story || (spot && (spot.game !== "fight" || spot.code)))} onNo={answered} onYes={() => { answered(); setStory(false); if (spot) void walkOut(spot.code ?? spot.game); setSpot({ game: "fight", code: invitation.code }); }} />
      )}
      <main className="play-main">
        <AnimatePresence mode="wait">
          {!name ? (
            <motion.div key="name" exit={{ opacity: 0, scale: 0.9 }}>
              <NameStep
                onDone={(n) => {
                  localStorage.setItem("play:name", n);
                  setName(n);
                }}
              />
            </motion.div>
          ) : room === "fight" && !spot?.code ? (
            <motion.div key="fights" initial={{ x: 80, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -80, opacity: 0 }}>
              <FightRooms name={name} onBack={() => setSpot(null)} onEnter={(code, watch) => setSpot({ game: "fight", code, watch })} onError={(e) => toast.show(errorText(e), "bad")} />
            </motion.div>
          ) : room ? (
            <motion.div key={`room-${spot?.code ?? room}`} initial={{ x: 80, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -80, opacity: 0 }}>
              <Room
                realtime={realtime}
                game={room}
                code={spot?.code ?? room}
                watch={Boolean(spot?.watch)}
                fresh={Boolean(spot?.fresh)}
                name={name}
                online={online}
                onInvite={invite}
                onColor={setColor}
                onExit={(why) => {
                  if (why) toast.show(why, "bad");
                  // Out of a fight is back to the noticeboard, not out of the building.
                  setRoom(room === "fight" ? "fight" : null);
                }}
              />
            </motion.div>
          ) : (
            <motion.div key="lobby" initial={{ x: -80, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -80, opacity: 0 }}>
              <Lobby
                name={name}
                online={online}
                onEnter={(game, code, fresh) => setSpot({ game, ...(code && code !== game ? { code } : {}), ...(fresh ? { fresh } : {}) })}
                onError={(e) => toast.show(errorText(e), "bad")}
                onStory={() => setStory(true)}
                onRename={() => {
                  localStorage.removeItem("play:name");
                  setName(null);
                }}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>
      {story && !spot && <StoryGame onExit={() => setStory(false)} />}
    </>
  );
}

/** Where somebody is. The fights have a room each, so those have a code too. */
type Spot = { game: GameId; code?: string; watch?: boolean; fresh?: boolean };

function NameStep({ onDone }: { onDone: (name: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <div className="flex min-h-[85dvh] flex-col items-center justify-center gap-8">
      <motion.div
        initial={{ scale: 0, rotate: 20 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ type: "spring", stiffness: 260, damping: 12 }}
        className="text-7xl"
      >
        🎉
      </motion.div>
      <h1 className="font-display stroke-text text-center text-5xl text-[color:var(--yellow)]">
        You&apos;re in.
      </h1>
      <form
        className="sticker flex w-full max-w-sm flex-col gap-4 bg-[color:var(--pink)] p-6"
        onSubmit={(e) => {
          e.preventDefault();
          const n = value.replace(/\s+/g, " ").trim().slice(0, 16);
          if (n) onDone(n);
        }}
      >
        <label htmlFor="play-name" className="font-display text-lg text-[color:var(--paper)]">
          What do we call you?
        </label>
        <input
          id="play-name"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoFocus
          maxLength={16}
          autoComplete="off"
          placeholder="Your name"
          className="field"
        />
        <button type="submit" disabled={!value.trim()} className="btn btn--big">
          Enter ➜
        </button>
      </form>
    </div>
  );
}

function Lobby({
  name,
  online,
  onEnter,
  onError,
  onStory,
  onRename,
}: {
  name: string;
  online: { name: string; room: GameId | null; color: number }[];
  onEnter: (g: GameId, code?: string, fresh?: boolean) => void;
  onError: (e: unknown) => void;
  onStory: () => void;
  onRename: () => void;
}) {
  const { rooms } = useRooms(true);
  const [door, setDoor] = useState<GameId | null>(null);

  return (
    <div className="flex flex-col gap-5 pb-10">
      <AnimatePresence>
        {door && <Door game={door} list={roomsOf(rooms, door)} name={name} onEnter={(code, fresh) => onEnter(door, code, fresh)} onClose={() => setDoor(null)} onError={onError} />}
      </AnimatePresence>
      <header className="flex items-center justify-between pt-2">
        <h1 className="font-display logo-wiggle text-3xl">
          <span className="shimmer-text">GAME NIGHT</span>
        </h1>
        <button type="button" onClick={onRename} className="btn btn--ghost">
          {name} ✎
        </button>
      </header>

      <section className="panel p-4">
        <div className="mb-3 flex items-center justify-between">
          <span className="font-display text-sm">Who&apos;s here</span>
          <span className="chip" style={{ background: "var(--lime)" }}>
            ● {online.length || 1} online
          </span>
        </div>
        <div className="scroll-x flex gap-3 pb-1 pt-3">
          <AnimatePresence>
            {(online.length ? online : [{ name, room: null, color: 0 }]).map((o, i) => (
              <motion.div
                key={o.name.toLowerCase()}
                initial={{ scale: 0, y: 20 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0 }}
                transition={{ type: "spring", stiffness: 420, damping: 16, delay: i * 0.04 }}
                className="flex w-16 flex-none flex-col items-center gap-1"
              >
                <Avatar name={o.name} color={o.color || i} online />
                <span className="max-w-full truncate text-xs font-bold">{o.name}</span>
                <span className="max-w-full truncate text-[10px] opacity-70">{o.room ? LOOK[o.room].emoji + " in a game" : "lobby"}</span>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </section>

      <motion.button type="button" onClick={onStory} initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} whileHover={{ scale: 1.01 }} whileTap={{ scale: 0.97 }} className="sticker story-door">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/play/race/saddy.fierce.webp" alt="" />
        <span>
          <small>Story mode · one player</small>
          <b className="font-display">Saving Lilichka</b>
          <em>She is in danger. The cat said so.</em>
        </span>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/play/race/lilichka.shocked.webp" alt="" />
      </motion.button>

      <h2 className="font-display mt-1 text-xl">Pick a room</h2>
      <div className="play-wide flex flex-col gap-5 lg:grid lg:grid-cols-2">
        {GAMES.map((g, i) => {
          const list = roomsOf(rooms, g.id);
          const inside = [...new Set(list.flatMap((r) => r.players))];
          const around = new Set(list.flatMap((r) => r.here));
          const loud = list.find((r) => !["lobby", "done"].includes(r.phase) && r.here.length) ?? list.find((r) => r.phase !== "lobby");
          const status = loud && statusOf(loud);
          return (
            <motion.button
              key={g.id}
              type="button"
              onClick={() => (g.id !== "fight" && needsDoor(list) ? setDoor(g.id) : onEnter(g.id))}
              initial={{ y: 40, opacity: 0, rotate: 0 }}
              animate={{ y: 0, opacity: 1, rotate: LOOK[g.id].tilt }}
              whileHover={{ rotate: 0, scale: 1.02 }}
              whileTap={{ scale: 0.96, rotate: 0 }}
              transition={{ delay: 0.08 * i, type: "spring", stiffness: 260, damping: 18 }}
              className="sticker relative flex items-center gap-4 p-4 text-left"
              style={{ background: LOOK[g.id].color }}
            >
              <span className="text-5xl" aria-hidden>
                {LOOK[g.id].emoji}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="font-display text-lg leading-tight">{g.title}</span>
                <span className="text-sm font-bold opacity-80">{g.tag}</span>
                <span className="mt-1 flex flex-wrap items-center gap-1">
                  {inside.length ? (
                    <>
                      {inside.slice(0, 6).map((n) => (
                        <span key={n} className="chip" style={{ background: around.has(n) ? "var(--paper)" : "rgba(255,255,255,0.5)" }}>
                          {n}
                        </span>
                      ))}
                      {inside.length > 6 && <span className="chip">+{inside.length - 6}</span>}
                    </>
                  ) : (
                    <span className="text-xs font-bold opacity-70">Empty. Be the host 👑</span>
                  )}
                </span>
              </span>
              {status && (
                <span className="chip absolute -top-3 right-3" style={{ background: status.color }}>
                  {status.text}
                </span>
              )}
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}

function Room({
  realtime,
  game,
  code,
  watch,
  fresh,
  name,
  online,
  onInvite,
  onColor,
  onExit,
}: {
  realtime: Realtime;
  game: GameId;
  code: string;
  watch: boolean;
  fresh: boolean;
  name: string;
  online: Online[];
  onInvite: (to: string, code: string) => void;
  onColor: (c: number) => void;
  onExit: (why?: string) => void;
}) {
  const { view, act, busy, leave } = useRoom(realtime, game, code, watch, fresh, name, onExit);
  const toast = useToast();
  const [menu, setMenu] = useState(false);
  const me = view?.players.find((p) => p.id === view.meId);
  const crowned = Boolean(me && view?.room.hostId === me.id);
  const over = view?.room.phase === "done";
  // Once it is over anybody can say what comes next. The host may have gone home.
  const isHost = crowned || Boolean(over && me && !me.watching);
  const playing = Boolean(view && view.room.phase !== "lobby");
  const away = view?.players.filter((p) => p.away) ?? [];
  const fighters = view?.players.filter((p) => !p.watching) ?? [];
  const meta = GAMES.find((g) => g.id === game)!;

  // Fetch the race while people are still sitting down, so the gun is fair.
  useEffect(() => {
    if (game === "race") void loadRace();
    if (game === "fight") void loadFight();
  }, [game]);

  useEffect(() => {
    if (me) onColor(me.color);
  }, [me, onColor]);

  async function run(op: string, data: Record<string, unknown> = {}) {
    try {
      // Which game this was pressed on, in case somebody else has started the next one.
      return await act(op, op === "again" || op === "lobby" ? { round: view?.room.round, ...data } : data);
    } catch (e) {
      toast.show(errorText(e), "bad");
    }
  }

  const here = new Set(online.filter((o) => (code === game ? o.room === game && !o.code : o.code === code)).map((o) => o.name.toLowerCase()));

  return (
    <div className="flex flex-col gap-4 pb-10">
      <Toast message={toast.message} />
      <header className="flex items-center gap-2 pt-1">
        <button
          type="button"
          className="btn btn--ghost"
          onClick={async () => {
            await leave();
            onExit();
          }}
        >
          ← Exit
        </button>
        <div className="flex min-w-0 flex-1 flex-col items-center">
          <span className="font-display truncate text-center text-base leading-tight">
            {LOOK[game].emoji} {meta.title}
          </span>
        </div>
        {isHost && view && view.room.phase !== "lobby" ? (
          <button type="button" className="btn btn--ghost" onClick={() => setMenu(true)}>
            👑 ⋯
          </button>
        ) : (
          <span className="w-[72px]" />
        )}
      </header>

      {view && game !== "fight" && (
        <div className="-mt-2 flex flex-wrap justify-center gap-1 text-center">
          <span className="chip" style={{ background: over ? "var(--cyan)" : playing ? "var(--coral)" : "var(--lime)" }}>{over ? "🏁 Game finished" : playing ? "● Game running" : "Waiting to start"}</span>
          {away.length > 0 && <span className="chip">⚪ {away.map((p) => p.name).join(", ")} offline</span>}
        </div>
      )}

      {!view ? (
        <Waiting text="Walking into the room…" />
      ) : view.room.phase === "lobby" ? (
        <RoomLobby
          view={view}
          isHost={crowned}
          busy={busy}
          here={here}
          min={meta.min}
          tag={meta.tag}
          onStart={() => run("start")}
          onKick={(id) => run("kick", { playerId: id })}
          start={game === "fight" ? (view.room.tag ? "👥 START THE 2 VS 2" : fighters.length > 1 ? "🥊 START THE FIGHT" : "🤖 FIGHT THE COMPUTER") : undefined}
          waiting={game === "fight" ? fighters.length < (view.room.tag ? 4 : 2) : false}
          note={view.room.tag && fighters.length < 4 ? "The computer takes the empty places." : undefined}
        >
          {game === "fight" && <Sides view={view} isHost={isHost} busy={busy} onTag={(on) => void run("tag", { on })} onTeam={(team) => void run("team", { team })} />}
          {game === "fight" && (
            <Invite code={code} players={view.players} online={online} me={me} busy={busy} onInvite={(to) => { onInvite(to, code); toast.show(`Asked ${to} to come and fight.`); }} onSeat={(w) => void run("seat", { watch: w })} />
          )}
          {game === "fight" && isHost && !me?.watching && !view.room.tag && <Couch mine={me?.look ?? null} busy={busy} onStart={(pal) => void run("start", { pal })} />}
          {(game === "race" || game === "fight") && <CastPicker view={view} moves={game === "fight" && !me?.watching} onPick={(look) => run("look", { look })} />}
        </RoomLobby>
      ) : game === "race" ? (
        <RaceGame
          view={view}
          run={run}
          busy={busy}
          isHost={isHost}
          realtime={realtime}
          onExit={async () => {
            await leave();
            onExit();
          }}
        />
      ) : game === "fight" ? (
        <FightGame
          view={view}
          run={run}
          busy={busy}
          isHost={isHost}
          realtime={realtime}
          onExit={async () => {
            await leave();
            onExit();
          }}
        />
      ) : game === "who" ? (
        <WhoGame view={view} run={run} busy={busy} isHost={isHost} />
      ) : game === "cards" ? (
        <CardsGame view={view} run={run} busy={busy} isHost={isHost} />
      ) : game === "never" ? (
        <NeverGame view={view} run={run} busy={busy} isHost={isHost} />
      ) : game === "truth" ? (
        <TruthGame view={view} run={run} busy={busy} isHost={isHost} />
      ) : game === "run" && view.run && !(view.meId in view.run.lanes) ? (
        <RunWaiting view={view} act={act} run={run} busy={busy} isHost={isHost} />
      ) : game === "run" ? (
        <RunGame
          key={view.run?.race}
          view={view}
          run={run}
          act={act}
          busy={busy}
          isHost={isHost}
          realtime={realtime}
          onLeave={async () => {
            await leave();
            onExit();
          }}
        />
      ) : (
        <MafiaGame view={view} run={run} busy={busy} isHost={isHost} />
      )}

      <AnimatePresence>
        {menu && (
          <motion.div
            className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setMenu(false)}
          >
            <motion.div
              initial={{ y: 300 }}
              animate={{ y: 0 }}
              exit={{ y: 300 }}
              transition={{ type: "spring", stiffness: 320, damping: 28 }}
              className="sticker flex w-full max-w-md flex-col gap-3 bg-[color:var(--paper)] p-5"
              onClick={(e) => e.stopPropagation()}
            >
              <span className="font-display text-lg">Host controls 👑</span>
              <button
                type="button"
                className="btn btn--cyan btn--block"
                onClick={() => {
                  setMenu(false);
                  void run("again");
                }}
              >
                🔁 Restart game
              </button>
              <button
                type="button"
                className="btn btn--pink btn--block"
                onClick={() => {
                  setMenu(false);
                  void run("lobby");
                }}
              >
                🛑 End game
              </button>
              <button type="button" className="btn btn--ghost btn--block !text-[color:var(--ink)]" onClick={() => setMenu(false)}>
                Never mind
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Two people, one keyboard. Only where there is a keyboard. */
function Couch({ mine, busy, onStart }: { mine: string | null; busy: boolean; onStart: (look: string) => void }) {
  const keys = useKeys();
  const [open, setOpen] = useState(false);
  const [them, setPal] = useState<string | null>(null);
  if (!keys) return null;
  return (
    <section className="panel p-4">
      <button type="button" className="btn btn--pink btn--block" aria-expanded={open} onClick={() => setOpen((o) => !o)}>👥 Two players on this keyboard</button>
      {open && (
        <div className="mt-4 flex flex-col gap-3">
          <p className="text-center text-sm font-bold">{mine ? <>Player 1 is <b>{castOf(mine).name}</b>. Who is player 2?</> : "Player 1, pick yourself below first. Then choose player 2 here."}</p>
          <div className="grid grid-cols-6 gap-2" role="radiogroup" aria-label="Player 2">
            {CAST.map((c) => (
              <button key={c.id} type="button" role="radio" aria-checked={them === c.id} aria-label={c.name} onClick={() => setPal(c.id)} className={`race-card ${them === c.id ? "race-card--mine" : ""}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/play/race/${c.id}.webp`} alt="" width={240} height={260} />
                <span className="race-card__name">{c.name}</span>
              </button>
            ))}
          </div>
          <button type="button" disabled={!mine || !them || busy} className="btn btn--lime btn--big btn--block" onClick={() => them && onStart(them)}>{!mine ? "Player 1 picks first" : them ? `🥊 ${castOf(mine).name} vs ${castOf(them).name}` : "Pick player 2"}</button>
        </div>
      )}
    </section>
  );
}

function RoomLobby({
  view,
  isHost,
  busy,
  here,
  min,
  tag,
  onStart,
  onKick,
  start = "▶ START THE GAME",
  waiting = false,
  note,
  children,
}: {
  view: NonNullable<ReturnType<typeof useRoom>["view"]>;
  isHost: boolean;
  busy: boolean;
  here: Set<string>;
  min: number;
  tag: string;
  onStart: () => void;
  onKick: (id: string) => void;
  /** What the big button says. */
  start?: string;
  /** Can start, but somebody better may still turn up. */
  waiting?: boolean;
  /** What to say about that, instead of the usual. */
  note?: string;
  children?: React.ReactNode;
}) {
  const host = view.players.find((p) => p.id === view.room.hostId);
  const enough = view.players.length >= min;
  return (
    <div className={`flex flex-col gap-5 ${children ? "play-wide play-room" : ""}`}>
      <Pop k="tag" className="text-center text-lg font-black opacity-90">
        {tag}
      </Pop>
      <section className="panel p-4">
        <div className="mb-4 flex items-center justify-between">
          <span className="font-display text-sm">In the room</span>
          <span className="chip">{view.players.length}/{maxPlayers(view.room.game)}</span>
        </div>
        <div className="grid grid-cols-4 gap-y-6 pt-2">
          <AnimatePresence>
            {view.players.map((p) => (
              <motion.div
                layout
                key={p.id}
                initial={{ scale: 0, rotate: -180 }}
                animate={{ scale: 1, rotate: 0 }}
                exit={{ scale: 0, rotate: 180 }}
                transition={{ type: "spring", stiffness: 300, damping: 15 }}
                className="flex flex-col items-center gap-1"
              >
                <Avatar name={p.name} color={p.color} host={p.isHost} size={52} online={here.has(p.name.toLowerCase())} />
                <span className="max-w-[72px] truncate text-xs font-bold">
                  {p.name}
                  {p.id === view.meId ? " (you)" : ""}
                </span>
                {view.room.game === "fight" && <span className="text-[10px] font-black opacity-80">{p.watching ? "👁 watching" : "🥊 fighting"}</span>}
                {isHost && p.id !== view.meId && (
                  <button type="button" className="text-[10px] font-bold underline opacity-60" onClick={() => onKick(p.id)}>
                    remove
                  </button>
                )}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </section>

      {children}

      {isHost ? (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            disabled={!enough || busy}
            onClick={onStart}
            className={`btn ${waiting ? "btn--cyan" : "btn--lime"} btn--big btn--block ${enough && !waiting ? "btn--pulse" : ""}`}
          >
            {enough ? start : `Need ${min - view.players.length} more`}
          </button>
          <p className="text-center text-sm font-bold opacity-70">{note ?? (waiting ? "Waiting for somebody to fight. Or warm up on the computer." : "You're the host 👑 It starts for everyone when you press it.")}</p>
        </div>
      ) : (
        <div className="panel p-4 text-center">
          <Waiting text={`Waiting for ${host?.name ?? "the host"} to start…`} />
        </div>
      )}
      {view.room.game === "run" && <RunGuide solo={view.players.length === 1} />}
    </div>
  );
}
