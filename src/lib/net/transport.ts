// Room transport. Online play tries a direct WebRTC link through PeerJS first, and falls back to an
// encrypted relay over public Nostr relays (relay.ts) when the two networks can't connect directly.
// Both work on static hosting like GitHub Pages.
// URL switches for testing: ?net=bc (two tabs of one browser, no network), ?net=direct (WebRTC only),
// ?net=relay (relay only).

export interface Conn {
  id: string;
  send(msg: unknown): void;
  onMessage(fn: (msg: any) => void): void;
  onClose(fn: () => void): void;
  close(): void;
}

export interface HostLink {
  code: string;
  onConn(fn: (c: Conn) => void): void;
  close(): void;
}

export type NetKind = 'auto' | 'direct' | 'relay' | 'bc';

export function netKind(): NetKind {
  try {
    const v = new URLSearchParams(location.search).get('net');
    return v === 'bc' || v === 'direct' || v === 'relay' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

// STUN lets each browser learn its public address so two networks can meet directly. PeerJS's
// default list is Google's server only, which some networks block, and its TURN relays are gone.
const ICE: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.cloudflare.com:3478' },
    { urls: 'stun:global.stun.twilio.com:3478' },
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun.miwifi.com:3478' }
  ]
};

// How long a guest waits for a direct link before also trying the relay.
const DIRECT_HEAD_START = 4000;

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const PREFIX = 'numerto-v1-';

export function newRoomCode(len = 5): string {
  let s = '';
  const buf = new Uint32Array(len);
  crypto.getRandomValues(buf);
  for (let i = 0; i < len; i++) s += ALPHABET[buf[i] % ALPHABET.length];
  return s;
}

export function cleanRoomCode(s: string): string {
  return s
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/[IL]/g, '1')
    .replace(/O/g, '0')
    .split('')
    .filter((c) => ALPHABET.includes(c))
    .join('')
    .slice(0, 6);
}

export function hostRoom(kind: NetKind = netKind()): Promise<HostLink> {
  if (kind === 'bc') return Promise.resolve(bcHost());
  if (kind === 'direct') return peerHost();
  return hybridHost(kind === 'relay');
}

export function joinRoom(code: string, kind: NetKind = netKind()): Promise<Conn> {
  if (kind === 'bc') return bcJoin(code);
  if (kind === 'direct') return peerJoin(code);
  if (kind === 'relay') return import('./relay').then((m) => m.relayJoin(code));
  return hybridJoin(code);
}

// ---------------- direct + relay ----------------

// The host listens on both paths under one room code. PeerJS claims the code first (it rejects
// duplicates); if its server can't be reached, the room runs on the relay alone.
async function hybridHost(relayOnly: boolean): Promise<HostLink> {
  let direct: HostLink | null = null;
  let directErr: unknown = null;
  if (!relayOnly) {
    try {
      direct = await peerHost();
    } catch (e) {
      directErr = e;
    }
  }
  const code = direct?.code ?? newRoomCode();
  let relay: HostLink | null = null;
  try {
    const { relayHost } = await import('./relay');
    relay = await relayHost(code);
  } catch (e) {
    if (!direct) {
      throw directErr instanceof Error ? directErr : e instanceof Error ? e : new Error('Could not open a room.');
    }
  }
  const handlers: ((c: Conn) => void)[] = [];
  const emit = (c: Conn) => handlers.forEach((h) => h(c));
  direct?.onConn(emit);
  relay?.onConn(emit);
  return {
    code,
    onConn: (fn) => handlers.push(fn),
    close: () => {
      direct?.close();
      relay?.close();
    }
  };
}

