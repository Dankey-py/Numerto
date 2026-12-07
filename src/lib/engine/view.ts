import type { GuessRec, MatchState, PlayerState, PlayerView, ViewGuess, ViewEvent, ViewPlayer } from './types';

/** What `viewer` may see of one guess. null viewer = a spectator (pass-and-play screen between turns). */
export function seeGuess(s: MatchState, g: GuessRec, viewer: string | null): ViewGuess {
  const base = { n: g.n, by: g.by, target: g.target, turn: g.turn };
  const full: ViewGuess = { ...base, code: g.code, hits: g.hits, hidden: null };
  if (s.phase === 'over') return full;
  // The defender always knows how a guess scores against their own code.
  if (viewer === g.target) return full;
  const blinded = viewer !== null && g.blind.includes(viewer);
  if (viewer === g.by) {
    if (g.smoked) return { ...base, code: g.code, hits: null, hidden: 'smoke' };
    if (blinded) return { ...base, code: g.code, hits: null, hidden: 'blind' };
    return full;
  }
  if (s.rules.openClues) {
    if (blinded) return { ...base, code: g.code, hits: null, hidden: 'blind' };
    return full;
  }
  return { ...base, code: null, hits: null, hidden: null };
}

function seePlayer(s: MatchState, p: PlayerState, viewer: string | null): ViewPlayer {
  const reveal = viewer === p.id || s.phase === 'over' || p.out === 'cracked';
  // Views are snapshots: copy arrays the engine mutates in place.
  return { ...p, skills: [...p.skills], secret: reveal ? p.secret : null, hasSecret: !!p.secret };
}

export function viewFor(s: MatchState, viewer: string | null, now: number): PlayerView {
  const events: ViewEvent[] = s.events.slice(-40).map((e) => {
    if (e.type !== 'guess') return e;
    const g = s.log[e.n - 1];
    return { type: 'guess', seq: e.seq, g: seeGuess(s, g, viewer) };
  });
  return {
    me: viewer,
    rules: s.rules,
    phase: s.phase,
    current: s.current,
    turn: s.turn,
    round: s.round,
    turnMs: s.turnMs,
    remainingMs: s.deadline === null ? null : Math.max(0, s.deadline - now),
    waiting: s.waiting,
    players: s.players.map((p) => seePlayer(s, p, viewer)),
    log: s.log.map((g) => seeGuess(s, g, viewer)),
    events,
    seq: s.seq,
    winner: s.winner
  };
}

/** The next living player after `pid` in seat order (ring targeting). */
export function ringTarget(players: { id: string; alive: boolean }[], pid: string): string | null {
  const i = players.findIndex((p) => p.id === pid);
  for (let k = 1; k < players.length; k++) {
    const q = players[(i + k) % players.length];
    if (q.alive && q.id !== pid) return q.id;
  }
  return null;
}
