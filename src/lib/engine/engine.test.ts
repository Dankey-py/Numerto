import { describe, expect, it, vi } from 'vitest';
import { bestGuess, planThink, UNTIMED_CAP } from './bots';
import { candidates, getSpace, hits, isSecretValid, possibleDigits } from './codes';
import { hexForStreak, Match } from './match';
import { normalizeRules, secretCount, turnSeconds } from './rules';
import type { BotLevel, SeatSpec } from './types';

function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const human = (name: string): SeatSpec => ({ name, kind: 'human', owner: 'local' });
const bot = (b: BotLevel): SeatSpec => ({ name: b, kind: 'bot', bot: b, owner: 'local' });

/** A 2-player match where p0 moves first (seeded), both codes set. */
function duel(rules = {}, a = [4, 0, 2, 4], b = [1, 2, 3, 4]) {
  const m = new Match(rules, [human('A'), human('B')], { auto: false, rng: () => 0 });
  m.setSecret('p0', a);
  m.setSecret('p1', b);
  return m;
}

describe('feedback', () => {
  it('counts only digits in the exact place (examples from the brief)', () => {
    expect(hits([4, 4, 4, 4], [4, 0, 2, 4])).toBe(2);
    expect(hits([0, 4, 4, 2], [4, 0, 2, 4])).toBe(0);
    expect(hits([4, 0, 2, 4], [4, 0, 2, 4])).toBe(4);
  });
});

describe('rules and code space', () => {
  it('clamps and repairs bad rules', () => {
    const r = normalizeRules({ length: 9, minDigit: 5, maxDigit: 2, hearts: 0, repeats: false });
    expect(r.length).toBe(5);
    expect(r.maxDigit).toBeGreaterThan(r.minDigit);
    expect(r.hearts).toBe(1);
    // 2 digits cannot fill 5 slots without repeats
    expect(r.repeats).toBe(true);
  });

  it('sizes the space for custom digit ranges', () => {
    expect(secretCount(normalizeRules({ minDigit: 1, maxDigit: 6 }))).toBe(1296);
    expect(getSpace(normalizeRules({ repeats: false })).secrets.length).toBe(5040);
    expect(isSecretValid(normalizeRules({ repeats: false }), [1, 1, 2, 3])).toBe(false);
    expect(isSecretValid(normalizeRules({ minDigit: 1, maxDigit: 6 }), [0, 1, 2, 3])).toBe(false);
  });

  it('filters candidates and the digit tracker', () => {
    const r = normalizeRules({});
    const s = getSpace(r);
    const secret = [4, 0, 2, 4];
    const clues = [[1, 1, 1, 1], [4, 4, 4, 4], [0, 4, 4, 2], [4, 0, 9, 9]].map((code) => ({ code, hits: hits(code, secret) }));
    const C = candidates(s, clues);
    expect([...C].map((n) => s.code(n).join(''))).toContain('4024');
    for (const n of C) for (const c of clues) expect(hits(s.code(n), c.code)).toBe(c.hits);
    const grid = possibleDigits(s, C);
    expect(grid[0][1]).toBe(false); // 1111 scored 0, so no 1 anywhere
    expect(grid[0][4]).toBe(true);
  });

  it('shortens the clock as hearts are lost when bleed is on', () => {
    const r = normalizeRules({ thinkTime: 10, blood: true, bleed: true });
    expect(turnSeconds(r, 0)).toBe(10);
    expect(turnSeconds(r, 1)).toBe(8);
    expect(turnSeconds(r, 2)).toBe(6.5);
    expect(turnSeconds(normalizeRules({ thinkTime: 5, blood: true }), 9)).toBe(3);
  });
});

