// Encrypted room relay over public Nostr relays, used when two players can't open a direct WebRTC
// link (strict routers, mobile data, blocked STUN). Both sides only make outgoing secure WebSocket
// connections, so it works on any network that can reach the relays.
//
// Every message is sealed with AES-GCM under a key stretched from the room code, and tagged with a
// separate hash of the code, so the relays see only noise. The events are "ephemeral" (kind
// 20000–29999): relays pass them to whoever is listening and don't store them. Each message goes to
// every relay at once; duplicates are dropped and a sequence number puts them back in order.

import { schnorr } from '@noble/curves/secp256k1.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import type { Conn, HostLink } from './transport';

export const RELAYS = ['wss://nos.lol', 'wss://relay.primal.net', 'wss://nostr.mom', 'wss://relay.damus.io'];
const KIND = 23573;
const HOST = 'host';

export interface Frame {
  f: string; // sender
  t: string; // recipient
  s: number; // sequence number, per sender and recipient, from 1
  k: 'hello' | 'accept' | 'data' | 'bye';
  d?: unknown;
}

// ---------------- room crypto ----------------

export interface RoomKeys {
  tag: string;
  key: CryptoKey;
}

const te = new TextEncoder();
const td = new TextDecoder();

export async function roomKeys(code: string): Promise<RoomKeys> {
  const base = await crypto.subtle.importKey('raw', te.encode(code), 'PBKDF2', false, ['deriveBits', 'deriveKey']);
  const kdf = (salt: string): Pbkdf2Params => ({ name: 'PBKDF2', salt: te.encode(salt), iterations: 100_000, hash: 'SHA-256' });
  const tag = await crypto.subtle.deriveBits(kdf('numerto-relay-tag-v1'), base, 128);
  const key = await crypto.subtle.deriveKey(kdf('numerto-relay-key-v1'), base, { name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt'
  ]);
  return { tag: bytesToHex(new Uint8Array(tag)), key };
}

const canZip = typeof CompressionStream !== 'undefined';

async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([data as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

function toB64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromB64(s: string): Uint8Array {
  const bin = atob(s);
  const b = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  return b;
}

/** Frame → base64(iv ‖ AES-GCM(flag ‖ body)). Big frames (game views) are deflated first. */
export async function seal(keys: RoomKeys, frame: Frame): Promise<string> {
  let body = te.encode(JSON.stringify(frame));
  let flag = 0;
  if (canZip && body.length > 256) {
    body = (await pipe(body, new CompressionStream('deflate-raw'))) as Uint8Array<ArrayBuffer>;
    flag = 1;
  }
  const plain = new Uint8Array(body.length + 1);
  plain[0] = flag;
  plain.set(body, 1);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, keys.key, plain));
  const all = new Uint8Array(12 + ct.length);
  all.set(iv);
  all.set(ct, 12);
  return toB64(all);
}

/** Inverse of seal; null for anything not sealed with this room's key. */
export async function unseal(keys: RoomKeys, content: string): Promise<Frame | null> {
  try {
    const all = fromB64(content);
    const plain = new Uint8Array(
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, keys.key, all.slice(12))
    );
    let body: Uint8Array = plain.subarray(1);
    if (plain[0] === 1) body = await pipe(body, new DecompressionStream('deflate-raw'));
    const f = JSON.parse(td.decode(body));
    return f && typeof f.f === 'string' && typeof f.t === 'string' && Number.isInteger(f.s) && typeof f.k === 'string'
      ? (f as Frame)
      : null;
  } catch {
    return null;
  }
}

// ---------------- Nostr events ----------------

export interface NostrEvent {
  id: string;
  pubkey: string;
  created_at: number;
  kind: number;
  tags: string[][];
  content: string;
  sig: string;
}

