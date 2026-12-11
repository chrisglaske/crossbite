import { describe, expect, it } from 'vitest';
import { PAIRS_KEY, pairStore } from '../src/pairs';

function fakeArea(initial: Record<string, unknown> = {}) {
  const data = { ...initial };
  const area = {
    get: async (key: string) => (key in data ? { [key]: data[key] } : {}),
    set: async (obj: Record<string, unknown>) => void Object.assign(data, obj),
  };
  return { data, ...(area as unknown as Pick<chrome.storage.StorageArea, 'get' | 'set'>) };
}

describe('pairStore', () => {
  it('pair is found from either side', async () => {
    const s = pairStore(fakeArea());
    await s.save({ wolt: 'w1', uber: 'u1', chosen: true });
    expect(await s.forHome('wolt', 'w1')).toEqual({ wolt: 'w1', uber: 'u1', chosen: true });
    expect(await s.forHome('uber', 'u1')).toEqual({ wolt: 'w1', uber: 'u1', chosen: true });
    expect(await s.forHome('wolt', 'nope')).toBeNull();
  });
  it('user pick survives a later auto pick', async () => {
    const a = fakeArea();
    const s = pairStore(a);
    await s.save({ wolt: 'w1', uber: 'u1', chosen: true });
    await s.save({ wolt: 'w1', uber: 'u2', chosen: false });
    expect(await s.forHome('wolt', 'w1')).toEqual({ wolt: 'w1', uber: 'u1', chosen: true });
    await s.save({ wolt: 'w2', uber: 'u1', chosen: false });
    expect(await s.forHome('uber', 'u1')).toEqual({ wolt: 'w1', uber: 'u1', chosen: true });
    expect(await s.forHome('wolt', 'w2')).toBeNull();
  });
  it('new pick replaces the old pair for that home', async () => {
    const s = pairStore(fakeArea());
    await s.save({ wolt: 'w1', uber: 'u1', chosen: true });
    await s.save({ wolt: 'w1', uber: 'u2', chosen: true });
    expect(await s.forHome('wolt', 'w1')).toEqual({ wolt: 'w1', uber: 'u2', chosen: true });
    expect(await s.forHome('uber', 'u1')).toBeNull();
    await s.save({ wolt: 'w3', uber: 'u2', chosen: true });
    expect(await s.forHome('wolt', 'w1')).toBeNull();
  });
  it('an auto pair is replaced by a newer auto pair and stored under pairs.v1', async () => {
    const a = fakeArea();
    const s = pairStore(a);
    await s.save({ wolt: 'w1', uber: 'u1', chosen: false });
    await s.save({ wolt: 'w1', uber: 'u2', chosen: false });
    expect(await s.forHome('wolt', 'w1')).toMatchObject({ uber: 'u2' });
    expect((a.data[PAIRS_KEY] as unknown[]).length).toBe(1);
  });
  it('survives junk in storage', async () => {
    const s = pairStore(fakeArea({ [PAIRS_KEY]: 'x' }));
    expect(await s.forHome('wolt', 'w1')).toBeNull();
  });
});
