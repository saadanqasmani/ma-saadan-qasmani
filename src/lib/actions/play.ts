"use server";

import { cookies } from "next/headers";
import { PLAY_COOKIE, PLAY_COOKIE_MAX_AGE, playCodeIsCorrect, playToken } from "@/lib/play/gate";

export type PlayUnlockState = { error: "empty" | "wrong" | null; ok?: boolean };

export async function unlockPlay(_prev: PlayUnlockState, formData: FormData): Promise<PlayUnlockState> {
  const entered = String(formData.get("code") ?? "");
  if (!entered.trim()) return { error: "empty" };
  if (!playCodeIsCorrect(entered)) return { error: "wrong" };

  const store = await cookies();
  store.set(PLAY_COOKIE, await playToken(), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: PLAY_COOKIE_MAX_AGE,
  });
  return { error: null, ok: true };
}
