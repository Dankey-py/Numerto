// One controller for every way to play: solo vs bots, pass and play, hosting online, or joining online.
// The host device runs the Match; guests only ever receive their own filtered view.
import { Match } from './engine/match';
import { DEFAULT_RULES, normalizeRules, type Rules } from './engine/rules';
import { BOT_INFO, type BotLevel, type PlayerState, type PlayerView, type SeatSpec } from './engine/types';
import { cleanRoomCode, hostRoom, joinRoom, type Conn, type HostLink } from './net/transport';

export type Mode = 'solo' | 'local' | 'host' | 'guest';
export type SeatKind = 'local' | 'bot' | 'open' | 'remote';

export interface LobbySeat {
  kind: SeatKind;
  name: string;
  bot: BotLevel;
  connected: boolean;
  owner: string;
  device: string;
}

export interface Lobby {
  room: string | null;
  rules: Rules;
  seats: LobbySeat[];
  started: boolean;
}

type GuestMsg =
  | { t: 'hello'; name: string; device: string }
  | { t: 'secret'; code: number[] }
  | { t: 'guess'; target: string; code: number[] }
  | { t: 'skill'; slot: number; target: string }
  | { t: 'ping' }
  | { t: 'bye' };

type HostMsg =
  | { t: 'welcome'; seat: number }
  | { t: 'full' }
  | { t: 'lobby'; lobby: Lobby }
  | { t: 'view'; view: PlayerView }
  | { t: 'error'; message: string }
  | { t: 'closed'; reason: string }
  | { t: 'pong' };

interface Guest {
  conn: Conn;
  seat: number;
  lastSeen: number;
}

const KEY = { name: 'numerto.name', rules: 'numerto.rules', device: 'numerto.device' };