/** A throwaway signing key per session: relays require signed events, nobody needs an identity. */
export function makeSigner() {
  const sk = schnorr.utils.randomSecretKey();
  const pubkey = bytesToHex(schnorr.getPublicKey(sk));
  return (tags: string[][], content: string): NostrEvent => {
    const created_at = Math.floor(Date.now() / 1000);
    const id = sha256(te.encode(JSON.stringify([0, pubkey, created_at, KIND, tags, content])));
    return { id: bytesToHex(id), pubkey, created_at, kind: KIND, tags, content, sig: bytesToHex(schnorr.sign(id, sk)) };
  };
}

// ---------------- in-order delivery ----------------

/** Delivers frames in sequence order, drops duplicates, and skips a gap that stays open too long. */
export class Inbox {
  private next = 1;
  private buf = new Map<number, Frame>();
  private timer: ReturnType<typeof setTimeout> | 0 = 0;

  constructor(
    private deliver: (f: Frame) => void,
    private gapMs = 1500
  ) {}

  push(f: Frame) {
    if (f.s < this.next || this.buf.has(f.s)) return;
    this.buf.set(f.s, f);
    this.drain();
  }

  private drain() {
    while (this.buf.has(this.next)) {
      const f = this.buf.get(this.next)!;
      this.buf.delete(this.next++);
      this.deliver(f);
    }
    if (!this.buf.size) {
      if (this.timer) clearTimeout(this.timer);
      this.timer = 0;
    } else if (!this.timer) {
      this.timer = setTimeout(() => {
        this.timer = 0;
        this.next = Math.min(...this.buf.keys());
        this.drain();
      }, this.gapMs);
    }
  }

  stop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = 0;
    this.buf.clear();
  }
}

// ---------------- relay pool ----------------

interface Sock {
  url: string;
  ws: WebSocket | null;
  open: boolean;
  retry: number;
  timer: ReturnType<typeof setTimeout> | 0;
}

/** One subscription held open on several relays, with reconnects. Publishes go to every open relay. */
class Pool {
  private socks: Sock[];
  private seen = new Set<string>();
  private seenOrder: string[] = [];
  private queue: string[] = [];
  private waiters: (() => void)[] = [];
  private dead = false;
  private sub = 'n' + Math.random().toString(36).slice(2, 10);

  constructor(
    urls: string[],
    private filter: Record<string, unknown>,
    private onContent: (content: string) => void
  ) {
    this.socks = urls.map((url) => ({ url, ws: null, open: false, retry: 0, timer: 0 }));
    this.socks.forEach((s) => this.connect(s));
  }

  get connected() {
    return this.socks.filter((s) => s.open).length;
  }

