// Room transport. Online play uses WebRTC through PeerJS (works on static hosting like GitHub Pages).
// Add ?net=bc to the URL to use a same-browser BroadcastChannel instead (two tabs, no network), handy for testing.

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

export type NetKind = 'peer' | 'bc';

export function netKind(): NetKind {
  try {
    return new URLSearchParams(location.search).get('net') === 'bc' ? 'bc' : 'peer';
  } catch {
    return 'peer';
  }
}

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
  return kind === 'bc' ? Promise.resolve(bcHost()) : peerHost();
}

export function joinRoom(code: string, kind: NetKind = netKind()): Promise<Conn> {
  return kind === 'bc' ? bcJoin(code) : peerJoin(code);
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
    const peer = new Peer(PREFIX + code, { debug: 0 });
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

async function peerJoin(code: string): Promise<Conn> {
  const { Peer } = await import('peerjs');
  const peer = new Peer({ debug: 0 });
  try {
    await withTimeout(
      new Promise<void>((res, rej) => {
        peer.on('open', () => res());
        peer.on('error', (e: any) => rej(friendly(e)));
      }),
      12000,
      'Could not reach the matchmaking server. Check your connection and try again.'
    );
    const dc = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
    await withTimeout(
      new Promise<void>((res, rej) => {
        dc.on('open', () => res());
        peer.on('error', (e: any) => rej(friendly(e)));
      }),
      15000,
      'The room did not answer. Check the code, or ask the host to keep the page open.'
    );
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
