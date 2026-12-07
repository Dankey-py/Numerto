import { describe, expect, it, vi } from 'vitest';
import { schnorr } from '@noble/curves/secp256k1.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { Inbox, makeSigner, roomKeys, seal, unseal, type Frame } from './relay';

describe('relay crypto', () => {
  it('derives the same keys from the same code, different ones otherwise', async () => {
    const a = await roomKeys('K7Q2M');
    const b = await roomKeys('K7Q2M');
    const c = await roomKeys('K7Q2N');
    expect(a.tag).toBe(b.tag);
    expect(a.tag).not.toBe(c.tag);
    expect(a.tag).toMatch(/^[0-9a-f]{32}$/);
    expect(a.tag).not.toContain('k7q2m');
  });

  it('round-trips small and large frames, compressing large ones', async () => {
    const keys = await roomKeys('ABCDE');
    const small: Frame = { f: 'gabc', t: 'host', s: 1, k: 'hello' };
    expect(await unseal(keys, await seal(keys, small))).toEqual(small);

    const view = { players: Array.from({ length: 4 }, (_, i) => ({ id: 'p' + i, guesses: Array(40).fill([1, 2, 3, 4]) })) };
    const big: Frame = { f: 'host', t: 'gabc', s: 7, k: 'data', d: { t: 'view', view } };
    const sealed = await seal(keys, big);
    expect(sealed.length).toBeLessThan(JSON.stringify(big).length / 2);
    expect(await unseal(keys, sealed)).toEqual(big);
  });

  it('rejects content sealed with another room key, and garbage', async () => {
    const mine = await roomKeys('ABCDE');
    const theirs = await roomKeys('ZZZZZ');
    const sealed = await seal(theirs, { f: 'x', t: 'host', s: 1, k: 'hello' });
    expect(await unseal(mine, sealed)).toBeNull();
    expect(await unseal(mine, 'not base64 at all!')).toBeNull();
    expect(await unseal(mine, '')).toBeNull();
  });

  it('never seals the same frame to the same text (fresh IV)', async () => {
    const keys = await roomKeys('ABCDE');
    const f: Frame = { f: 'x', t: 'host', s: 1, k: 'hello' };
    expect(await seal(keys, f)).not.toBe(await seal(keys, f));
  });
});

describe('nostr events', () => {
  it('produces valid NIP-01 ids and schnorr signatures', () => {
    const sign = makeSigner();
    const ev = sign([['t', 'abc123']], 'payload');
    const id = sha256(new TextEncoder().encode(JSON.stringify([0, ev.pubkey, ev.created_at, ev.kind, ev.tags, ev.content])));
    expect(ev.id).toBe(bytesToHex(id));
    expect(ev.kind).toBeGreaterThanOrEqual(20000);
    expect(ev.kind).toBeLessThan(30000);
    expect(schnorr.verify(hexToBytes(ev.sig), hexToBytes(ev.id), hexToBytes(ev.pubkey))).toBe(true);
  });
});

describe('inbox ordering', () => {
  const fr = (s: number): Frame => ({ f: 'a', t: 'b', s, k: 'data', d: s });

  it('delivers in order, buffering early frames and dropping duplicates', () => {
    const got: number[] = [];
    const box = new Inbox((f) => got.push(f.s));
    box.push(fr(2));
    box.push(fr(1));
    box.push(fr(1));
    box.push(fr(4));
    box.push(fr(3));
    box.push(fr(2));
    expect(got).toEqual([1, 2, 3, 4]);
    box.stop();
  });

  it('skips a gap that never fills', () => {
    vi.useFakeTimers();
    const got: number[] = [];
    const box = new Inbox((f) => got.push(f.s), 1000);
    box.push(fr(1));
    box.push(fr(3));
    box.push(fr(4));
    expect(got).toEqual([1]);
    vi.advanceTimersByTime(1001);
    expect(got).toEqual([1, 3, 4]);
    box.push(fr(2)); // too late now
    box.push(fr(5));
    expect(got).toEqual([1, 3, 4, 5]);
    box.stop();
    vi.useRealTimers();
  });
});
