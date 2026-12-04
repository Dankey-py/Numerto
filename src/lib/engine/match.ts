// The authoritative match. Runs on the host device only; everyone else receives filtered views.
import { decideBotMove } from './bots';
import { hits, isGuessValid, isSecretValid, randomSecret, type Code } from './codes';
import { normalizeRules, turnSeconds, type Rules } from './rules';
import type { EventBody, GuessRec, Hex, MatchEvent, MatchState, OutReason, PlayerState, PlayerView, SeatSpec } from './types';
import { ringTarget, viewFor } from './view';

export interface MatchOptions {
  rng?: () => number;
  now?: () => number;
  /** Run clocks and bot turns on timers. Turn off in tests and drive the match by hand. */
  auto?: boolean;
  /** Return true to hold the clock at the start of this player's turn until release() (pass and play). */
  hold?: (p: PlayerState) => boolean;
  /** How long a bot "thinks", in ms. */
  botDelay?: (p: PlayerState) => number;
}

/** Streak ladder: 3 smoke, 4 blindfold, 5 jam, then one more hex every second pick. */
export function hexForStreak(streak: number): Hex | null {
  if (streak === 3) return 'smoke';
  if (streak === 4) return 'blind';
  if (streak === 5) return 'jam';
  if (streak >= 7 && streak % 2 === 1) return (['smoke', 'blind', 'jam'] as const)[((streak - 7) / 2) % 3];
  return null;
}

export class Match {
  readonly state: MatchState;
  private subs = new Set<(s: MatchState) => void>();
  private clockTimer: ReturnType<typeof setTimeout> | null = null;
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private rng: () => number;
  private now: () => number;
  private auto: boolean;
  private holdFn: (p: PlayerState) => boolean;
  private botDelay: (p: PlayerState) => number;
  private dead = false;

  constructor(rules: Partial<Rules>, seats: SeatSpec[], opts: MatchOptions = {}) {
    this.rng = opts.rng ?? Math.random;
    this.now = opts.now ?? Date.now;
    this.auto = opts.auto ?? true;
    this.holdFn = opts.hold ?? (() => false);
    this.botDelay = opts.botDelay ?? (() => 900 + this.rng() * 1100);
    const r = normalizeRules(rules);
    if (seats.length < 2 || seats.length > 4) throw new Error('A match needs 2 to 4 seats');
    this.state = {
      rules: r,
      phase: 'setcode',
      players: seats.map((s, i) => ({
        id: 'p' + i,
        seat: i,
        name: s.name,
        kind: s.kind,
        bot: s.kind === 'bot' ? (s.bot ?? 'pro') : null,
        owner: s.owner,
        secret: s.kind === 'bot' ? randomSecret(r, this.rng) : null,
        hearts: r.blood ? r.hearts : 0,
        lost: 0,
        dry: 0,
        streak: 0,
        best: 0,
        alive: true,
        out: null,
        outBy: null,
        place: null,
        smoke: 0,
        jam: 0,
        guesses: 0,
        autopilot: false
      })),
      current: null,
      turn: 0,
      round: 0,
      firstSeat: 0,
      log: [],
      events: [],
      seq: 0,
      deadline: null,
      turnMs: 0,
      waiting: false,
      winner: null
    };
  }

  // ---------- plumbing ----------

  subscribe(fn: (s: MatchState) => void): () => void {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }

  view(viewer: string | null): PlayerView {
    return viewFor(this.state, viewer, this.now());
  }

  player(id: string): PlayerState | undefined {
    return this.state.players.find((p) => p.id === id);
  }

  destroy() {
    this.dead = true;
    this.clearTimers();
    this.subs.clear();
  }

  private emit() {
    for (const fn of [...this.subs]) fn(this.state);
  }

  private push(e: EventBody) {
    const ev = { ...e, seq: ++this.state.seq } as MatchEvent;
    this.state.events.push(ev);
    if (this.state.events.length > 240) this.state.events.splice(0, 40);
  }

  private clearTimers() {
    if (this.clockTimer) clearTimeout(this.clockTimer);
    if (this.botTimer) clearTimeout(this.botTimer);
    this.clockTimer = this.botTimer = null;
  }

  private isBotDriven(p: PlayerState) {
    return p.kind === 'bot' || p.autopilot;
  }

  // ---------- setup ----------

  /** Start the match if every seat already has a code (for example an all-bot table). */
  begin() {
    if (this.state.phase === 'setcode' && this.state.players.every((p) => p.secret || !p.alive)) this.startPlay();
    this.emit();
  }

