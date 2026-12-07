// Live check against the real public relays. Skipped unless RELAY_LIVE=1:
//   RELAY_LIVE=1 npx vitest run src/lib/net/relay.live.test.ts
import { describe, expect, it } from 'vitest';
import type { Conn } from './transport';
import { RELAYS, relayHost, relayJoin } from './relay';
import { newRoomCode } from './transport';

const live = !!(globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.RELAY_LIVE;

async function roundTrip(urls: string[]) {
  const code = newRoomCode(6);
  const t0 = Date.now();
  const host = await relayHost(code, urls);
  const gotOnHost: unknown[] = [];
  let hostSide: Conn | null = null;
  host.onConn((c) => {
    hostSide = c;
    c.onMessage((m) => {
      gotOnHost.push(m);
      if ((m as any)?.t === 'ping') c.send({ t: 'pong', n: (m as any).n });
    });
  });
  const guest = await relayJoin(code, undefined, urls);
  const joinedMs = Date.now() - t0;
  const pongs: number[] = [];
  guest.onMessage((m) => pongs.push((m as any).n));
  for (let n = 1; n <= 5; n++) guest.send({ t: 'ping', n });
  const big = { t: 'view', blob: 'x'.repeat(30000) };
  await new Promise((r) => setTimeout(r, 300));
  (hostSide as Conn | null)?.send(big);
  const deadline = Date.now() + 8000;
  while ((pongs.length < 6 || gotOnHost.length < 5) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 100));
  guest.close();
  host.close();
  return { joinedMs, pongs, gotOnHost: gotOnHost.length };
}

describe.skipIf(!live)('relays (live)', () => {
  for (const url of RELAYS) {
    it(`works through ${url} alone`, async () => {
      try {
        const r = await roundTrip([url]);
        console.log(url, `joined in ${r.joinedMs}ms`, 'pongs', r.pongs.filter((n) => n !== undefined), 'host got', r.gotOnHost);
        expect(r.gotOnHost).toBe(5);
      } catch (e) {
        console.log(url, 'FAILED', (e as Error).message);
        throw e;
      }
    }, 30000);
  }

  it('works through the full pool, in order', async () => {
    const r = await roundTrip(RELAYS);
    console.log('pool', `joined in ${r.joinedMs}ms`, 'pongs', r.pongs);
    expect(r.pongs.slice(0, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(r.pongs.length).toBe(6);
  }, 30000);
});
