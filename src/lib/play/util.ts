import "server-only";
import { supabaseServiceRoleKey, supabaseUrl } from "@/lib/supabase/env";

/** Room codes: four letters, none that read as another letter on a phone. */
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";

export function roomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return Array.from(bytes, (b) => LETTERS[b % LETTERS.length]).join("");
}

export function newPlayerToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`play-player/${token}`));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function randomInt(max: number): number {
  if (max <= 1) return 0;
  const buf = crypto.getRandomValues(new Uint32Array(1));
  return buf[0] % max;
}

export function shuffle<T>(input: readonly T[]): T[] {
  const out = [...input];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** A shuffle in which nobody keeps their own position. Needs two or more. */
export function derangement(n: number): number[] {
  if (n < 2) return [0];
  for (;;) {
    const order = shuffle(Array.from({ length: n }, (_, i) => i));
    if (order.every((v, i) => v !== i)) return order;
  }
}

/* --- forgiving answers -------------------------------------------------- */

export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(the|a|an) /, "");
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    for (let j = 1; j <= b.length; j += 1) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

function close(guess: string, target: string): boolean {
  if (!guess || !target) return false;
  if (guess === target) return true;
  if (guess.replace(/ /g, "") === target.replace(/ /g, "")) return true;
  const allowance = target.length <= 4 ? 0 : target.length <= 8 ? 1 : target.length <= 14 ? 2 : 3;
  return levenshtein(guess, target) <= allowance;
}

/**
 * Whether a guess names the character. Case, accents, punctuation and a
 * typo or two do not matter, and for a two-word name the surname alone is
 * enough ("Einstein" for Albert Einstein). A first name alone is not.
 */
export function guessMatches(guess: string, target: string): boolean {
  const g = normalize(guess);
  const t = normalize(target);
  if (close(g, t)) return true;
  const words = t.split(" ").filter(Boolean);
  if (words.length >= 2) {
    const last = words[words.length - 1];
    if (last.length >= 4 && close(g, last)) return true;
  }
  return false;
}

/* --- the nudge ---------------------------------------------------------- */

/**
 * Tells every phone in a room that something changed. The ping carries
 * nothing: each phone then asks /api/play for its own view, which is the
 * only place a player's secrets are filtered. Fire and forget; the phones
 * also poll, so a lost ping costs a second or two, not the game.
 */
export async function nudge(roomId: string): Promise<void> {
  if (!supabaseUrl || !supabaseServiceRoleKey) return;
  try {
    await fetch(`${supabaseUrl}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: supabaseServiceRoleKey,
        Authorization: `Bearer ${supabaseServiceRoleKey}`,
      },
      body: JSON.stringify({
        messages: [{ topic: `play-${roomId}`, event: "sync", payload: { at: Date.now() }, private: false }],
      }),
      signal: AbortSignal.timeout(2500),
    });
  } catch {
    // The phones poll as well.
  }
}
