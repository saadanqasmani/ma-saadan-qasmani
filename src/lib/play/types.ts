/** Shapes shared by the game server and the phones. */

export type GameId = "race" | "fight" | "who" | "cards" | "never" | "truth" | "mafia" | "run";

export const MAX_PLAYERS = 30;

export const GAMES: { id: GameId; title: string; tag: string; min: number; max?: number }[] = [
  { id: "fight", title: "Clash of Clowns", tag: "One on one, or two against two. Open a room, invite somebody, or watch a fight.", min: 1, max: 20 },
  { id: "race", title: "Biryani Run", tag: "Race 4 km through Istanbul. First one to the biryani wins. Get arrested and you're out.", min: 2, max: 10 },
  { id: "run", title: "Don't Get Cooked", tag: "A giant biryani pot is chasing you. Own lane, own problems. Last one uncooked wins.", min: 1, max: 5 },
  { id: "who", title: "Who Am I?", tag: "Everyone knows who you are. Except you.", min: 2 },
  { id: "cards", title: "Cards Against Saadan's Biryani", tag: "Fill the blank. Be filthy. Win the judge.", min: 3 },
  { id: "never", title: "Never Has Saadan Ever", tag: "One line, secret answers. Guess who has. Story time.", min: 3 },
  { id: "truth", title: "Truth or Dare", tag: "Spin it. Pick it. Live with it.", min: 2 },
  { id: "mafia", title: "Mafia", tag: "Someone here is lying. Find them before dawn.", min: 5 },
];

/** How many people in a room can be the same character. */
export const SAME_LOOK = 2;

export const maxPlayers = (game: GameId) => GAMES.find((g) => g.id === game)?.max ?? MAX_PLAYERS;

export type PublicPlayer = {
  id: string;
  name: string;
  color: number;
  score: number;
  isHost: boolean;
  /** Their phone is not on the page. */
  away?: boolean;
  /** Biryani Run and Clash of Clowns: the character they have picked. */
  look?: string;
  /** Clash of Clowns: here for the show, not in the line to fight. */
  watching?: boolean;
  /** Clash of Clowns, two against two: which side they are on. */
  team?: 0 | 1;
};

/** One fight room, as seen from outside. */
/** One room, seen from outside. `here` are the ones whose phone is on it right now. */
export type Lounge = { code: string; game: GameId; phase: string; players: string[]; here: string[] };

/** A room of its own, next to a game's standing one: `race-k3x9a`. */
export const ROOM_CODE = /^(who|cards|never|truth|mafia|run|race|fight)-[a-z0-9]{5}$/;
export const gameOf = (code: string) => code.split("-")[0] as GameId;
/** Games played with eyes on the screen. A phone that goes quiet in one of these is not playing any more. */
export const ON_SCREEN: readonly GameId[] = ["run", "race"];

export type FightRoom = {
  code: string;
  phase: string;
  host: string;
  /** Whoever is in the ring, or sitting down to be. */
  fighters: { name: string; look: string | null; team?: 0 | 1 }[];
  /** Two against two. */
  tag: boolean;
  watching: string[];
};

export type FightView = {
  phase: "fight" | "done";
  round: number;
  seed: number;
  startAt: number;
  /** Two against two: four fighters, the left pair and then the right. */
  tag: boolean;
  /** Left corner, right corner. The second may be the computer. `by`: whose phone runs them, when it is not their own. */
  fighters: { id: string; name: string; color: number; look: string; by?: string }[];
  queue: string[];
  lost: string | null;
  streak: number;
  /** Somebody says they cannot hear me. */
  asked: boolean;
};

export type WhoView = {
  phase: "writing" | "playing" | "done";
  /** What I wrote, while writing. Nobody else's. */
  myWritten: string | null;
  submitted: string[];
  turnId: string | null;
  /** Everyone's card. Mine is null until I have guessed it or the round is over. */
  cards: { id: string; character: string | null; place: number | null; points: number }[];
  feed: { id: string; playerId: string; guess: string; correct: boolean; at: string }[];
};

export type CardsView = {
  phase: "picking" | "judging" | "reveal" | "done";
  target: number;
  judgeId: string | null;
  prompt: string;
  /** My own hand. Never anyone else's. */
  hand: { id: number; text: string }[];
  /** Who has put a card down this round (not what). */
  played: string[];
  myPlay: number | null;
  /** Face-down answers while judging; with their players once revealed. */
  table: { key: string; text: string; playerId: string | null; won: boolean }[];
  winnerId: string | null;
};

