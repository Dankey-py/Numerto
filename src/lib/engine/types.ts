import type { Code } from './codes';
import type { Rules } from './rules';

export type BotLevel = 'random' | 'noob' | 'pro' | 'mega';
export type Hex = 'smoke' | 'blind' | 'jam';
export type OutReason = 'cracked' | 'bled';
export type Phase = 'setcode' | 'play' | 'over';

export interface SeatSpec {
  name: string;
  kind: 'human' | 'bot';
  bot?: BotLevel;
  /** Device that controls the seat: 'local' for this device, otherwise a connection id. */
  owner: string;
}

export interface PlayerState {
  id: string;
  seat: number;
  name: string;
  kind: 'human' | 'bot';
  bot: BotLevel | null;
  owner: string;
  secret: Code | null;
  hearts: number;
  /** Hearts lost so far (each one shortens the clock when bleed is on). */
  lost: number;
  /** Guesses in a row with zero digits in place. */
  dry: number;
  /** Guesses in a row with at least one digit in place. */
  streak: number;
  best: number;
  alive: boolean;
  out: OutReason | null;
  outBy: string | null;
  /** Finishing place, 1 is the winner. */
  place: number | null;
  /** Pending smoke: your next result is hidden from you. */
  smoke: number;
  /** Pending jam: you skip your next turn. */
  jam: number;
  /** Skill balls earned from streaks, waiting to be thrown (at most SKILL_MAX). */
  skills: Hex[];
  /** First round in which this player may throw another skill. */
  skillReady: number;
  guesses: number;
  /** A human seat that is being played by a bot (the person disconnected). */
  autopilot: boolean;
}

export interface GuessRec {
  n: number;
  by: string;
  target: string;
  code: Code;
  hits: number;
  /** The guesser was in smoke: the result is hidden from them. */
  smoked: boolean;
  /** Players who lost sight of this result to a blindfold. */
  blind: string[];
  turn: number;
}

export type EventBody =
  | { type: 'start'; first: string }
  | { type: 'turn'; who: string; turn: number; round: number }
  | { type: 'guess'; n: number }
  | { type: 'timeout'; who: string }
  | { type: 'heart'; who: string; hearts: number; reason: 'dry' | 'timeout' }
  | { type: 'out'; who: string; reason: OutReason; by: string | null }
  | { type: 'skill'; who: string; hex: Hex; streak: number; kept: boolean }
  | { type: 'hex'; hex: Hex; by: string; target: string }
  | { type: 'skip'; who: string }
  | { type: 'over'; winner: string | null };

export type MatchEvent = EventBody & { seq: number };

export interface MatchState {
  rules: Rules;
  phase: Phase;
  players: PlayerState[];
  current: string | null;
  turn: number;
  round: number;
  firstSeat: number;
  log: GuessRec[];
  events: MatchEvent[];
  seq: number;
  /** Host clock time when the current turn runs out. */
  deadline: number | null;
  /** Full length of the current clock in ms (0 = untimed). */
  turnMs: number;
  /** The clock is held until the player reveals their screen (pass and play). */
  waiting: boolean;
  winner: string | null;
}

// ---------- What one player is allowed to see ----------

export interface ViewPlayer extends Omit<PlayerState, 'secret'> {
  secret: Code | null;
  hasSecret: boolean;
}

export interface ViewGuess {
  n: number;
  by: string;
  target: string;
  code: Code | null;
  hits: number | null;
  hidden: 'smoke' | 'blind' | null;
  turn: number;
}

export type ViewEvent =
  | (Exclude<MatchEvent, { type: 'guess' }>)
  | { type: 'guess'; seq: number; g: ViewGuess };

export interface PlayerView {
  me: string | null;
  rules: Rules;
  phase: Phase;
  current: string | null;
  turn: number;
  round: number;
  turnMs: number;
  remainingMs: number | null;
  waiting: boolean;
  players: ViewPlayer[];
  log: ViewGuess[];
  events: ViewEvent[];
  seq: number;
  winner: string | null;
}

export const BOT_INFO: Record<BotLevel, { name: string; title: string; level: string; blurb: string }> = {
  random: { name: 'Dicey', title: 'The dice gremlin', level: 'Random', blurb: 'Remembers only its last two clues. Rolls the rest.' },
  noob: { name: 'Penny', title: 'The apprentice', level: 'Noob', blurb: 'Checks 1111, 2222… first, then guesses sloppily.' },
  pro: { name: 'Combo', title: 'The cat burglar', level: 'Pro', blurb: 'Always guesses a code that fits every clue.' },
  mega: { name: 'Abacus', title: 'The automaton', level: 'Mega Pro', blurb: 'Picks the guess that splits the field best. Near perfect.' }
};