describe('match flow', () => {
  it('cracking the only rival wins a 1v1', () => {
    const m = duel();
    expect(m.state.phase).toBe('play');
    expect(m.state.current).toBe('p0');
    expect(m.guess('p1', 'p0', [4, 0, 2, 4])).toBe('Not your turn');
    expect(m.guess('p0', 'p1', [1, 2, 3, 4])).toBeNull();
    expect(m.state.phase).toBe('over');
    expect(m.state.winner).toBe('p0');
    expect(m.state.players[1].out).toBe('cracked');
  });

  it('blood mode: duds in a row cost a heart, and no hearts means out', () => {
    const m = duel({ blood: true, hearts: 1, dryLimit: 2 }, [4, 0, 2, 4], [1, 1, 1, 1]);
    m.guess('p0', 'p1', [9, 9, 9, 9]); // dud 1
    m.guess('p1', 'p0', [1, 2, 3, 5]); // B scores 0 too
    expect(m.state.players[0].dry).toBe(1);
    m.guess('p0', 'p1', [8, 8, 8, 8]); // dud 2: heart lost, bled out
    expect(m.state.players[0].out).toBe('bled');
    expect(m.state.phase).toBe('over');
    expect(m.state.winner).toBe('p1');
  });

  it('a timeout costs a heart in blood mode and shortens the next clock', () => {
    const m = new Match({ blood: true, hearts: 3, thinkTime: 10 }, [human('A'), human('B')], { auto: false, rng: () => 0, now: () => 0 });
    m.setSecret('p0', [1, 2, 3, 4]);
    m.setSecret('p1', [5, 6, 7, 8]);
    expect(m.state.turnMs).toBe(10000);
    m.timeout('p0');
    expect(m.state.players[0].hearts).toBe(2);
    m.guess('p1', 'p0', [0, 0, 0, 0]);
    expect(m.state.current).toBe('p0');
    expect(m.state.turnMs).toBe(8000);
  });

  it('holds the clock for pass and play until release', () => {
    const m = new Match({ thinkTime: 20 }, [human('A'), human('B')], { auto: false, rng: () => 0, now: () => 1000, hold: () => true });
    m.setSecret('p0', [1, 2, 3, 4]);
    m.setSecret('p1', [5, 6, 7, 8]);
    expect(m.state.waiting).toBe(true);
    expect(m.state.deadline).toBeNull();
    m.release('p0');
    expect(m.state.deadline).toBe(21000);
  });

  it('streaks earn skill balls; a thrown smoke hides the next result and freezes the streak', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 9, 11].map(hexForStreak)).toEqual([null, null, 'smoke', 'blind', 'jam', null, 'smoke', 'blind', 'jam']);
    const m = duel({}, [5, 5, 5, 5], [1, 2, 3, 4]);
    const [a, b] = m.state.players;
    for (let i = 0; i < 3; i++) {
      m.guess('p0', 'p1', [1, 0, 0, 0]);
      m.guess('p1', 'p0', [0, 0, 0, 0]);
    }
    expect(a.streak).toBe(3);
    expect(a.skills).toEqual(['smoke']);
    expect(b.smoke).toBe(0); // earned, not thrown yet
    expect(m.state.events.some((e) => e.type === 'skill' && e.who === 'p0' && e.hex === 'smoke' && e.kept)).toBe(true);

    expect(m.useSkill('p1', 0, 'p0')).toBe('Throw skills on your turn');
    expect(m.useSkill('p0', 0, 'p0')).toBe('Throw it at a rival');
    expect(m.useSkill('p0', 0, 'p1')).toBeNull();
    expect(a.skills).toEqual([]);
    expect(b.smoke).toBe(1);
    expect(m.state.current).toBe('p0'); // throwing does not end the turn
    expect(m.state.events.some((e) => e.type === 'hex' && e.hex === 'smoke' && e.by === 'p0' && e.target === 'p1')).toBe(true);

    m.guess('p0', 'p1', [1, 0, 0, 0]);
    m.guess('p1', 'p0', [5, 0, 0, 0]); // smoked: hidden from B, visible to A (the defender)
    const last = m.state.log.at(-1)!;
    expect(last.smoked).toBe(true);
    expect(m.view('p1').log.at(-1)!.hits).toBeNull();
    expect(m.view('p1').log.at(-1)!.hidden).toBe('smoke');
    expect(m.view('p0').log.at(-1)!.hits).toBe(1);
    expect(b.streak).toBe(0); // frozen, not raised
  });

  it('three balls at most, two rounds between throws; blindfold and jam land where aimed', () => {
    const m = duel({}, [5, 5, 5, 5], [1, 2, 3, 4]);
    const [a, b] = m.state.players;
    const round = () => {
      m.guess('p0', 'p1', [1, 0, 0, 0]);
      m.guess('p1', 'p0', [5, 0, 0, 0]);
    };
    for (let i = 0; i < 7; i++) round(); // A reaches streak 7: smoke, blind, jam kept, the 4th is lost
    expect(a.skills).toEqual(['smoke', 'blind', 'jam']);
    expect(m.state.events.some((e) => e.type === 'skill' && e.who === 'p0' && e.streak === 7 && !e.kept)).toBe(true);
    expect(m.state.round).toBe(8);

    expect(m.useSkill('p0', 1, 'p1')).toBeNull(); // blindfold
    const blinded = m.state.log.filter((g) => g.blind.includes('p1'));
    expect(blinded.length).toBe(1);
    expect(m.view('p1').log.find((g) => g.n === blinded[0].n)!.hidden).toBe('blind');
    expect(a.skillReady).toBe(10);
    expect(m.useSkill('p0', 0, 'p1')).toBe('Skills recharge: ready in 2 rounds');

    round();
    expect(m.useSkill('p0', 0, 'p1')).toBe('Skills recharge: ready in 1 round');
    round();
    expect(a.skills).toEqual(['smoke', 'jam', 'blind']); // streak 9 refilled the free slot
    expect(m.useSkill('p0', 1, 'p1')).toBeNull(); // jam
    expect(b.jam).toBe(1);
    m.guess('p0', 'p1', [1, 0, 0, 0]);
    expect(m.state.events.some((e) => e.type === 'skip' && e.who === 'p1')).toBe(true);
    expect(m.state.current).toBe('p0');
  });

  it('bots throw their skills at the vault they guess', () => {
    const m = new Match({}, [human('A'), bot('pro')], { auto: false, rng: () => 0 });
    m.setSecret('p0', [9, 8, 7, 6]);
    m.state.players[1].secret = [1, 2, 3, 4];
    m.state.players[1].skills = ['jam'];
    m.guess('p0', 'p1', [5, 5, 5, 5]);
    m.botTurn('p1');
    expect(m.state.players[1].skills).toEqual([]);
    expect(m.state.events.some((e) => e.type === 'hex' && e.hex === 'jam' && e.by === 'p1' && e.target === 'p0')).toBe(true);
    expect(m.state.events.some((e) => e.type === 'skip' && e.who === 'p0')).toBe(true);
    expect(m.state.current).toBe('p1');
  });

  it('private clues are hidden from third players, open clues are not', () => {
    for (const openClues of [false, true]) {
      const m = new Match({ openClues }, [human('A'), human('B'), human('C')], { auto: false, rng: () => 0 });
      m.setSecret('p0', [1, 1, 1, 1]);
      m.setSecret('p1', [2, 2, 2, 2]);
      m.setSecret('p2', [3, 3, 3, 3]);
      m.guess('p0', 'p1', [2, 0, 0, 0]);
      const third = m.view('p2').log[0];
      expect(third.hits).toBe(openClues ? 1 : null);
      expect(m.view('p1').log[0].hits).toBe(1);
      expect(m.view('p2').players[1].secret).toBeNull();
    }
  });

  it('three-way: last vault standing wins, places are assigned', () => {
    const m = new Match({}, [bot('mega'), bot('pro'), bot('noob')], { auto: false, rng: rng(7) });
    m.begin();
    let guard = 0;
    while (m.state.phase === 'play' && guard++ < 500) m.botTurn(m.state.current!);
    expect(m.state.phase).toBe('over');
    expect(m.state.players.map((p) => p.place).sort()).toEqual([1, 2, 3]);
  });
});

