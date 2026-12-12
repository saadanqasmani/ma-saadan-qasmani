/** Shapes shared by the game server and the phones. */

export type GameId = "who" | "cards" | "never" | "truth";

export const GAMES: { id: GameId; title: string; tag: string; min: number }[] = [
  { id: "who", title: "Who Am I?", tag: "Everyone knows who you are. Except you.", min: 2 },
  { id: "cards", title: "Cards Against Saadan's Biryani", tag: "Fill the blank. Be filthy. Win the judge.", min: 3 },
  { id: "never", title: "Never Has Saadan Ever", tag: "Who did it? Did they really? Story time.", min: 3 },
  { id: "truth", title: "Truth or Dare", tag: "Spin it. Pick it. Live with it.", min: 2 },
];

export const MAX_PLAYERS = 10;

export type PublicPlayer = {
  id: string;
  name: string;
  color: number;
  score: number;
  isHost: boolean;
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

export type NeverStatement = { text: string; has: boolean };

export type NeverView = {
  phase: "writing" | "voting" | "reveal" | "done";
  /** My own list while writing. Nobody else's. */
  mine: NeverStatement[];
  submitted: string[];
  turn: number;
  left: number;
  readerId: string | null;
  /** The statement: only on the reader's phone until the reveal. */
  statement: string | null;
  /** True on the owner's phone: their vote is for show. */
  isMine: boolean;
  voted: string[];
  myVote: { who: string; has: boolean } | null;
  reveal: {
    ownerId: string;
    has: boolean;
    votes: { playerId: string; who: string; has: boolean; points: number }[];
    readerPoints: number;
    ownerPoints: number;
  } | null;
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

export type RoomView = {
  room: { id: string; code: string; game: GameId; phase: string; round: number; hostId: string | null };
  meId: string;
  players: PublicPlayer[];
  who?: WhoView;
  cards?: CardsView;
  never?: NeverView;
  truth?: TruthView;
};
