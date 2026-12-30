import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PlayerRow } from "./server";
import type { RunLines } from "./types";
import { shuffle } from "./util";

/*
 * What Biryani Run knows about the people playing it.
 *
 * None of it is in this repository, which is public. It is one row in
 * play_content, and without that row the race simply starts with no trivia.
 */

type Person = { name: string; nick?: string; lines?: RunLines };
type Question = {
  q: string;
  /** Written in any order; the right one is named by `answer`. */
  options: string[];
  answer: string;
  /** Said once the answer is out. */
  note?: string;
  /** Who it is about, by name. They sit it out and get the point. */
  about?: string[];
  /** "vote": what the group said, so everybody has to guess. */
  kind?: "vote";
};
type Friends = { people: Person[]; questions: Question[] };

export type Asked = { q: string; options: string[]; answer: number; note: string | null; about: string[] };

export const QUIZ_LENGTH = 4;

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export async function loadFriends(db: SupabaseClient): Promise<Friends | null> {
  const { data, error } = await db.from("play_content").select("value").eq("key", "friends").maybeSingle();
  const value = data?.value as Partial<Friends> | undefined;
  if (error || !Array.isArray(value?.people) || !Array.isArray(value?.questions)) return null;
  return value as Friends;
}

export function personFor(friends: Friends, player: PlayerRow): Person | undefined {
  return friends.people.find((p) => same(p.name, player.name) || (p.nick && same(p.nick, player.name)));
}

/** Half about people in the room when there are any, half what the group voted. */
export function pickQuestions(friends: Friends, players: PlayerRow[]): Asked[] {
  const here = new Map(players.map((p) => [personFor(friends, p)?.name.toLowerCase(), p.id]));
  const idsIn = (q: Question) => (q.about ?? []).flatMap((n) => here.get(n.toLowerCase()) ?? []);
  const good = friends.questions.filter((q) => q.options.includes(q.answer));
  const votes = shuffle(good.filter((q) => q.kind === "vote"));
  const facts = shuffle(good.filter((q) => q.kind !== "vote"));
  facts.sort((a, b) => Number(idsIn(b).length > 0) - Number(idsIn(a).length > 0));
  const half = Math.ceil(QUIZ_LENGTH / 2);
  const mix = [...facts.slice(0, half), ...votes.slice(0, half), ...facts.slice(half), ...votes.slice(half)].slice(0, QUIZ_LENGTH);
  return shuffle(mix).map((q) => {
    const options = shuffle(q.options);
    return { q: q.q, options, answer: options.indexOf(q.answer), note: q.note ?? null, about: q.kind === "vote" ? [] : idsIn(q) };
  });
}