  setSecret(pid: string, code: Code): string | null {
    const s = this.state;
    const p = this.player(pid);
    if (!p) return 'No such player';
    if (s.phase !== 'setcode') return 'Codes are already locked';
    if (!isSecretValid(s.rules, code)) return s.rules.repeats ? 'Use one digit per slot from the keypad' : 'No repeated digits in this match';
    p.secret = [...code];
    if (s.players.every((q) => q.secret || !q.alive)) this.startPlay();
    this.emit();
    return null;
  }

  private startPlay() {
    const s = this.state;
    s.phase = 'play';
    const alive = s.players.filter((p) => p.alive);
    const first = alive[Math.floor(this.rng() * alive.length)];
    s.firstSeat = first.seat;
    s.round = 1;
    this.push({ type: 'start', first: first.id });
    this.beginTurn(first);
  }

  // ---------- turns ----------

  private beginTurn(p: PlayerState) {
    const s = this.state;
    s.current = p.id;
    s.turn++;
    this.push({ type: 'turn', who: p.id, turn: s.turn, round: s.round });
    s.turnMs = turnSeconds(s.rules, p.lost) * 1000;
    s.deadline = null;
    s.waiting = false;
    if (s.turnMs > 0) {
      if (!this.isBotDriven(p) && this.holdFn(p)) s.waiting = true;
      else s.deadline = this.now() + s.turnMs;
    }
    this.schedule();
  }

  /** Pass and play: start the clock once the player has the device and has revealed their screen. */
  release(pid: string) {
    const s = this.state;
    if (s.phase !== 'play' || s.current !== pid || !s.waiting) return;
    s.waiting = false;
    s.deadline = this.now() + s.turnMs;
    this.schedule();
    this.emit();
  }

  private schedule() {
    this.clearTimers();
    if (!this.auto || this.dead) return;
    const s = this.state;
    if (s.phase !== 'play' || !s.current) return;
    const p = this.player(s.current)!;
    if (s.deadline !== null) {
      const who = p.id;
      this.clockTimer = setTimeout(() => this.timeout(who), Math.max(0, s.deadline - this.now()));
    }
    if (this.isBotDriven(p)) {
      let delay = this.botDelay(p);
      if (s.turnMs) delay = Math.min(delay, Math.max(250, s.turnMs - 600));
      this.botTimer = setTimeout(() => this.botTurn(p.id), delay);
    }
  }

  /** Let a bot (or an autopiloted seat) take its turn now. */
  botTurn(pid: string) {
    const s = this.state;
    if (s.phase !== 'play' || s.current !== pid) return;
    const mv = decideBotMove(s, pid, this.rng);
    this.guess(pid, mv.target, mv.code);
  }

  guess(pid: string, targetId: string, code: Code): string | null {
    const s = this.state;
    if (s.phase !== 'play') return 'The match is not running';
    if (s.current !== pid) return 'Not your turn';
    const p = this.player(pid)!;
    if (!isGuessValid(s.rules, code)) return 'Fill every slot first';
    let tid = targetId;
    if (s.rules.targeting === 'ring' || s.players.filter((q) => q.alive).length === 2) tid = ringTarget(s.players, pid) ?? targetId;
    const t = this.player(tid);
    if (!t || !t.alive || t.id === pid) return 'Pick a rival vault to guess';
    this.clearTimers();
    this.resolve(p, t, code);
    return null;
  }

  private resolve(p: PlayerState, t: PlayerState, code: Code) {
    const s = this.state;
    const L = s.rules.length;
    const h = hits(code, t.secret!);
    const smoked = p.smoke > 0 && h < L;
    if (p.smoke > 0) p.smoke--;
    const rec: GuessRec = { n: s.log.length + 1, by: p.id, target: t.id, code: [...code], hits: h, smoked, blind: [], turn: s.turn };
    s.log.push(rec);
    p.guesses++;
    this.push({ type: 'guess', n: rec.n });

    let scored = false;
    if (h === L) {
      p.streak++;
      p.dry = 0;
      scored = true;
      this.eliminate(t, 'cracked', p.id);
    } else if (!smoked) {
      if (h > 0) {
        p.streak++;
        p.dry = 0;
        scored = true;
      } else {
        p.streak = 0;
        p.dry++;
        if (s.rules.blood && p.dry >= s.rules.dryLimit) {
          p.dry = 0;
          this.loseHeart(p, 'dry');
        }
      }
    }
    p.best = Math.max(p.best, p.streak);

    if (scored && s.rules.hexes && p.alive) {
      const hex = hexForStreak(p.streak);
      const victim = t.alive ? t : this.player(ringTarget(s.players, p.id) ?? '');
      if (hex && victim && victim.alive && victim.id !== p.id) this.applyHex(hex, p, victim);
    }

    if (!this.checkOver()) this.advance(p);
    this.emit();
  }

