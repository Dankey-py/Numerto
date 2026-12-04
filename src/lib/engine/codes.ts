// The code space and the one rule of the game: count digits that sit in exactly the right place.
import { digitCount, type Rules } from './rules';

export type Code = number[];

export interface Clue {
  code: Code;
  hits: number;
}

/** Every code under a rule set, stored column-wise for fast filtering. */
export class Space {
  readonly L: number;
  readonly min: number;
  readonly k: number;
  readonly size: number;
  readonly repeats: boolean;
  /** cols[p][n] = digit at position p of code n. */
  readonly cols: Uint8Array[];
  /** Indexes of codes that are legal secrets (all of them unless repeats are off). */
  readonly secrets: Int32Array;

  constructor(r: Rules) {
    this.L = r.length;
    this.min = r.minDigit;
    this.k = digitCount(r);
    this.repeats = r.repeats;
    this.size = this.k ** this.L;
    this.cols = Array.from({ length: this.L }, () => new Uint8Array(this.size));
    const ok: number[] = [];
    for (let n = 0; n < this.size; n++) {
      let rest = n;
      let mask = 0;
      let dup = false;
      for (let p = this.L - 1; p >= 0; p--) {
        const d = rest % this.k;
        rest = (rest - d) / this.k;
        this.cols[p][n] = d + this.min;
        if (mask & (1 << d)) dup = true;
        mask |= 1 << d;
      }
      if (this.repeats || !dup) ok.push(n);
    }
    this.secrets = Int32Array.from(ok);
  }

  index(code: Code): number {
    let n = 0;
    for (let p = 0; p < this.L; p++) n = n * this.k + (code[p] - this.min);
    return n;
  }

  code(n: number): Code {
    const c: Code = [];
    for (let p = 0; p < this.L; p++) c.push(this.cols[p][n]);
    return c;
  }

  /** Hits between code index a and code index b. */
  hitsIdx(a: number, b: number): number {
    let h = 0;
    for (let p = 0; p < this.L; p++) if (this.cols[p][a] === this.cols[p][b]) h++;
    return h;
  }
}

const spaces = new Map<string, Space>();
export function getSpace(r: Rules): Space {
  const key = `${r.length}:${r.minDigit}:${r.maxDigit}:${r.repeats ? 1 : 0}`;
  let s = spaces.get(key);
  if (!s) {
    s = new Space(r);
    spaces.set(key, s);
  }
  return s;
}

/** Digits in exactly the right position. 4444 vs 4024 = 2. 0442 vs 4024 = 0. */
export function hits(guess: Code, secret: Code): number {
  let h = 0;
  for (let i = 0; i < guess.length; i++) if (guess[i] === secret[i]) h++;
  return h;
}

export function isGuessValid(r: Rules, code: unknown): code is Code {
  return (
    Array.isArray(code) &&
    code.length === r.length &&
    code.every((d) => Number.isInteger(d) && d >= r.minDigit && d <= r.maxDigit)
  );
}

export function isSecretValid(r: Rules, code: unknown): code is Code {
  if (!isGuessValid(r, code)) return false;
  return r.repeats || new Set(code).size === code.length;
}

export function randomSecret(r: Rules, rng: () => number = Math.random): Code {
  const s = getSpace(r);
  return s.code(s.secrets[Math.floor(rng() * s.secrets.length)]);
}

/** Secrets that agree with every clue. */
export function candidates(s: Space, clues: Clue[]): Int32Array {
  if (!clues.length) return s.secrets;
  const idx = clues.map((c) => c.code);
  const want = clues.map((c) => c.hits);
  const out = new Int32Array(s.secrets.length);
  let m = 0;
  const L = s.L;
  const cols = s.cols;
  outer: for (let i = 0; i < s.secrets.length; i++) {
    const n = s.secrets[i];
    for (let c = 0; c < idx.length; c++) {
      const g = idx[c];
      let h = 0;
      for (let p = 0; p < L; p++) if (cols[p][n] === g[p]) h++;
      if (h !== want[c]) continue outer;
    }
    out[m++] = n;
  }
  return out.slice(0, m);
}

/** possible[p][d - min] is true if some remaining candidate has digit d at position p. */
export function possibleDigits(s: Space, cands: Int32Array): boolean[][] {
  const grid = Array.from({ length: s.L }, () => new Array<boolean>(s.k).fill(false));
  let open = s.L * s.k;
  for (let i = 0; i < cands.length && open > 0; i++) {
    const n = cands[i];
    for (let p = 0; p < s.L; p++) {
      const d = s.cols[p][n] - s.min;
      if (!grid[p][d]) {
        grid[p][d] = true;
        open--;
      }
    }
  }
  return grid;
}

export const codeStr = (c: Code | null | undefined, L = 4) => (c ? c.join('') : '•'.repeat(L));
