/**
 * The gate on game night.
 *
 * Same shape as the workroom's: the cookie carries a hash of the word, never
 * the word, and nothing under /play or /api/play answers without it. One
 * shared word for a circle of friends.
 */

export const PLAY_COOKIE = "play_access";
export const PLAY_COOKIE_MAX_AGE = 60 * 60 * 24 * 180;

/** Set PLAY_CODE in the host's environment to change it without a deploy. */
export function playCode(): string {
  return (process.env.PLAY_CODE || "jihadi").trim();
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function playToken(): Promise<string> {
  return sha256Hex(`play/v1/${playCode().toLowerCase()}`);
}

function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function playCodeIsCorrect(entered: string): boolean {
  return sameSecret(entered.trim().toLowerCase(), playCode().toLowerCase());
}

export async function playTokenIsValid(value: string | undefined): Promise<boolean> {
  if (!value) return false;
  return sameSecret(value, await playToken());
}

/** Reads the play cookie off a raw request, for route handlers. */
export function playCookieFrom(request: Request): string | undefined {
  const cookie = request.headers.get("cookie") ?? "";
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${PLAY_COOKIE}=([^;]+)`));
  return match?.[1];
}
