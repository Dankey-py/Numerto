// House rules. The host picks these before a match; every device receives the same object.

export type Targeting = 'free' | 'ring';

export interface Rules {
  /** Digits per code (3 to 5). */
  length: number;
  /** Lowest digit on the keypad (0 to 8). */
  minDigit: number;
  /** Highest digit on the keypad (1 to 9). */
  maxDigit: number;
  /** May a secret code use the same digit twice? Guesses may always repeat. */
  repeats: boolean;
  /** Seconds per turn. 0 means no clock. */
  thinkTime: number;
  /** Blood mode: hearts, and duds in a row cost a heart. */
  blood: boolean;
  hearts: number;
  /** In blood mode, this many guesses in a row with zero digits in place cost a heart. */
  dryLimit: number;
  /** In blood mode, each lost heart cuts your clock by 20%. */
  bleed: boolean;
  /** Streaks earn skills (smoke, blindfold, jam) that players throw at rivals. */
  hexes: boolean;
  /** Everyone sees every guess and result. Off: you only see your own guesses and guesses at your vault. */
  openClues: boolean;
  /** Show the digit tracker and the count of codes that still fit. */
  assist: boolean;
  /** With 3+ players: choose a target each turn, or always attack the next player. */
  targeting: Targeting;
}

export const DEFAULT_RULES: Rules = {
  length: 4,
  minDigit: 0,
  maxDigit: 9,
  repeats: true,
  thinkTime: 0,
  blood: false,
  hearts: 3,
  dryLimit: 4,
  bleed: true,
  hexes: true,
  openClues: false,
  assist: true,
  targeting: 'free'
};

export interface Preset {
  id: string;
  name: string;
  blurb: string;
  rules: Partial<Rules>;
}

export const PRESETS: Preset[] = [
  { id: 'classic', name: 'Classic', blurb: 'Digits 0–9, no clock', rules: {} },
  { id: 'dice', name: 'Dice', blurb: 'Digits 1–6, 20 s clock', rules: { minDigit: 1, maxDigit: 6, thinkTime: 20 } },
  { id: 'blitz', name: 'Blitz', blurb: '10 s clock, 3 hearts', rules: { thinkTime: 10, blood: true, hearts: 3, dryLimit: 4 } },
  { id: 'bloodbath', name: 'Blood bath', blurb: '5 s clock, 2 hearts', rules: { thinkTime: 5, blood: true, hearts: 2, dryLimit: 3 } }
];

export const THINK_TIMES = [0, 30, 20, 10, 5];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number.isFinite(v) ? v : lo)));

/** Fill gaps and clamp every field so a bad or partial object can never break a match. */
export function normalizeRules(input: Partial<Rules> = {}): Rules {
  const r = { ...DEFAULT_RULES, ...input };
  const length = clamp(r.length, 3, 5);
  let minDigit = clamp(r.minDigit, 0, 8);
  let maxDigit = clamp(r.maxDigit, 1, 9);
  if (maxDigit <= minDigit) maxDigit = Math.min(9, minDigit + 1);
  if (maxDigit <= minDigit) minDigit = maxDigit - 1;
  const k = maxDigit - minDigit + 1;
  const repeats = k < length ? true : !!r.repeats;
  return {
    length,
    minDigit,
    maxDigit,
    repeats,
    thinkTime: clamp(r.thinkTime, 0, 120),
    blood: !!r.blood,
    hearts: clamp(r.hearts, 1, 5),
    dryLimit: clamp(r.dryLimit, 2, 8),
    bleed: !!r.bleed,
    hexes: !!r.hexes,
    openClues: !!r.openClues,
    assist: !!r.assist,
    targeting: r.targeting === 'ring' ? 'ring' : 'free'
  };
}

export const digitCount = (r: Rules) => r.maxDigit - r.minDigit + 1;

export function digitsOf(r: Rules): number[] {
  const out: number[] = [];
  for (let d = r.minDigit; d <= r.maxDigit; d++) out.push(d);
  return out;
}

/** Number of possible secret codes under these rules. */
export function secretCount(r: Rules): number {
  const k = digitCount(r);
  if (r.repeats) return k ** r.length;
  let n = 1;
  for (let i = 0; i < r.length; i++) n *= k - i;
  return n;
}

/** Seconds on the clock for a player who has lost `lost` hearts. */
export function turnSeconds(r: Rules, lost: number): number {
  if (!r.thinkTime) return 0;
  const scale = r.blood && r.bleed ? Math.pow(0.8, lost) : 1;
  return Math.max(3, Math.round(r.thinkTime * scale * 2) / 2);
}

/** Short uppercase tags for pills. */
export function rulesTags(r: Rules): string[] {
  const t = [`${r.length} digits`, `${r.minDigit}–${r.maxDigit}`];
  if (!r.repeats) t.push('No repeats');
  t.push(r.thinkTime ? `${r.thinkTime} s clock` : 'No clock');
  if (r.blood) t.push(`Blood ×${r.hearts}`);
  if (r.hexes) t.push('Skills');
  if (r.openClues) t.push('Open clues');
  return t;
}

export function matchName(players: number): string {
  return Array.from({ length: players }, () => '1').join('v');
}