  private connect(s: Sock) {
    if (this.dead) return;
    let ws: WebSocket;
    try {
      ws = new WebSocket(s.url);
    } catch {
      return this.later(s);
    }
    s.ws = ws;
    ws.onopen = () => {
      if (this.dead) return ws.close();
      s.open = true;
      s.retry = 0;
      ws.send(JSON.stringify(['REQ', this.sub, this.filter]));
      for (const m of this.queue.splice(0)) ws.send(m);
      this.waiters.splice(0).forEach((f) => f());
    };
    ws.onmessage = (ev) => {
      let m: any;
      try {
        m = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (m?.[0] !== 'EVENT' || m[1] !== this.sub) return;
      const e = m[2];
      if (!e || e.kind !== KIND || typeof e.content !== 'string' || typeof e.id !== 'string' || this.seen.has(e.id)) return;
      this.remember(e.id);
      this.onContent(e.content);
    };
    ws.onclose = () => {
      s.open = false;
      s.ws = null;
      this.later(s);
    };
    ws.onerror = () => {
      try {
        ws.close();
      } catch {
        /* closing anyway */
      }
    };
  }

  private later(s: Sock) {
    if (this.dead) return;
    if (s.timer) clearTimeout(s.timer);
    s.timer = setTimeout(() => this.connect(s), Math.min(15000, 1000 * 2 ** s.retry++));
  }

  private remember(id: string) {
    this.seen.add(id);
    this.seenOrder.push(id);
    if (this.seenOrder.length > 4000) this.seen.delete(this.seenOrder.shift()!);
  }

  publish(ev: NostrEvent) {
    this.remember(ev.id); // our own event comes back on our subscription; ignore it
    const msg = JSON.stringify(['EVENT', ev]);
    let sent = false;
    for (const s of this.socks) {
      if (!s.open || !s.ws) continue;
      try {
        s.ws.send(msg);
        sent = true;
      } catch {
        /* that relay is going away */
      }
    }
    if (!sent && this.queue.length < 100) this.queue.push(msg);
  }

  /** Resolves true once any relay is connected, or false after `ms`. */
  waitOpen(ms: number): Promise<boolean> {
    if (this.connected) return Promise.resolve(true);
    return new Promise((res) => {
      const t = setTimeout(() => res(this.connected > 0), ms);
      this.waiters.push(() => {
        clearTimeout(t);
        res(true);
      });
    });
  }

  close() {
    this.dead = true;
    for (const s of this.socks) {
      if (s.timer) clearTimeout(s.timer);
      const ws = s.ws;
      if (!ws) continue;
      try {
        if (s.open) ws.send(JSON.stringify(['CLOSE', this.sub]));
        ws.close();
      } catch {
        /* already closed */
      }
    }
  }
}

/** Seals and publishes frames strictly one after another, so they leave in sequence order. */
function makePoster(pool: Pool, keys: RoomKeys) {
  const sign = makeSigner();
  let chain: Promise<void> = Promise.resolve();
  const post = (f: Frame): Promise<void> => {
    chain = chain
      .then(async () => pool.publish(sign([['t', keys.tag]], await seal(keys, f))))
      .catch(() => {});
    return chain;
  };
  /** Closes the pool once everything already posted has gone out. */
  const closeAfter = () => chain.finally(() => setTimeout(() => pool.close(), 300));
  return { post, closeAfter };
}

const roomFilter = (keys: RoomKeys) => ({ kinds: [KIND], '#t': [keys.tag] });

function randomId(): string {
  return 'g' + bytesToHex(crypto.getRandomValues(new Uint8Array(6)));
}

// ---------------- host ----------------

interface RelayGuest {
  conn: Conn;
  seq: number;
  inbox: Inbox;
  msg: ((m: any) => void)[];
  close: (() => void)[];
  closed: boolean;
}

export async function relayHost(code: string, urls = RELAYS): Promise<HostLink> {
  const keys = await roomKeys(code);
  const handlers: ((c: Conn) => void)[] = [];
  const guests = new Map<string, RelayGuest>();

  const pool = new Pool(urls, roomFilter(keys), async (content) => {
    const f = await unseal(keys, content);
    if (!f || f.t !== HOST || f.f === HOST) return;
    const known = guests.get(f.f);
    if (f.k === 'hello') {
      if (known) post({ f: HOST, t: f.f, s: 1, k: 'accept' }); // they missed it; say it again
      else admit(f);
      return;
    }
    known?.inbox.push(f);
  });
  const { post, closeAfter } = makePoster(pool, keys);

  const drop = (id: string, g: RelayGuest) => {
    if (g.closed) return;
    g.closed = true;
    g.inbox.stop();
    guests.delete(id);
    g.close.forEach((h) => h());
  };

  function admit(hello: Frame) {
    const id = hello.f;
    const g: RelayGuest = {
      conn: null as unknown as Conn,
      seq: 0,
      inbox: null as unknown as Inbox,
      msg: [],
      close: [],
      closed: false
    };
    g.inbox = new Inbox((fr) => {
      if (fr.k === 'data') g.msg.forEach((h) => h(fr.d));
      else if (fr.k === 'bye') drop(id, g);
    });
    g.inbox.push(hello); // takes sequence number 1
    g.conn = {
      id: 'relay:' + id,
      send: (d) => {
        if (!g.closed) post({ f: HOST, t: id, s: ++g.seq, k: 'data', d });
      },
      onMessage: (fn) => g.msg.push(fn),
      onClose: (fn) => g.close.push(fn),
      close: () => {
        if (g.closed) return;
        post({ f: HOST, t: id, s: ++g.seq, k: 'bye' });
        drop(id, g);
      }
    };
    guests.set(id, g);
    post({ f: HOST, t: id, s: ++g.seq, k: 'accept' });
    handlers.forEach((h) => h(g.conn));
  }

  if (!(await pool.waitOpen(7000))) {
    pool.close();
    throw new Error('Could not reach the relay servers.');
  }
  return {
    code,
    onConn: (fn) => handlers.push(fn),
    close: () => {
      for (const g of [...guests.values()]) g.conn.close();
      closeAfter();
    }
  };
}

// ---------------- guest ----------------

export async function relayJoin(code: string, signal?: AbortSignal, urls = RELAYS): Promise<Conn> {
  const keys = await roomKeys(code);
  if (signal?.aborted) throw new Error('Cancelled');
  const me = randomId();
  const msgH: ((m: any) => void)[] = [];
  const closeH: (() => void)[] = [];
  let seq = 1; // 1 is the hello
  let closed = false;
  let accepted = false;
  let onAccept: (() => void) | null = null;

  const inbox = new Inbox((fr) => {
    if (fr.k === 'accept') {
      accepted = true;
      onAccept?.();
    } else if (fr.k === 'data') msgH.forEach((h) => h(fr.d));
    else if (fr.k === 'bye') finish();
  });
  const pool = new Pool(urls, roomFilter(keys), async (content) => {
    const f = await unseal(keys, content);
    if (f && f.t === me && f.f === HOST) inbox.push(f);
  });
  const { post, closeAfter } = makePoster(pool, keys);

  function finish() {
    if (closed) return;
    closed = true;
    inbox.stop();
    closeH.forEach((h) => h());
    closeAfter();
  }

  const cancelled = new Promise<never>((_, rej) =>
    signal?.addEventListener('abort', () => rej(new Error('Cancelled')), { once: true })
  );
  cancelled.catch(() => {});

  let helloTimer: ReturnType<typeof setInterval> | 0 = 0;
  try {
    const up = await Promise.race([pool.waitOpen(7000), cancelled]);
    if (!up) throw new Error('Could not reach the relay servers. Check your connection and try again.');
    // Ephemeral events only reach listeners that are subscribed at that moment, so keep saying
    // hello until the host answers.
    const hello: Frame = { f: me, t: HOST, s: 1, k: 'hello' };
    post(hello);
    helloTimer = setInterval(() => post(hello), 1500);
    await Promise.race([
      new Promise<void>((res, rej) => {
        if (accepted) return res();
        onAccept = res;
        setTimeout(() => rej(new Error('No room with that code. Check it with the host.')), 10000);
      }),
      cancelled
    ]);
  } catch (e) {
    if (accepted) post({ f: me, t: HOST, s: ++seq, k: 'bye' });
    closed = true;
    inbox.stop();
    closeAfter();
    throw e;
  } finally {
    if (helloTimer) clearInterval(helloTimer);
  }

  globalThis.addEventListener?.('pagehide', () => {
    if (!closed) post({ f: me, t: HOST, s: ++seq, k: 'bye' });
  });

  return {
    id: 'relay:host',
    send: (d) => {
      if (!closed) post({ f: me, t: HOST, s: ++seq, k: 'data', d });
    },
    onMessage: (fn) => msgH.push(fn),
    onClose: (fn) => closeH.push(fn),
    close: () => {
      if (closed) return;
      post({ f: me, t: HOST, s: ++seq, k: 'bye' });
      finish();
    }
  };
}
