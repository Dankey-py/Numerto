// Four rivals. Each one only uses what its own seat is allowed to see (hexes really do blind them).
import { candidates, getSpace, type Clue, type Code, type Space } from './codes';
import { digitsOf } from './rules';
import type { BotLevel, MatchState } from './types';
import { ringTarget, viewFor } from './view';

type Rng = () => number;
const pick = <T>(a: ArrayLike<T>, rng: Rng): T => a[Math.floor(rng() * a.length)];

interface SeenClue extends Clue {
  mine: boolean;
}

export interface BotMove {
  target: string;
  code: Code;
}

// ---------- thinking time ----------

/** How one bot thinks: a typical pace, how much it wanders, and whether it watches the clock. */
interface Temper {
  /** Median think time in ms with no clues on the board. */
  median: number;
  /** Spread of the log-normal think time: bigger is more erratic. */
  spread: number;
  /** Extra ms per guess already made (more clues to weigh), up to maxClue. */
  perClue: number;
  maxClue: number;
  /** Chance per turn of a lapse in attention: a long, distracted pause. */
  lapse: number;
  /** Chance it notices the clock running out and rushes a guess instead of timing out. */
  aware: number;
}

const TEMPER: Record<BotLevel, Temper> = {
  random: { median: 1300, spread: 0.75, perClue: 0, maxClue: 0, lapse: 0.15, aware: 0.15 },
  noob: { median: 2200, spread: 0.5, perClue: 220, maxClue: 2000, lapse: 0.1, aware: 0.35 },
  pro: { median: 1900, spread: 0.35, perClue: 120, maxClue: 1400, lapse: 0.03, aware: 1 },
  mega: { median: 1400, spread: 0.25, perClue: 60, maxClue: 800, lapse: 0, aware: 1 }
};

/** Longest think with no clock, so an untimed match never drags. */
export const UNTIMED_CAP = 6500;
/** A rushed guess lands at least this long before the buzzer. */
const BUZZER = 600;

export interface ThinkPlan {
  /** When the bot moves, in ms from the start of its turn. */
  delay: number;
  /** It loses track of the clock and runs out of time. */
  miss: boolean;
  /** It saw the clock and hurried: the guess is sloppier. */
  rushed: boolean;
}