  private applyHex(hex: Hex, by: PlayerState, victim: PlayerState) {
    const s = this.state;
    let kind = hex;
    if (kind === 'blind') {
      const pool = s.log.filter((g) => g.by === victim.id && !g.smoked && !g.blind.includes(victim.id) && g.hits < s.rules.length);
      const aimed = pool.filter((g) => g.target === by.id);
      const from = aimed.length ? aimed : pool;
      if (from.length) from[Math.floor(this.rng() * from.length)].blind.push(victim.id);
      else kind = 'smoke';
    }
    if (kind === 'smoke') victim.smoke++;
    if (kind === 'jam') victim.jam++;
    this.push({ type: 'hex', hex: kind, by: by.id, target: victim.id, streak: by.streak });
  }

  private loseHeart(p: PlayerState, reason: 'dry' | 'timeout') {
    p.hearts = Math.max(0, p.hearts - 1);
    p.lost++;
    this.push({ type: 'heart', who: p.id, hearts: p.hearts, reason });
    if (p.hearts === 0) this.eliminate(p, 'bled', null);
  }

  private eliminate(p: PlayerState, reason: OutReason, by: string | null) {
    if (!p.alive) return;
    p.alive = false;
    p.out = reason;
    p.outBy = by;
    p.smoke = p.jam = 0;
    p.place = this.state.players.filter((q) => q.alive).length + 1;
    this.push({ type: 'out', who: p.id, reason, by });
  }

  private checkOver(): boolean {
    const s = this.state;
    const alive = s.players.filter((p) => p.alive);
    if (alive.length > 1) return false;
    s.phase = 'over';
    s.winner = alive[0]?.id ?? null;
    if (alive[0]) alive[0].place = 1;
    s.current = null;
    s.deadline = null;
    s.waiting = false;
    this.clearTimers();
    this.push({ type: 'over', winner: s.winner });
    return true;
  }

  private advance(from: PlayerState) {
    const s = this.state;
    const n = s.players.length;
    let i = from.seat;
    for (let guard = 0; guard < n * 6; guard++) {
      i = (i + 1) % n;
      if (i === s.firstSeat) s.round++;
      const q = s.players[i];
      if (!q.alive) continue;
      if (q.jam > 0) {
        q.jam--;
        this.push({ type: 'skip', who: q.id });
        continue;
      }
      this.beginTurn(q);
      return;
    }
  }

  timeout(pid: string) {
    const s = this.state;
    if (s.phase !== 'play' || s.current !== pid) return;
    this.clearTimers();
    const p = this.player(pid)!;
    p.streak = 0;
    this.push({ type: 'timeout', who: pid });
    if (s.rules.blood) this.loseHeart(p, 'timeout');
    if (!this.checkOver()) this.advance(p);
    this.emit();
  }

  /** A person left: a bot plays their seat so the match can go on. */
  setAutopilot(pid: string, on: boolean) {
    const s = this.state;
    const p = this.player(pid);
    if (!p || p.kind === 'bot') return;
    p.autopilot = on;
    if (on && s.phase === 'setcode' && !p.secret) {
      this.setSecret(pid, randomSecret(s.rules, this.rng));
      return;
    }
    if (s.phase === 'play' && s.current === pid) {
      if (s.waiting) {
        s.waiting = false;
        s.deadline = this.now() + s.turnMs;
      }
      this.schedule();
    }
    this.emit();
  }

  /** Drop a seat entirely (a guest left before codes were set): treated as bled out. */
  forfeit(pid: string) {
    const p = this.player(pid);
    if (!p || !p.alive || this.state.phase === 'over') return;
    const wasCurrent = this.state.current === pid;
    this.eliminate(p, 'bled', null);
    if (!this.checkOver()) {
      if (this.state.phase === 'setcode' && this.state.players.every((q) => q.secret || !q.alive)) this.startPlay();
      else if (wasCurrent && this.state.phase === 'play') {
        this.clearTimers();
        this.advance(p);
      }
    }
    this.emit();
  }
}
