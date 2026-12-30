"use client";

import { AnimatePresence, motion } from "motion/react";
import dynamic from "next/dynamic";
import { useEffect, useState, useSyncExternalStore } from "react";
import { GAMES, maxPlayers, type GameId } from "@/lib/play/types";
import { errorText, usePresence, useRoom, useRooms, type Realtime } from "./hooks";
import { Avatar, Background, Pop, Toast, Waiting, useToast } from "./ui";
import { WhoGame } from "./games/WhoGame";
import { CardsGame } from "./games/CardsGame";
import { NeverGame } from "./games/NeverGame";
import { TruthGame } from "./games/TruthGame";
import { MafiaGame } from "./games/MafiaGame";

// The race brings a 3D engine with it. Nobody else in the building pays for that.
const loadRace = () => import("./games/RaceGame").then((m) => m.RaceGame);
const CastPicker = dynamic(() => import("./games/CastPicker").then((m) => m.CastPicker), { ssr: false, loading: () => <Waiting text="Everyone's getting dressed…" /> });
const RaceGame = dynamic(loadRace, { ssr: false, loading: () => <Waiting text="Paving the street…" /> });

const loadFight = () => import("./games/FightGame").then((m) => m.FightGame);
const FightGame = dynamic(loadFight, { ssr: false, loading: () => <Waiting text="Sweeping the terrace…" /> });

const LOOK: Record<GameId, { emoji: string; color: string; tilt: number }> = {
  race: { emoji: "🏃", color: "var(--yellow)", tilt: 1 },
  fight: { emoji: "🥊", color: "var(--coral)", tilt: -1.5 },
  who: { emoji: "🕵️", color: "var(--cyan)", tilt: -2 },
  cards: { emoji: "🍛", color: "var(--pink)", tilt: 1.5 },
  never: { emoji: "🫣", color: "var(--lime)", tilt: -1 },
  truth: { emoji: "🍾", color: "var(--orange)", tilt: 2 },
  mafia: { emoji: "🔪", color: "var(--violet)", tilt: -1.5 },
};

const noop = () => () => undefined;

export const titleOf = (id: GameId) => GAMES.find((g) => g.id === id)?.title ?? id;

export function PlayApp({ realtime }: { realtime: Realtime }) {
  const ready = useSyncExternalStore(noop, () => true, () => false);
  const [name, setName] = useState<string | null>(() =>
    typeof window === "undefined" ? null : localStorage.getItem("play:name"),
  );
  const [room, setRoom] = useState<GameId | null>(() => {
    if (typeof window === "undefined") return null;
    const last = localStorage.getItem("play:room") as GameId | null;
    return last && GAMES.some((g) => g.id === last) ? last : null;
  });
  const [color, setColor] = useState(0);
  const toast = useToast();

  useEffect(() => {
    if (!ready) return;
    if (room) localStorage.setItem("play:room", room);
    else localStorage.removeItem("play:room");
  }, [room, ready]);

  const online = usePresence(realtime, name, room, color);

  if (!ready) return <Background />;

  return (
    <>
      <Background />
      <Toast message={toast.message} />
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
          ) : room ? (
            <motion.div key={`room-${room}`} initial={{ x: 80, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -80, opacity: 0 }}>
              <Room
                realtime={realtime}
                game={room}
                name={name}
                online={online}
                onColor={setColor}
                onExit={(why) => {
                  if (why) toast.show(why, "bad");
                  setRoom(null);
                }}
              />
            </motion.div>
          ) : (
            <motion.div key="lobby" initial={{ x: -80, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -80, opacity: 0 }}>
              <Lobby
                name={name}
                online={online}
                onEnter={setRoom}
                onRename={() => {
                  localStorage.removeItem("play:name");
                  setName(null);
                }}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </>
  );
}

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
  onRename,
}: {
  name: string;
  online: { name: string; room: GameId | null; color: number }[];
  onEnter: (g: GameId) => void;
  onRename: () => void;
}) {
  const rooms = useRooms(true);
  const onlineNames = new Set(online.map((o) => o.name.toLowerCase()));

  return (
    <div className="flex flex-col gap-5 pb-10">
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

      <h2 className="font-display mt-1 text-xl">Pick a room</h2>
      <div className="flex flex-col gap-5">
        {GAMES.map((g, i) => {
          const info = rooms[g.id];
          const inside = info?.players ?? [];
          const playing = info && info.phase !== "lobby" && inside.length > 0;
          return (
            <motion.button
              key={g.id}
              type="button"
              onClick={() => onEnter(g.id)}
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
                        <span key={n} className="chip" style={{ background: onlineNames.has(n.toLowerCase()) ? "var(--paper)" : "rgba(255,255,255,0.5)" }}>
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
              {playing && (
                <span className="chip absolute -top-3 right-3" style={{ background: "var(--coral)" }}>
                  ● live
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
  name,
  online,
  onColor,
  onExit,
}: {
  realtime: Realtime;
  game: GameId;
  name: string;
  online: { name: string; room: GameId | null }[];
  onColor: (c: number) => void;
  onExit: (why?: string) => void;
}) {
  const { view, act, busy, leave } = useRoom(realtime, game, name, onExit);
  const toast = useToast();
  const [menu, setMenu] = useState(false);
  const me = view?.players.find((p) => p.id === view.meId);
  const isHost = Boolean(me && view?.room.hostId === me.id);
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
      return await act(op, data);
    } catch (e) {
      toast.show(errorText(e), "bad");
    }
  }

  const here = new Set(online.filter((o) => o.room === game).map((o) => o.name.toLowerCase()));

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

      {!view ? (
        <Waiting text="Walking into the room…" />
      ) : view.room.phase === "lobby" ? (
        <RoomLobby
          view={view}
          isHost={isHost}
          busy={busy}
          here={here}
          min={meta.min}
          tag={meta.tag}
          onStart={() => run("start")}
          onKick={(id) => run("kick", { playerId: id })}
        >
          {(game === "race" || game === "fight") && <CastPicker view={view} onPick={(look) => run("look", { look })} />}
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

function RoomLobby({
  view,
  isHost,
  busy,
  here,
  min,
  tag,
  onStart,
  onKick,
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
  children?: React.ReactNode;
}) {
  const host = view.players.find((p) => p.id === view.room.hostId);
  const enough = view.players.length >= min;
  return (
    <div className="flex flex-col gap-5">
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
            className={`btn btn--lime btn--big btn--block ${enough ? "btn--pulse" : ""}`}
          >
            {enough ? "▶ START THE GAME" : `Need ${min - view.players.length} more`}
          </button>
          <p className="text-center text-sm font-bold opacity-70">You&apos;re the host 👑 It starts for everyone when you press it.</p>
        </div>
      ) : (
        <div className="panel p-4 text-center">
          <Waiting text={`Waiting for ${host?.name ?? "the host"} to start…`} />
        </div>
      )}
    </div>
  );
}