export type NeverView = {
  phase: "answering" | "voting" | "reveal" | "done";
  turn: number;
  total: number;
  /** Finishes "Never have I ever...". The same on every phone. */
  statement: string;
  /** My own secret answer, once given. Nobody else's. */
  myAnswer: boolean | null;
  /** Who has answered (not what). */
  answeredIds: string[];
  /** How many have done it: shown once the answers close. */
  haveCount: number | null;
  /** Who I can pick from, and how many names I must pick. */
  pool: string[];
  needed: number;
  canVote: boolean;
  myPicks: string[] | null;
  voters: string[];
  voted: string[];
  /** Names come out here. */
  reveal: { haves: string[]; votes: { playerId: string; picks: string[]; points: number }[] } | null;
};

export type TruthView = {
  phase: "spin" | "choosing" | "doing" | "result" | "done";
  target: number;
  spins: number;
  currentId: string | null;
  choice: "truth" | "dare" | null;
  prompt: string | null;
  votes: Record<string, "done" | "chicken">;
  verdict: "done" | "chicken" | null;
  winnerId: string | null;
};

export type MafiaRole = "mafia" | "doctor" | "police" | "civilian";

export type MafiaView = {
  phase: "roles" | "night" | "morning" | "day" | "verdict" | "done";
  night: number;
  /** My own role. Nobody else's, until the end. */
  myRole: MafiaRole | null;
  alive: string[];
  /** The Mafia: only on a Mafia phone, or for everyone once it's over. */
  team: string[];
  /** What my Mafia partner and I have picked tonight. */
  teamPicks: Record<string, string>;
  /** My tap in this step: a target, "skip", or "ready". */
  myPick: string | null;
  /** The Policeman's answer tonight, on the Policeman's phone only. */
  checkNow: { target: string; isMafia: boolean } | null;
  checks: { night: number; target: string; isMafia: boolean }[];
  /** Who has tapped in this step (never what). */
  done: string[];
  lastNight: { night: number; died: string | null; saved: boolean } | null;
  lastDay: { out: string | null; role: MafiaRole | null; tally: Record<string, number>; tie: boolean } | null;
  winner: "town" | "mafia" | null;
  /** Roles out in the open: the one just voted out, or everyone at the end. */
  roles: Record<string, MafiaRole>;
  mafiaCount: number;
};

export type RunQuiz = {
  /** When the first question opens, by the server's clock. */
  from: number;
  questions: {
    q: string;
    options: string[];
    /** Null until its time is up. */
    answer: number | null;
    note: string | null;
    /** It is about me: nothing to answer, and the point is mine. */
    aboutMe: boolean;
    myPick: number | null;
    /** Everyone's choice, once its time is up. */
    picks: Record<string, number>;
  }[];
  /** Points from the questions that have closed. */
  points: Record<string, number>;
};

export type RunView = {
  phase: "racing" | "done";
  /** Goes up by one every race, so a late message can't land in the next. */
  race: number;
  /** Every phone builds the same street from this. */
  seed: number;
  /** The starting gun, and what the server's clock said just now. */
  startAt: number;
  now: number;
  lanes: Record<string, number>;
  /** Trivia before the gun, when there is any. */
  quiz: RunQuiz | null;
  /** Nicknames over the runners, by player. */
  tags: Record<string, string>;
  lines: Record<string, Lines>;
  /** How far I had got when this phone last reported in. */
  metres: number;
  out: { id: string; place: number; metres: number }[];
  winnerId: string | null;
};

/** Said about somebody in the two races. All optional. */
export type Lines = { first?: string; out?: string; win?: string };

/** `made`: got to the biryani. `short`: still running when somebody else did. Neither: arrested, or the last one left. */
export type Placed = { id: string; dist: number; how?: "made" | "short" };

export type RaceView = {
  phase: "race" | "done";
  round: number;
  /** Builds the street, the same on every phone. */
  seed: number;
  /** The starting gun, on the server's clock. */
  startAt: number;
  /** Who starts where, left to right. */
  lanes: { id: string; name: string; color: number; look: string; lines?: Lines }[];
  /** What the bekci may ask me about my friends. Never about myself. */
  asks: { q: string; right: string; wrong: string; note?: string }[];
  /** Who has fallen, first to fall first. */
  outs: { id: string; dist: number }[];
  /** Someone thinks my phone has gone quiet, and I should say I'm here. */
  asked: boolean;
  /** Once it is over: the winner first, and how far everybody got. */
  order: Placed[];
};

export type RoomView = {
  room: { id: string; code: string; game: GameId; phase: string; round: number; hostId: string | null; /** Clash of Clowns: two against two. */ tag?: boolean };
  meId: string;
  players: PublicPlayer[];
  who?: WhoView;
  cards?: CardsView;
  never?: NeverView;
  truth?: TruthView;
  mafia?: MafiaView;
  run?: RunView;
  race?: RaceView;
  fight?: FightView;
};