// The guest tries the direct link first and, if it hasn't opened after a head start (or fails
// sooner), races the relay against it. The first path to open wins; the other is cancelled.
function hybridJoin(code: string): Promise<Conn> {
  return new Promise((resolve, reject) => {
    const directAbort = new AbortController();
    const relayAbort = new AbortController();
    let settled = false;
    let relayStarted = false;
    let directErr: Error | null = null;
    let relayErr: Error | null = null;
    let pending = 1;

    const win = (c: Conn, other: AbortController) => {
      if (settled) {
        c.close();
        return;
      }
      settled = true;
      clearTimeout(timer);
      other.abort();
      resolve(c);
    };
    const lose = () => {
      if (settled || --pending > 0) return;
      if (!relayStarted) return startRelay();
      settled = true;
      // A relay that was reachable but heard no host is the most telling answer.
      reject(relayErr ?? directErr ?? new Error('Connection failed'));
    };
    const startRelay = () => {
      if (relayStarted || settled) return;
      relayStarted = true;
      pending++;
      import('./relay')
        .then((m) => m.relayJoin(code, relayAbort.signal))
        .then(
          (c) => win(c, directAbort),
          (e) => {
            relayErr = e instanceof Error ? e : new Error(String(e));
            lose();
          }
        );
    };
    const timer = setTimeout(startRelay, DIRECT_HEAD_START);

    peerJoin(code, directAbort.signal).then(
      (c) => win(c, relayAbort),
      (e) => {
        directErr = e instanceof Error ? e : new Error(String(e));
        if (!relayStarted) {
          clearTimeout(timer);
          pending--;
          startRelay();
        } else lose();
      }
    );
  });
}

// ---------------- PeerJS ----------------

function friendly(e: any): Error {
  const t = e?.type as string | undefined;
  if (t === 'peer-unavailable') return new Error('No room with that code. Check it with the host.');
  if (t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed')
    return new Error('Could not reach the matchmaking server. Check your connection and try again.');
  if (t === 'browser-incompatible') return new Error('This browser cannot do online play (WebRTC is missing).');
  return new Error(e?.message || 'Connection failed');
}

function withTimeout<T>(p: Promise<T>, ms: number, msg: string): Promise<T> {
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error(msg)), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        res(v);
      },
      (e) => {
        clearTimeout(t);
        rej(e);
      }
    );
  });
}

function wrapDC(dc: any, onDispose?: () => void): Conn {
  const msgH: ((m: any) => void)[] = [];
  const closeH: (() => void)[] = [];
  let closed = false;
  const fireClose = () => {
    if (closed) return;
    closed = true;
    closeH.forEach((h) => h());
    onDispose?.();
  };
  dc.on('data', (d: any) => msgH.forEach((h) => h(d)));
  dc.on('close', fireClose);
  dc.on('error', fireClose);
  return {
    id: `${dc.peer}:${dc.connectionId}`,
    send: (m) => {
      if (dc.open) dc.send(m);
    },
    onMessage: (f) => msgH.push(f),
    onClose: (f) => closeH.push(f),
    close: () => {
      try {
        dc.close();
      } catch {
        /* already closed */
      }
      fireClose();
    }
  };
}

async function peerHost(): Promise<HostLink> {
  const { Peer } = await import('peerjs');
  for (let attempt = 0; attempt < 4; attempt++) {
    const code = newRoomCode();
    const peer = new Peer(PREFIX + code, { debug: 0, config: ICE });
    try {
      await withTimeout(
        new Promise<void>((res, rej) => {
          peer.on('open', () => res());
          peer.on('error', (e: any) => rej(e));
        }),
        12000,
        'Could not reach the matchmaking server. Check your connection and try again.'
      );
    } catch (e: any) {
      peer.destroy();
      if (e?.type === 'unavailable-id') continue;
      throw e instanceof Error && !e.hasOwnProperty('type') ? e : friendly(e);
    }
    const handlers: ((c: Conn) => void)[] = [];
    peer.on('connection', (dc: any) => {
      dc.on('open', () => {
        const c = wrapDC(dc);
        handlers.forEach((h) => h(c));
      });
    });
    peer.on('disconnected', () => {
      // Lost the signalling server: existing players stay connected, reconnect so new players can join.
      try {
        if (!peer.destroyed) peer.reconnect();
      } catch {
        /* ignore */
      }
    });
    return { code, onConn: (fn) => handlers.push(fn), close: () => peer.destroy() };
  }
  throw new Error('Could not create a room. Try again.');
}