function store(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

export function savedName(): string {
  return store()?.getItem(KEY.name) ?? '';
}

export function saveName(n: string) {
  store()?.setItem(KEY.name, cleanName(n));
}

function loadRules(): Rules {
  try {
    return normalizeRules(JSON.parse(store()?.getItem(KEY.rules) ?? '{}'));
  } catch {
    return { ...DEFAULT_RULES };
  }
}

/** Per tab, so two tabs in one browser count as two players; survives a reload so you can rejoin. */
function deviceId(): string {
  try {
    let id = sessionStorage.getItem(KEY.device);
    if (!id) {
      id = Math.random().toString(36).slice(2, 12);
      sessionStorage.setItem(KEY.device, id);
    }
    return id;
  } catch {
    return Math.random().toString(36).slice(2, 12);
  }
}

export function cleanName(n: unknown): string {
  return String(n ?? '')
    .replace(/[\u0000-\u001f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 16);
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export const seat = {
  local: (name: string): LobbySeat => ({ kind: 'local', name, bot: 'pro', connected: true, owner: 'local', device: '' }),
  bot: (bot: BotLevel): LobbySeat => ({ kind: 'bot', name: BOT_INFO[bot].name, bot, connected: true, owner: 'local', device: '' }),
  open: (): LobbySeat => ({ kind: 'open', name: 'Open seat', bot: 'pro', connected: false, owner: '', device: '' })
};

function freshLobby(mode: Mode): Lobby {
  const me = savedName() || 'You';
  const seats =
    mode === 'solo'
      ? [seat.local(me), seat.bot('noob')]
      : mode === 'local'
        ? [seat.local('Player 1'), seat.local('Player 2')]
        : mode === 'host'
          ? [seat.local(me), seat.open()]
          : [];
  return { room: null, rules: loadRules(), seats, started: false };
}

class GameSession {
  mode = $state<Mode>('solo');
  lobby = $state<Lobby>(freshLobby('solo'));
  view = $state.raw<PlayerView | null>(null);
  viewAt = $state(0);
  curtain = $state<{ pid: string; name: string; why: 'secret' | 'turn' } | null>(null);
  passTo = $state<{ pid: string; name: string } | null>(null);
  net = $state<'off' | 'opening' | 'open' | 'joining' | 'joined' | 'lost'>('off');
  error = $state<string | null>(null);
  notice = $state<{ text: string; at: number } | null>(null);
  mySeat = $state(-1);
  hotseat = $state(false);

  private match: Match | null = null;
  private unsub: (() => void) | null = null;
  private link: HostLink | null = null;
  private guests = new Map<string, Guest>();
  private conn: Conn | null = null;
  private revealed: string | null = null;
  private beat: ReturnType<typeof setInterval> | null = null;
  private lastHost = 0;

  get isHost() {
    return this.mode !== 'guest';
  }

  // ---------------- setup ----------------

  setup(mode: Mode) {
    this.leave();
    this.mode = mode;
    this.lobby = freshLobby(mode);
    if (mode === 'host') void this.openRoom();
  }

  /** Call after any change to lobby seats or rules. */
  touch() {
    this.lobby.rules = normalizeRules(this.lobby.rules);
    store()?.setItem(KEY.rules, JSON.stringify(this.lobby.rules));
    this.broadcastLobby();
  }

  setRules(patch: Partial<Rules>) {
    this.lobby.rules = normalizeRules({ ...this.lobby.rules, ...patch });
    this.touch();
  }

  addSeat() {
    const S = this.lobby.seats;
    if (S.length >= 4) return;
    if (this.mode === 'local') S.push(seat.local(`Player ${S.length + 1}`));
    else if (this.mode === 'host') S.push(seat.open());
    else S.push(seat.bot((['noob', 'pro', 'random', 'mega'] as BotLevel[])[S.length % 4]));
    this.touch();
  }

  removeSeat(i: number) {
    const S = this.lobby.seats;
    if (S.length <= 2 || i === 0) return;
    this.kick(S[i]);
    S.splice(i, 1);
    this.touch();
  }

  setSeatKind(i: number, kind: SeatKind) {
    const s = this.lobby.seats[i];
    if (!s || i === 0 || s.kind === kind) return;
    this.kick(s);
    const bot = s.bot;
    this.lobby.seats[i] = kind === 'bot' ? seat.bot(bot) : kind === 'open' ? seat.open() : seat.local(`Player ${i + 1}`);
    this.touch();
  }

  setBot(i: number, level: BotLevel) {
    const s = this.lobby.seats[i];
    if (!s || s.kind !== 'bot') return;
    this.lobby.seats[i] = seat.bot(level);
    this.touch();
  }

  fillOpenWithBots() {
    this.lobby.seats.forEach((s, i) => {
      if (s.kind === 'open') this.lobby.seats[i] = seat.bot((['noob', 'pro', 'random'] as BotLevel[])[i % 3]);
    });
    this.touch();
  }

  private kick(s: LobbySeat) {
    if (s.kind !== 'remote') return;
    const g = this.guests.get(s.owner);
    if (g) {
      g.seat = -1;
      g.conn.send({ t: 'closed', reason: 'The host gave your seat to someone else.' } satisfies HostMsg);
      setTimeout(() => g.conn.close(), 200);
    }
  }

  get canStart(): string | null {
    if (this.mode === 'guest') return 'Only the host can start';
    if (this.lobby.seats.some((s) => s.kind === 'open')) return 'Waiting for players to fill the open seats';
    if (this.mode === 'host' && this.net !== 'open') return 'Opening the room…';
    return null;
  }

  // ---------------- running a match (host side) ----------------

  start() {
    if (this.canStart) {
      this.error = this.canStart;
      return;
    }
    this.error = null;
    const L = this.lobby;
    if (this.mode === 'solo' || this.mode === 'host') saveName(L.seats[0].name);
    const used = new Map<string, number>();
    const specs: SeatSpec[] = L.seats.map((s) => {
      const base = cleanName(s.name) || (s.kind === 'bot' ? BOT_INFO[s.bot].name : 'Player');
      const n = (used.get(base) ?? 0) + 1;
      used.set(base, n);
      return {
        name: n > 1 ? `${base} ${n}` : base,
        kind: s.kind === 'bot' ? 'bot' : 'human',
        bot: s.bot,
        owner: s.kind === 'remote' ? s.owner : 'local'
      };
    });
    this.unsub?.();
    this.match?.destroy();
    const hot = L.seats.filter((s) => s.kind === 'local').length > 1;
    this.hotseat = hot;
    this.revealed = null;
    const m = new Match(L.rules, specs, {
      hold: (p) => hot && p.owner === 'local',
      botDelay: (p) => this.botDelay(p)
    });
    this.match = m;
    this.unsub = m.subscribe(() => this.refresh());
    L.started = true;
    this.broadcastLobby();
    m.begin();
  }

  private botDelay(_p: PlayerState) {
    const s = this.match?.state;
    const watching = s?.players.some((q) => q.kind === 'human' && q.alive && !q.autopilot);
    return watching ? 1100 + Math.random() * 1300 : 500;
  }

  private refresh() {
    const m = this.match;
    if (!m) return;
    const s = m.state;
    for (const g of this.guests.values()) {
      if (g.seat >= 0 && this.lobby.seats[g.seat]?.owner === g.conn.id) g.conn.send({ t: 'view', view: m.view('p' + g.seat) } satisfies HostMsg);
    }
    const locals = s.players.filter((p) => p.owner === 'local' && p.kind === 'human');
    let viewer: string | null = locals[0]?.id ?? null;
    let curtain: GameSession['curtain'] = null;
    let passTo: GameSession['passTo'] = null;
    if (this.hotseat) {
      viewer = this.revealed;
      if (s.phase === 'setcode') {
        const next = locals.find((p) => !p.secret && p.alive);
        if (!next) viewer = null;
        else if (this.revealed !== next.id) {
          curtain = { pid: next.id, name: next.name, why: 'secret' };
          viewer = null;
        }
      } else if (s.phase === 'play') {
        const cur = s.current ? m.player(s.current) : undefined;
        if (cur && cur.owner === 'local' && cur.kind === 'human' && !cur.autopilot && this.revealed !== cur.id) {
          if (this.revealed) passTo = { pid: cur.id, name: cur.name };
          else curtain = { pid: cur.id, name: cur.name, why: 'turn' };
        }
      }
    }
    this.curtain = curtain;
    this.passTo = passTo;
    this.view = m.view(viewer);
    this.viewAt = performance.now();
    // The right person already has the device (they just set their code, or only bots moved since): start their clock.
    if (this.hotseat && s.phase === 'play' && s.waiting && s.current && s.current === this.revealed) {
      const pid = s.current;
      queueMicrotask(() => this.match?.release(pid));
    }
  }

  /** Pass and play: the current player hands the device over. */
  passDevice() {
    this.revealed = null;
    this.refresh();
  }

  /** Pass and play: the named player has the device and reveals their screen. */
  reveal() {
    const c = this.curtain;
    if (!c) return;
    this.revealed = c.pid;
    this.match?.release(c.pid);
    this.refresh();
  }

  hideScreen() {
    this.revealed = null;
    this.refresh();
  }

  submitSecret(code: number[]): string | null {
    if (this.mode === 'guest') {
      this.conn?.send({ t: 'secret', code } satisfies GuestMsg);
      return null;
    }
    const me = this.view?.me;
    if (!this.match || !me) return 'Not your seat';
    return this.match.setSecret(me, code);
  }

  submitGuess(target: string, code: number[]): string | null {
    if (this.mode === 'guest') {
      this.conn?.send({ t: 'guess', target, code } satisfies GuestMsg);
      return null;
    }
    const me = this.view?.me;
    if (!this.match || !me) return 'Not your seat';
    return this.match.guess(me, target, code);
  }

  throwSkill(slot: number, target: string): string | null {
    if (this.mode === 'guest') {
      this.conn?.send({ t: 'skill', slot, target } satisfies GuestMsg);
      return null;
    }
    const me = this.view?.me;
    if (!this.match || !me) return 'Not your seat';
    return this.match.useSkill(me, slot, target);
  }

  rematch() {
    if (this.mode === 'guest') return;
    this.start();
  }

  /** Host: leave the finished match and go back to the lobby to change seats or rules. */
  backToLobby() {
    if (this.mode === 'guest') return;
    this.unsub?.();
    this.match?.destroy();
    this.match = null;
    this.view = null;
    this.curtain = this.passTo = null;
    this.lobby.started = false;
    this.broadcastLobby();
  }

  leave() {
    this.unsub?.();
    this.unsub = null;
    this.match?.destroy();
    this.match = null;
    if (this.link) {
      const gs = [...this.guests.values()];
      this.guests.clear();
      for (const g of gs) {
        g.conn.send({ t: 'closed', reason: 'The host closed the room.' } satisfies HostMsg);
        setTimeout(() => g.conn.close(), 150);
      }
      const l = this.link;
      this.link = null;
      setTimeout(() => l.close(), 250);
    }
    if (this.conn) {
      const c = this.conn;
      this.conn = null;
      c.send({ t: 'bye' } satisfies GuestMsg);
      setTimeout(() => c.close(), 100);
    }
    this.stopBeat();
    this.view = null;
    this.curtain = this.passTo = null;
    this.net = 'off';
    this.error = null;
    this.notice = null;
    this.revealed = null;
    this.mySeat = -1;
    this.hotseat = false;
  }

  // ---------------- hosting online ----------------

  async openRoom() {
    if (this.link || this.net === 'opening') return;
    this.net = 'opening';
    this.error = null;
    try {
      const link = await hostRoom();
      if (this.mode !== 'host') {
        link.close();
        return;
      }
      this.link = link;
      this.lobby.room = link.code;
      this.net = 'open';
      link.onConn((c) => this.onGuestConn(c));
      this.startBeat();
    } catch (e) {
      this.net = 'off';
      this.error = msg(e);
    }
  }

  private onGuestConn(c: Conn) {
    const g: Guest = { conn: c, seat: -1, lastSeen: Date.now() };
    this.guests.set(c.id, g);
    c.onMessage((m) => this.onGuestMsg(g, m));
    c.onClose(() => this.onGuestGone(g));
  }

  private onGuestMsg(g: Guest, m: GuestMsg) {
    g.lastSeen = Date.now();
    if (!m || typeof m !== 'object') return;
    const L = this.lobby;
    const pid = 'p' + g.seat;
    switch (m.t) {
      case 'ping':
        g.conn.send({ t: 'pong' } satisfies HostMsg);
        return;
      case 'hello': {
        if (g.seat >= 0) return;
        const name = cleanName(m.name) || 'Guest';
        const device = String(m.device ?? '').slice(0, 40);
        let i = L.seats.findIndex((s) => s.kind === 'remote' && s.device === device && !s.connected);
        if (i < 0 && !L.started) i = L.seats.findIndex((s) => s.kind === 'open');
        if (i < 0) {
          g.conn.send((L.started ? { t: 'closed', reason: 'This match has already started.' } : { t: 'full' }) satisfies HostMsg);
          setTimeout(() => g.conn.close(), 300);
          return;
        }
        L.seats[i] = { kind: 'remote', name, bot: L.seats[i].bot, connected: true, owner: g.conn.id, device };
        g.seat = i;
        g.conn.send({ t: 'welcome', seat: i } satisfies HostMsg);
        this.broadcastLobby();
        if (this.match) {
          this.match.setAutopilot('p' + i, false);
          g.conn.send({ t: 'view', view: this.match.view('p' + i) } satisfies HostMsg);
        }
        return;
      }
      case 'secret':
        if (g.seat >= 0 && this.match) {
          const e = this.match.setSecret(pid, Array.isArray(m.code) ? m.code.map(Number) : []);
          if (e) g.conn.send({ t: 'error', message: e } satisfies HostMsg);
        }
        return;
      case 'guess':
        if (g.seat >= 0 && this.match) {
          const e = this.match.guess(pid, String(m.target), Array.isArray(m.code) ? m.code.map(Number) : []);
          if (e) g.conn.send({ t: 'error', message: e } satisfies HostMsg);
        }
        return;
      case 'skill':
        if (g.seat >= 0 && this.match) {
          const e = this.match.useSkill(pid, Number(m.slot), String(m.target));
          if (e) g.conn.send({ t: 'error', message: e } satisfies HostMsg);
        }
        return;
      case 'bye':
        g.conn.close();
        return;
    }
  }

  private onGuestGone(g: Guest) {
    this.guests.delete(g.conn.id);
    if (g.seat < 0) return;
    const s = this.lobby.seats[g.seat];
    if (!s || s.owner !== g.conn.id) return;
    if (!this.lobby.started) this.lobby.seats[g.seat] = seat.open();
    else {
      s.connected = false;
      this.match?.setAutopilot('p' + g.seat, true);
    }
    this.broadcastLobby();
  }

  private broadcastLobby() {
    if (!this.link) return;
    const snap = $state.snapshot(this.lobby) as Lobby;
    for (const g of this.guests.values()) if (g.seat >= 0) g.conn.send({ t: 'lobby', lobby: snap } satisfies HostMsg);
  }

  // ---------------- joining online ----------------

  async join(codeRaw: string, name: string): Promise<boolean> {
    this.leave();
    this.mode = 'guest';
    this.lobby = freshLobby('guest');
    const code = cleanRoomCode(codeRaw);
    if (code.length < 4) {
      this.error = 'Enter the room code from the host';
      return false;
    }
    const nm = cleanName(name) || 'Guest';
    saveName(nm);
    this.net = 'joining';
    this.error = null;
    try {
      const c = await joinRoom(code);
      if (this.mode !== 'guest' || this.net !== 'joining') {
        c.close();
        return false;
      }
      this.conn = c;
      this.net = 'joined';
      this.lobby.room = code;
      c.onMessage((m) => this.onHostMsg(m));
      c.onClose(() => this.onHostGone());
      c.send({ t: 'hello', name: nm, device: deviceId() } satisfies GuestMsg);
      this.lastHost = Date.now();
      this.startBeat();
      return true;
    } catch (e) {
      this.net = 'off';
      this.error = msg(e);
      return false;
    }
  }

  private onHostMsg(m: HostMsg) {
    this.lastHost = Date.now();
    if (!m || typeof m !== 'object') return;
    switch (m.t) {
      case 'welcome':
        this.mySeat = m.seat;
        return;
      case 'full':
        this.error = 'That room is full.';
        this.dropConn('lost');
        return;
      case 'lobby':
        this.lobby = m.lobby;
        if (!m.lobby.started) this.view = null;
        return;
      case 'view':
        this.view = m.view;
        this.viewAt = performance.now();
        return;
      case 'error':
        this.notice = { text: m.message, at: performance.now() };
        return;
      case 'closed':
        this.error = m.reason;
        this.dropConn('lost');
        return;
    }
  }

  private dropConn(state: 'lost' | 'off') {
    const c = this.conn;
    this.conn = null;
    this.net = state;
    this.stopBeat();
    c?.close();
  }

  private onHostGone() {
    if (this.mode === 'guest' && this.conn) {
      this.conn = null;
      this.net = 'lost';
      this.stopBeat();
      this.error = this.error ?? 'Lost the connection to the host.';
    }
  }

  // ---------------- heartbeat ----------------

  private startBeat() {
    this.stopBeat();
    this.beat = setInterval(() => {
      const now = Date.now();
      if (this.mode === 'guest' && this.conn) {
        this.conn.send({ t: 'ping' } satisfies GuestMsg);
        if (now - this.lastHost > 16000) this.conn.close();
      }
      if (this.link) for (const g of [...this.guests.values()]) if (now - g.lastSeen > 16000) g.conn.close();
    }, 4000);
  }

  private stopBeat() {
    if (this.beat) clearInterval(this.beat);
    this.beat = null;
  }
}

export const session = new GameSession();
