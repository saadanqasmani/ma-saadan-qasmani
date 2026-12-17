"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { IRIS_COOKIE, IRIS_COOKIE_MAX_AGE, codeIsCorrect, irisToken } from "@/lib/irisGate";

/** Named rather than worded: the page that called this holds the words. */
export type UnlockError = "enterSomething" | "wrongCode";

export type UnlockState = { error: UnlockError | null };

/**
 * Checks an entered code and, if it is right, records the unlock in an
 * httpOnly cookie. The film file and the two protected sections both read
 * that cookie on the server, so nothing here can be talked out of by the
 * browser.
 */
export async function unlockIris(
  _prev: UnlockState,
  formData: FormData
): Promise<UnlockState> {
  const entered = String(formData.get("code") ?? "");

  if (!entered.trim()) return { error: "enterSomething" };
  if (!codeIsCorrect(entered)) return { error: "wrongCode" };

  const store = await cookies();
  store.set(IRIS_COOKIE, await irisToken(), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: IRIS_COOKIE_MAX_AGE,
  });

  // Sent here from /iris itself: go straight back into the app.
  if (formData.get("next") === "iris") redirect("/iris");

  return { error: null };
}
