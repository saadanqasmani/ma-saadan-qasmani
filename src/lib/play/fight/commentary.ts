/*
 * What people at the railing have to say about it. {a} is whoever did
 * something, {b} is whoever had it done to them.
 */

export type Topic = "start" | "hit" | "block" | "combo" | "low" | "power" | "foil" | "pick" | "tag" | "ko" | "win" | "lull";
export type Shout = "clap" | "ooh" | "laugh" | "left" | "right";

const ANY: Record<Topic, string[]> = {
  start: ["{a} against {b}. Here we go!", "Bets are closed, ladies and gentlemen.", "Good evening from the railing!", "{b} looks nervous already."],
  hit: ["Oof, {b} felt that one.", "Clean shot by {a}!", "{a} is not playing around.", "That is going to leave a mark.", "Right in the face, {b}!", "My jaw hurts just watching."],
  block: ["{b} saw that coming.", "Blocked! Nice reading by {b}.", "{a}, try somewhere else.", "Good hands, {b}."],
  combo: ["{a} is putting on a clinic!", "One after the other! Somebody help {b}!", "{b}, move! MOVE!", "This is getting personal."],
  low: ["{b} is hanging on by a thread.", "One more and {b} goes home.", "Somebody call {b}'s mother.", "{a} can smell it now."],
  power: ["Oh no. {a} is doing THE THING.", "Everybody step back from the railing!", "{b} is not ready for this.", "Here comes the big one from {a}!"],
  foil: ["{b} blocked the whole thing!", "All that show, {a}, for nothing!", "Wasted! Completely wasted!"],
  pick: ["{a} found a snack. Smart.", "Free food in the middle of a fight!", "{a} got there first!"],
  tag: ["Fresh legs! {a} is in!", "{a} looks rested. Bad news for {b}.", "Good swap. Very good swap."],
  ko: ["GOOD NIGHT, {b}!", "{b} is asleep. Somebody bring a blanket.", "Down goes {b}!", "And that is why you block, {b}."],
  win: ["{a} takes it! What a fight!", "I called it. Everybody heard me.", "Give {a} a biryani!", "Same time tomorrow?"],
  lull: ["Somebody do something!", "Are they fighting or dating?", "I have seen faster queues.", "They're thinking. That's new.", "Lovely footwork. No punches, but lovely footwork."],
};

/** And how each of them would put it. */
const OWN: Record<string, Partial<Record<Topic, string[]>>> = {
  lilichka: { hit: ["Ouch! Even my cat hits softer.", "{b}, darling, duck!"], lull: ["I think I forgot to feed my cat.", "Wake me when they start."], ko: ["Sleep well, {b}. Look pretty."], win: ["Beautiful. {a}, call me about the lighting."], power: ["Finally, some drama!"] },
  jakho: { hit: ["{a} just stole {b}'s aura.", "Minus one thousand aura, {b}.", "Hit the jaw, {b}. You'll break your hand."], lull: ["Zero aura in that ring right now.", "🤫🧏 Mewing. Tell me when it's over."], ko: ["{b}'s aura has left the building."], combo: ["{a} is farming. Do not interrupt."], win: ["Aura confirmed, {a}."] },
  pleeboo: { start: ["Chat, we are LIVE from the railing!"], hit: ["CHAT, DID YOU SEE THAT?", "Clip it! Somebody clip it!"], power: ["Chat is losing it right now!"], lull: ["Chat, say something, I'm dying here."], ko: ["GANG GANG! {b} IS DONE!"], win: ["Like and subscribe for {a}!"] },
  nada: { hit: ["Ha! Sorry, {b}. Not sorry.", "I'm smiling because I'm a good person."], combo: ["Keep going, {a}! Keep going!"], ko: ["Good night, bestie!"], block: ["Rude, but well blocked, {b}."], win: ["I knew it! I love {a}!"] },
  time: { start: ["You are starting late, por favor!"], hit: ["Right on time, {a}!"], lull: ["Look at the time, por favor!", "This is a siesta, not a fight."], ko: ["Time is up, {b}!"], win: ["Punctual. Very punctual, {a}."] },
  moses: { hit: ["Good reach, {a}.", "Use the legs, {b}. That's what they're for."], low: ["{b} needs a doctor. Or a sandwich."], ko: ["Thumbs up, {a}. {b}, stay down."], lull: ["I could step over both of them."] },
  assel: { hit: ["Sharp, {a}. Almost as sharp as my liner.", "Straight to the point. I approve."], block: ["Good structure, {b}."], ko: ["你好, floor. Meet {b}."], lull: ["My eyeliner dries faster than this."] },
  mujahid: { start: ["Fine. I'm watching. Whatever."], hit: ["That looked painful. Like everything."], lull: ["Even this is sad."], ko: ["{b} gets to lie down. Lucky."], win: ["Somebody won. It won't help."], pick: ["Nobody ever drops ME food."] },
  saddy: { start: ["I built this place. Please don't break it."], hit: ["Careful with my floor, {a}!", "Textbook. Page twelve."], power: ["Not the furniture!"], ko: ["{b} is now part of the architecture."], lull: ["Any questions so far?"] },
  aasiya: { hit: ["Not one pin out of place, {a}. Respect.", "Finish what you started, {a}!"], low: ["{b}, fix your scarf and fight!"], ko: ["Pinned, {b}. Properly pinned."], lull: ["I could fold laundry faster than this."] },
  basim: { start: ["Is there food at this thing?"], hit: ["{b} got cooked. Now I'm hungry."], pick: ["Hey! That was MY biryani!", "Save me some, {a}!"], lull: ["Do they have biryani here?", "അയ്യോ, വിശക്കുന്നു!"], ko: ["{b} is done. Can we eat now?"], win: ["Well done, {a}. Dinner is on you."] },
};

const SHOUTS: Record<Shout, string[]> = {
  clap: ["Bravo! 👏", "That's how it's done! 👏", "Beautiful! 👏", "Again! Again! 👏"],
  ooh: ["OOOOH! 😱", "No way! 😱", "Did you see that?! 😱", "My eyes! 😱"],
  laugh: ["HAHAHA! 😂", "I can't breathe! 😂", "Somebody film this! 😂", "What was THAT? 😂"],
  left: ["Come on, {a}! 📣", "Get up and fight, {a}! 📣", "{a}! {a}! {a}! 📣"],
  right: ["Come on, {a}! 📣", "Finish it, {a}! 📣", "{a}! {a}! {a}! 📣"],
};

const pickFrom = (list: string[], not: string[]) => { const fresh = list.filter((l) => !not.includes(l)); const from = fresh.length ? fresh : list; return from[Math.floor(Math.random() * from.length)]; };
const fill = (line: string, a: string, b: string) => line.replaceAll("{a}", a).replaceAll("{b}", b);

/** `said`: what has been said lately, so that nobody repeats themselves. It is added to. */
export function lineFor(look: string, topic: Topic, a: string, b: string, said: string[]): string {
  const own = OWN[look]?.[topic];
  const line = pickFrom(own && Math.random() < 0.6 ? own : ANY[topic], said);
  said.push(line);
  if (said.length > 14) said.shift();
  return fill(line, a, b);
}

export function shoutFor(kind: Shout, name: string, said: string[]): string {
  const line = pickFrom(SHOUTS[kind], said);
  said.push(line);
  if (said.length > 14) said.shift();
  return fill(line, name, "");
}
