"use client";

import { usePathname } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import { stripLocale } from "@/lib/i18n/config";
import { unlockPlay, type PlayUnlockState } from "@/lib/actions/play";

const initial: PlayUnlockState = { error: null };

/**
 * A small die beside the small man. Now and then it tumbles.
 *
 * Click it and it asks for a word, checked on the server like his.
 */
export function Dice() {
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(unlockPlay, initial);

  useEffect(() => {
    if (!open) return;
    const node = dialog.current;
    if (node && !node.open) node.showModal();
  }, [open]);

  useEffect(() => {
    if (!state.ok) return;
    window.open("/play", "_blank", "noopener,noreferrer");
    dialog.current?.close();
  }, [state.ok]);

  function close() {
    dialog.current?.close();
    setOpen(false);
  }

  if (stripLocale(pathname || "/") !== "/") return null;

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="dice-button" aria-label="Die">
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
          <rect x="2" y="2" width="20" height="20" rx="5" fill="none" stroke="currentColor" strokeWidth="2" />
          <circle cx="8" cy="8" r="1.8" fill="currentColor" />
          <circle cx="16" cy="16" r="1.8" fill="currentColor" />
          <circle cx="12" cy="12" r="1.8" fill="currentColor" />
        </svg>
      </button>

      {open && (
        <dialog
          ref={dialog}
          onClose={() => setOpen(false)}
          onClick={(event) => {
            if (event.target === dialog.current) close();
          }}
          className="egg-dialog w-[min(22rem,calc(100vw-2rem))] border border-ink/15 bg-canvas-light p-0 backdrop:bg-ink/50"
        >
          <form action={action} className="p-6">
            <label htmlFor="dice-code" className="t-label block text-ink-faint">
              Word
            </label>
            <input
              id="dice-code"
              name="code"
              type="password"
              autoFocus
              autoComplete="off"
              spellCheck={false}
              className="mt-3 w-full border-b border-ink bg-transparent py-2 font-mono text-base tracking-[0.16em] text-ink outline-none focus:border-ember"
            />
            {state.error && <p className="mt-3 text-sm text-ember">{state.error === "empty" ? "Say it." : "Not that one."}</p>}
            <div className="mt-6 flex items-center justify-between">
              <button type="submit" disabled={pending} className="t-label text-ink transition-opacity hover:opacity-60 disabled:opacity-40">
                {pending ? "Checking" : "Enter"}
              </button>
              <button type="button" onClick={close} className="t-label text-ink-faint transition-colors hover:text-ink">
                Close
              </button>
            </div>
          </form>
        </dialog>
      )}
    </>
  );
}
