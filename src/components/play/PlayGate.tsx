"use client";

import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";
import { unlockPlay, type PlayUnlockState } from "@/lib/actions/play";
import { Background } from "./ui";

const initial: PlayUnlockState = { error: null };

/** The door. One word, checked on the server. */
export function PlayGate() {
  const [state, action, pending] = useActionState(unlockPlay, initial);
  const router = useRouter();

  useEffect(() => {
    if (state.ok) router.refresh();
  }, [state.ok, router]);

  return (
    <>
      <Background />
      <main className="play-main flex flex-col items-center justify-center gap-8">
        <motion.h1
          initial={{ scale: 0, rotate: -25 }}
          animate={{ scale: 1, rotate: -4 }}
          transition={{ type: "spring", stiffness: 220, damping: 12 }}
          className="font-display stroke-text text-center text-6xl leading-[0.95] text-[color:var(--yellow)]"
        >
          GAME
          <br />
          <span className="text-[color:var(--pink)]">NIGHT</span>
        </motion.h1>
        <motion.form
          action={action}
          initial={{ y: 60, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.25, type: "spring", stiffness: 200, damping: 18 }}
          className="sticker flex w-full max-w-sm flex-col gap-4 bg-[color:var(--cyan)] p-6"
        >
          <label htmlFor="play-code" className="font-display text-lg">
            The secret word
          </label>
          <motion.input
            id="play-code"
            name="code"
            type="password"
            autoFocus
            autoComplete="off"
            spellCheck={false}
            placeholder="••••••"
            className="field tracking-[0.3em]"
            animate={state.error === "wrong" ? { x: [0, -12, 12, -8, 8, 0] } : {}}
            transition={{ duration: 0.4 }}
          />
          {state.error && (
            <p className="font-black">{state.error === "empty" ? "Say the word." : "Nope. Not that one. 🙅"}</p>
          )}
          <button type="submit" disabled={pending} className="btn btn--pink btn--big">
            {pending ? "Checking…" : "Let me in"}
          </button>
        </motion.form>
      </main>
    </>
  );
}
