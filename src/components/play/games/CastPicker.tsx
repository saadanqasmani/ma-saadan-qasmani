"use client";

import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { SAME_LOOK, type RoomView } from "@/lib/play/types";
import { BEKCI, CAST, castOf, speech } from "@/lib/play/race/cast";
import { SUPERS, specialsOf, KITS } from "@/lib/play/fight/rules";
import { fetchPerson } from "../race/people";
import { Turntable } from "../race/stage";
import { colorOf } from "../ui";

/** Who are you tonight? Two people can be the same one, and no more than two. */
export function CastPicker({ view, moves, onPick }: { view: RoomView; /** Say how they fight, too. */ moves?: boolean; onPick: (look: string) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const table = useRef<Turntable | null>(null);
  const drag = useRef<number | null>(null);
  const [hope, setHope] = useState<string | null>(null);
  const [broken, setBroken] = useState(false);
  const [here, setHere] = useState<{ id: string; ok: boolean } | null>(null);

  const me = view.players.find((p) => p.id === view.meId);
  const others = (id: string) => view.players.filter((p) => p.look === id && p.id !== view.meId && !p.watching);
  const full = (id: string) => !me?.watching && others(id).length >= SAME_LOOK;
  const mine = hope && !full(hope) ? hope : (me?.look ?? null);
  const shown = mine ?? CAST.find((c) => !others(c.id).length)?.id ?? CAST[0].id;
  const look = castOf(shown);
  const kit = KITS[shown];
  const specials = specialsOf(shown).map((id) => SUPERS[id]);
  /** Null: nothing in particular to say. Empty: busy, and quiet. */
  const [said, setSaid] = useState<string | null>(null);
  const [clock, setClock] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setClock((c) => c + 0.5), 500);
    return () => clearInterval(t);
  }, []);
  const words = said ?? speech(look, clock);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    let t: Turntable | null = null;
    // After paint, so the room appears first and the dressing room fills in.
    const id = setTimeout(() => {
      try {
        t = new Turntable(el, (who, ok) => setHere({ id: who, ok }), setSaid);
        table.current = t;
        t.show(el.dataset.look ?? CAST[0].id);
      } catch {
        setBroken(true);
      }
    }, 60);
    // Dropped by the phone: the portraits still work, and so does picking.
    const lost = () => { if (el.isConnected) setBroken(true); };
    el.addEventListener("webglcontextlost", lost);
    return () => {
      clearTimeout(id);
      el.removeEventListener("webglcontextlost", lost);
      t?.dispose();
      table.current = null;
    };
  }, []);

  useEffect(() => {
    table.current?.show(shown);
  }, [shown]);

  // Everyone who will be on the street is fetched while people are still choosing.
  const looks = [...new Set(view.players.map((p) => p.look).filter(Boolean))].sort().join();
  useEffect(() => {
    const all = looks.split(",").filter(Boolean);
    fetchPerson(BEKCI, false).catch(() => {});
    for (const l of all) fetchPerson(castOf(l), all.length <= 3).catch(() => {});
  }, [looks]);

  return (
    <section className="panel play-pick overflow-hidden p-4">
      <div className="mb-1 flex items-center justify-between">
        <span className="font-display text-sm">Who are you tonight?</span>
        <span className="chip" style={{ background: mine ? "var(--lime)" : "var(--yellow)" }}>{mine ? "Picked" : "Pick one"}</span>
      </div>
      {broken ? (
        <p className="py-6 text-center text-sm font-bold">The 3D preview is taking a break. You can still pick somebody below.</p>
      ) : (
        <div className="race-dress">
          <canvas
            ref={canvas}
            data-look={shown}
            className="race-dress__stage"
            onPointerDown={(e) => { drag.current = e.clientX; e.currentTarget.setPointerCapture(e.pointerId); }}
            onPointerMove={(e) => {
              if (drag.current === null || !table.current) return;
              table.current.push = (e.clientX - drag.current) * 0.012;
              drag.current = e.clientX;
            }}
            onPointerUp={() => { drag.current = null; }}
            onPointerCancel={() => { drag.current = null; }}
          />
          {here?.id !== shown && <div className="race-dress__wait">Getting dressed…</div>}
          {here?.id === shown && !here.ok && <div className="race-dress__wait">Couldn&apos;t load {look.name}. Still pickable.</div>}
          {words && here?.id === shown && <div className="race-say race-say--still">{words}</div>}
          <motion.div key={shown} initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="pointer-events-none absolute inset-x-0 bottom-0 text-center">
            <div className="font-display stroke-text text-3xl text-[color:var(--yellow)]">{look.name}</div>
            <div className="text-sm font-bold opacity-90">{look.line}</div>
          </motion.div>
        </div>
      )}
      {moves && (
        <dl className="race-moves" aria-live="polite">
          <div><dt>Style</dt><dd>🥋 {kit.style}</dd></div>
          <div><dt>Signature</dt><dd>{kit.sig.name}</dd></div>
          <div className="race-moves__power"><dt>Combo finisher</dt><dd><b>{kit.fin.name}</b><small className="race-moves__keys">{kit.fin.keys.map((k, i) => <i key={i}>{k[0] === "l" ? "Left" : "Right"} {k[1] === "p" ? "👊" : "🦶"}</i>)}</small></dd></div>
          <div className="race-moves__power"><dt>{specials.length > 1 ? "Power moves" : "Power move"}</dt><dd>{specials.map((x) => <span key={x.title}>{x.icon ?? "⚡"} {x.title}</span>)}</dd></div>
        </dl>
      )}
      <div className="mt-4 grid grid-cols-4 gap-2" role="radiogroup" aria-label="Characters">
        {CAST.map((c) => {
          const by = others(c.id);
          const names = by.map((p) => p.name).join(" & ");
          return (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={mine === c.id}
              aria-label={full(c.id) ? `${c.name}, taken by ${names}` : by.length ? `${c.name}, also picked by ${names}` : c.name}
              disabled={full(c.id)}
              onClick={() => { setHope(c.id); onPick(c.id); }}
              className={`race-card ${mine === c.id ? "race-card--mine" : ""}`}
              style={by.length && mine !== c.id ? { background: colorOf(by[0].color) } : undefined}
            >
              {/* 240px and already webp: nothing to optimise. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/play/race/${c.id}.webp`} alt="" width={240} height={260} />
              <span className="race-card__name">{c.name}{by.length ? <small>{full(c.id) ? names : `${mine === c.id ? "with" : "👤"} ${names}`}</small> : moves && <small>{KITS[c.id].style}</small>}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