describe('bots', () => {
  function solve(level: BotLevel, games: number, seed: number, rules = {}) {
    const r = rng(seed);
    const turns: number[] = [];
    for (let g = 0; g < games; g++) {
      // A silent human target that never guesses back: the bot attacks every turn.
      const m = new Match(rules, [bot(level), human('wall')], { auto: false, rng: r });
      m.setSecret('p1', getSpace(m.state.rules).code(Math.floor(r() * getSpace(m.state.rules).secrets.length)));
      let guard = 0;
      while (m.state.phase === 'play' && guard++ < 400) {
        if (m.state.current === 'p0') m.botTurn('p0');
        else m.timeout('p1');
      }
      turns.push(m.state.players[0].guesses);
    }
    return turns.reduce((a, b) => a + b, 0) / games;
  }

  it('Mega Pro averages close to perfect play (~10 picks)', () => {
    const avg = solve('mega', 40, 11);
    expect(avg).toBeLessThan(11.5);
  });

  it('Pro and Noob are progressively weaker, Random still finishes', () => {
    const pro = solve('pro', 60, 12);
    const noob = solve('noob', 60, 13);
    const rand = solve('random', 15, 14);
    expect(pro).toBeLessThan(12.5);
    expect(noob).toBeGreaterThan(pro);
    expect(noob).toBeLessThan(22);
    expect(rand).toBeGreaterThan(noob);
  });

  it('works on small custom ranges and without repeats', () => {
    expect(solve('mega', 20, 15, { minDigit: 1, maxDigit: 6 })).toBeLessThan(8);
    expect(solve('pro', 20, 16, { repeats: false, length: 5 })).toBeLessThan(16);
  });

  it('bestGuess returns a candidate when two remain', () => {
    const s = getSpace(normalizeRules({}));
    const C = Int32Array.from([s.index([1, 2, 3, 4]), s.index([1, 2, 3, 5])]);
    expect([...C]).toContain(bestGuess(s, C));
  });
});

