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

export function decideBotMove(state: MatchState, pid: string, rng: Rng = Math.random): BotMove {
  const v = viewFor(state, pid, 0);
  const me = v.players.find((p) => p.id === pid)!;
  const level: BotLevel = me.bot ?? 'pro';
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