async function peerJoin(code: string, signal?: AbortSignal): Promise<Conn> {
  const { Peer } = await import('peerjs');
  if (signal?.aborted) throw new Error('Cancelled');
  const peer = new Peer({ debug: 0, config: ICE });
  // Cancelling (the relay won the race) tears the attempt down and rejects whatever step is waiting.
  const cancelled = new Promise<never>((_, rej) =>
    signal?.addEventListener('abort', () => rej(new Error('Cancelled')), { once: true })
  );
  cancelled.catch(() => {});
  try {
    await Promise.race([
      withTimeout(
        new Promise<void>((res, rej) => {
          peer.on('open', () => res());
          peer.on('error', (e: any) => rej(friendly(e)));
        }),
        12000,
        'Could not reach the matchmaking server. Check your connection and try again.'
      ),
      cancelled
    ]);
    const dc = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
    await Promise.race([
      withTimeout(
        new Promise<void>((res, rej) => {
          dc.on('open', () => res());
          peer.on('error', (e: any) => rej(friendly(e)));
        }),
        15000,
        'The room did not answer. Check the code, or ask the host to keep the page open.'
      ),
      cancelled
    ]);
    return wrapDC(dc, () => peer.destroy());
  } catch (e) {
    peer.destroy();
    throw e;
  }
}

// ---------------- BroadcastChannel (same browser) ----------------

interface BcMsg {
  to: string;
  from: string;
  k: 'hello' | 'accept' | 'data' | 'bye';
  d?: unknown;
}

function bcHost(): HostLink {
  const code = newRoomCode();
  const ch = new BroadcastChannel('numerto-bc-' + code);
  const conns = new Map<string, { msg: ((m: any) => void)[]; close: (() => void)[] }>();
  const handlers: ((c: Conn) => void)[] = [];
  const post = (m: BcMsg) => ch.postMessage(m);
  ch.onmessage = (ev: MessageEvent<BcMsg>) => {
    const m = ev.data;
    if (m.to !== 'host') return;
    if (m.k === 'hello') {
      const h = { msg: [] as ((m: any) => void)[], close: [] as (() => void)[] };
      conns.set(m.from, h);
      post({ to: m.from, from: 'host', k: 'accept' });
      const id = m.from;
      const c: Conn = {
        id,
        send: (d) => post({ to: id, from: 'host', k: 'data', d }),
        onMessage: (f) => h.msg.push(f),
        onClose: (f) => h.close.push(f),
        close: () => {
          post({ to: id, from: 'host', k: 'bye' });
          if (conns.delete(id)) h.close.forEach((f) => f());
        }
      };
      handlers.forEach((fn) => fn(c));
    } else if (m.k === 'data') conns.get(m.from)?.msg.forEach((f) => f(m.d));
    else if (m.k === 'bye') {
      const h = conns.get(m.from);
      if (h && conns.delete(m.from)) h.close.forEach((f) => f());
    }
  };
  return {
    code,
    onConn: (fn) => handlers.push(fn),
    close: () => {
      for (const id of conns.keys()) post({ to: id, from: 'host', k: 'bye' });
      conns.clear();
      ch.close();
    }
  };
}

function bcJoin(code: string): Promise<Conn> {
  const ch = new BroadcastChannel('numerto-bc-' + code);
  const id = 'g' + newRoomCode(8);
  const msgH: ((m: any) => void)[] = [];
  const closeH: (() => void)[] = [];
  let closed = false;
  const fireClose = () => {
    if (closed) return;
    closed = true;
    closeH.forEach((f) => f());
    ch.close();
  };
  return new Promise((res, rej) => {
    const t = setTimeout(() => {
      ch.close();
      rej(new Error('No room with that code in this browser (test mode).'));
    }, 1500);
    ch.onmessage = (ev: MessageEvent<BcMsg>) => {
      const m = ev.data;
      if (m.to !== id) return;
      if (m.k === 'accept') {
        clearTimeout(t);
        const bye = () => ch.postMessage({ to: 'host', from: id, k: 'bye' } satisfies BcMsg);
        addEventListener('pagehide', bye);
        res({
          id,
          send: (d) => {
            if (!closed) ch.postMessage({ to: 'host', from: id, k: 'data', d } satisfies BcMsg);
          },
          onMessage: (f) => msgH.push(f),
          onClose: (f) => closeH.push(f),
          close: () => {
            if (!closed) bye();
            fireClose();
          }
        });
      } else if (m.k === 'data') msgH.forEach((f) => f(m.d));
      else if (m.k === 'bye') fireClose();
    };
    ch.postMessage({ to: 'host', from: id, k: 'hello' } satisfies BcMsg);
  });
}