describe('bot thinking time', () => {
  const levels: BotLevel[] = ['random', 'noob', 'pro', 'mega'];
  const sample = (level: BotLevel, turnMs: number, n = 4000, seed = 7) => {
    const r = rng(seed);
    return Array.from({ length: n }, (_, i) => planThink(level, { turnMs, guesses: i % 8 }, r));
  };
  const rate = (plans: { miss: boolean }[]) => plans.filter((p) => p.miss).length / plans.length;

  it('untimed: nobody misses and no think drags past the cap', () => {
    for (const l of levels) {
      const plans = sample(l, 0);
      expect(rate(plans)).toBe(0);
      expect(Math.max(...plans.map((p) => p.delay))).toBeLessThanOrEqual(UNTIMED_CAP);
      expect(Math.min(...plans.map((p) => p.delay))).toBeGreaterThanOrEqual(450);
    }
  });

  it('a 30 s clock is plenty for everyone', () => {
    for (const l of levels) expect(rate(sample(l, 30000))).toBe(0);
  });

  it('on a 5 s clock Noob and Random sometimes run out of time; Pro and Mega always beat the buzzer', () => {
    const noob = rate(sample('noob', 5000));
    const random = rate(sample('random', 5000));
    expect(noob).toBeGreaterThan(0.03);
    expect(noob).toBeLessThan(0.25);
    expect(random).toBeGreaterThan(0.05);
    expect(random).toBeLessThan(0.35);
    for (const l of ['pro', 'mega'] as const) {
      const plans = sample(l, 5000);
      expect(rate(plans)).toBe(0);
      expect(Math.max(...plans.map((p) => p.delay))).toBeLessThanOrEqual(4400);
    }
    // A short clock hurts more than a medium one.
    expect(rate(sample('noob', 10000))).toBeLessThan(noob);
  });

  it('each level has its own pace: Mega is steady, Random is erratic', () => {
    const spread = (l: BotLevel) => {
      const logs = sample(l, 0).map((p) => Math.log(p.delay));
      const mean = logs.reduce((a, b) => a + b, 0) / logs.length;
      return Math.sqrt(logs.reduce((a, b) => a + (b - mean) ** 2, 0) / logs.length);
    };
    expect(spread('mega')).toBeLessThan(spread('pro'));
    expect(spread('pro')).toBeLessThan(spread('random'));
    const median = (l: BotLevel) => sample(l, 0).map((p) => p.delay).sort((a, b) => a - b)[2000];
    expect(median('mega')).toBeLessThan(median('noob'));
  });
});

describe('bots on the clock', () => {
  const table = (plan: { delay: number; miss: boolean; rushed: boolean }) => {
    const m = new Match({ thinkTime: 5 }, [human('A'), bot('noob')], { rng: () => 0, botThink: () => plan });
    m.setSecret('p0', [9, 8, 7, 6]);
    m.state.players[1].secret = [1, 2, 3, 4];
    return m;
  };

  it('a bot that loses track of time is timed out by the clock and the turn moves on', () => {
    vi.useFakeTimers();
    try {
      const m = table({ delay: 7000, miss: true, rushed: false });
      m.guess('p0', 'p1', [5, 5, 5, 5]);
      expect(m.state.current).toBe('p1');
      vi.advanceTimersByTime(5000);
      expect(m.state.events.some((e) => e.type === 'timeout' && e.who === 'p1')).toBe(true);
      expect(m.state.current).toBe('p0');
      expect(m.state.log.filter((g) => g.by === 'p1').length).toBe(0);
      m.destroy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('a rushed bot still gets its guess in before the buzzer', () => {
    vi.useFakeTimers();
    try {
      const m = table({ delay: 3000, miss: false, rushed: true });
      m.guess('p0', 'p1', [5, 5, 5, 5]);
      vi.advanceTimersByTime(3000);
      expect(m.state.log.filter((g) => g.by === 'p1').length).toBe(1);
      expect(m.state.events.some((e) => e.type === 'timeout')).toBe(false);
      m.destroy();
    } finally {
      vi.useRealTimers();
    }
  });
});
