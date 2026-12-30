import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PlayerRow } from "./server";
import type { Lines } from "./types";
import { randomInt, shuffle } from "./util";

/*
 * What Biryani Run knows about the people playing it.
 *
 * None of it is in this repository, which is public. It is one row in
 * play_content, and without that row the bekci asks general knowledge only.
 */

type Person = { name: string; nick?: string; lines?: Lines };
type Question = {
  q: string;
  options: string[];
  /** One of the options. */
  answer: string;
  /** Said once it has been answered. */
  note?: string;
  /** Who it is about, by name. They are never asked it. */
  about?: string[];
  /** "vote": what the group said about itself, so anyone can be asked. */
  kind?: "vote";
};
type Friends = { people: Person[]; questions: Question[] };

export type Ask = { q: string; right: string; wrong: string; note?: string; about?: string[] };

/** More than anyone is ever caught in one race. */
const POOL = 24;

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export async function loadFriends(db: SupabaseClient): Promise<Friends | null> {
  const { data, error } = await db.from("play_content").select("value").eq("key", "friends").maybeSingle();
  const value = data?.value as Partial<Friends> | undefined;
  if (error || !Array.isArray(value?.people) || !Array.isArray(value?.questions)) return null;
  return value as Friends;
}

/** They may have typed their name or their nickname. */
export function personFor(friends: Friends, name: string): Person | undefined {
  return friends.people.find((p) => same(p.name, name) || (p.nick && same(p.nick, name)));
}

/** Two options each, like everything he asks. `about` becomes player ids. */
export function pickAsks(friends: Friends, players: PlayerRow[]): Ask[] {
  const idsOf = (name: string) => players.filter((p) => personFor(friends, p.name)?.name === name).map((p) => p.id);
  return shuffle(friends.questions.filter((q) => q.options.includes(q.answer) && q.options.length > 1))
    .slice(0, POOL)
    .map((q) => {
      const wrong = q.options.filter((o) => o !== q.answer);
      return {
        q: q.q, right: q.answer, wrong: wrong[randomInt(wrong.length)], note: q.note,
        about: q.kind === "vote" ? [] : (q.about ?? []).flatMap(idsOf),
      };
    });
}