/** Standard normal sample (Box–Muller). */
function normal(rng: Rng) {
  const u = Math.max(rng(), 1e-9);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

/** Plan a bot's turn like a person would play it: different paces, wandering focus, clock pressure. */
export function planThink(level: BotLevel, ctx: { turnMs: number; guesses: number }, rng: Rng = Math.random): ThinkPlan {
  const t = TEMPER[level];
  const timed = ctx.turnMs > 0;
  let ms = t.median * Math.exp(t.spread * normal(rng)) + Math.min(t.maxClue, t.perClue * ctx.guesses);
  if (rng() < t.lapse) ms += timed ? 2500 + rng() * 5500 : 1200 + rng() * 2300;
  // People speed up on a short clock, but not enough to stop a lapse.
  if (timed) ms *= 0.55 + 0.45 * Math.min(1, ctx.turnMs / 15000);
  ms = Math.max(450, ms);
  if (!timed) return { delay: Math.min(ms, UNTIMED_CAP), miss: false, rushed: false };
  const limit = ctx.turnMs - BUZZER;
  if (ms <= limit) return { delay: ms, miss: false, rushed: false };
  if (rng() < t.aware) return { delay: Math.max(250, limit * (0.6 + 0.3 * rng())), miss: false, rushed: true };
  return { delay: ms, miss: true, rushed: false };
}

// ---------- moves ----------

export function decideBotMove(state: MatchState, pid: string, rng: Rng = Math.random, rushed = false): BotMove {
  const v = viewFor(state, pid, 0);
  const me = v.players.find((p) => p.id === pid)!;
  const calm: BotLevel = me.bot ?? 'pro';
  // In a hurry, Mega settles for any code that fits and Penny forgets most of her clues.
  const level: BotLevel = rushed ? (calm === 'mega' ? 'pro' : calm === 'noob' ? 'random' : calm) : calm;
  const space = getSpace(state.rules);
  const opps = v.players.filter((p) => p.alive && p.id !== pid);

  const cluesAt = (tid: string): SeenClue[] =>
    v.log
      .filter((g) => g.target === tid && g.code !== null && g.hits !== null)
      .map((g) => ({ code: g.code!, hits: g.hits!, mine: g.by === pid }));

  // ---- choose a target ----
  let target: string;
  if (state.rules.targeting === 'ring' || opps.length === 1) {
    target = ringTarget(v.players, pid) ?? opps[0].id;
  } else if (level === 'random') {
    target = pick(opps, rng).id;
  } else if (level === 'noob') {
    const last = [...v.log].reverse().find((g) => g.by === pid && opps.some((o) => o.id === g.target));
    target = last ? last.target : pick(opps, rng).id;
  } else {
    // Pro and Mega go for the vault that is closest to opening.
    let best = Infinity;
    let pool: string[] = [];
    for (const o of opps) {
      const n = candidates(space, cluesAt(o.id)).length;
      if (n < best) {
        best = n;
        pool = [o.id];
      } else if (n === best) pool.push(o.id);
    }
    target = pick(pool, rng);
  }

  const clues = cluesAt(target);
  return { target, code: guessFor(level, space, clues, state, rng) };
}

function guessFor(level: BotLevel, s: Space, clues: SeenClue[], state: MatchState, rng: Rng): Code {
  const all = candidates(s, clues);
  const fallback = () => (all.length ? s.code(pick(all, rng)) : s.code(pick(s.secrets, rng)));

  if (level === 'random') {
    // Dicey: a goldfish. Only its own last two clues count.
    const recent = clues.filter((c) => c.mine).slice(-2);
    for (let t = 0; t < 4000; t++) {
      const n = pick(s.secrets, rng);
      if (recent.every((c) => s.hitsIdx(n, s.index(c.code)) === c.hits)) return s.code(n);
    }
    return s.code(pick(s.secrets, rng));
  }

  if (level === 'noob') {
    // Penny: digit census (1111, 2222, ...) then 85% sloppy picks that ignore the arrangement clues.
    const mine = clues.filter((c) => c.mine);
    const census = mine.filter((c) => c.code.every((d) => d === c.code[0]));
    const probed = new Set(census.map((c) => c.code[0]));
    const total = census.reduce((a, c) => a + c.hits, 0);
    const digits = digitsOf(state.rules);
    if (total < s.L && probed.size < digits.length - 1) {
      const d = pick(digits.filter((x) => !probed.has(x)), rng);
      return new Array(s.L).fill(d);
    }
    if (rng() < 0.85) {
      const loose = candidates(s, census);
      if (loose.length) return s.code(pick(loose, rng));
    }
    return fallback();
  }

  if (level === 'pro') return fallback();

  // Mega Pro: maximum-information guess.
  if (!all.length) return s.code(pick(s.secrets, rng));
  return s.code(bestGuess(s, all, rng));
}

/** Guess that maximises the entropy of the reply. Searches everything when cheap, a sample otherwise. */
export function bestGuess(s: Space, C: Int32Array, rng: Rng = Math.random): number {
  const m = C.length;
  if (m <= 2) return C[0];
  const L = s.L;
  const budget = 2_000_000;
  const S = Math.max(32, Math.floor(budget / (m * L)));
  let pool: Int32Array;
  if (S >= s.size) {
    pool = new Int32Array(s.size);
    for (let i = 0; i < s.size; i++) pool[i] = i;
  } else {
    pool = new Int32Array(S);
    const fromC = Math.min(m, S >> 1);
    for (let i = 0; i < fromC; i++) pool[i] = C[Math.floor(rng() * m)];
    for (let i = fromC; i < S; i++) pool[i] = Math.floor(rng() * s.size);
  }
  const isCand = new Uint8Array(s.size);
  for (let i = 0; i < m; i++) isCand[C[i]] = 1;
  const cols = s.cols;
  const counts = new Int32Array(L + 1);
  const lm = Math.log2(m);
  const start = Math.floor(rng() * pool.length);
  let best = C[0];
  let bestH = -1;
  for (let j = 0; j < pool.length; j++) {
    const g = pool[(start + j) % pool.length];
    counts.fill(0);
    for (let i = 0; i < m; i++) {
      const c = C[i];
      let h = 0;
      for (let p = 0; p < L; p++) if (cols[p][g] === cols[p][c]) h++;
      counts[h]++;
    }
    let sum = 0;
    for (let h = 0; h <= L; h++) if (counts[h] > 1) sum += counts[h] * Math.log2(counts[h]);
    const H = lm - sum / m + (isCand[g] ? 1e-6 : 0);
    if (H > bestH) {
      bestH = H;
      best = g;
    }
  }
  return best;
}
