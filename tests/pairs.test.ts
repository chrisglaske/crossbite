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
  it('never stores an automatic pick, and keeps the user pick it would have displaced', async () => {
    const a = fakeArea();
    const s = pairStore(a);
    await s.save({ wolt: 'w1', uber: 'u1', chosen: true });
    await s.save({ wolt: 'w1', uber: 'u2', chosen: false });
    await s.save({ wolt: 'w2', uber: 'u1', chosen: false });
    await s.save({ wolt: 'w3', uber: 'u3', chosen: false });
    expect(await s.forHome('wolt', 'w1')).toEqual({ wolt: 'w1', uber: 'u1', chosen: true });
    expect(await s.forHome('wolt', 'w2')).toBeNull();
    expect(await s.forHome('wolt', 'w3')).toBeNull();
    expect(a.data[PAIRS_KEY]).toEqual([{ wolt: 'w1', uber: 'u1', chosen: true }]);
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
  it('ignores automatic pairs an older version stored', async () => {
    const s = pairStore(fakeArea({ [PAIRS_KEY]: [{ wolt: 'w1', uber: 'u1', chosen: false }] }));
    expect(await s.forHome('wolt', 'w1')).toBeNull();
    expect(await s.forHome('uber', 'u1')).toBeNull();
  });
  it('survives junk in storage', async () => {
    const s = pairStore(fakeArea({ [PAIRS_KEY]: 'x' }));
    expect(await s.forHome('wolt', 'w1')).toBeNull();
  });
  it('keeps a star-made pair with its source', async () => {
    const s = pairStore(fakeArea());
    await s.save({ wolt: 'w1', uber: 'u1', chosen: true, source: 'star' });
    expect(await s.forHome('uber', 'u1')).toEqual({ wolt: 'w1', uber: 'u1', chosen: true, source: 'star' });
  });
  it('all lists every stored pick', async () => {
    const s = pairStore(fakeArea());
    await s.save({ wolt: 'w1', uber: 'u1', chosen: true });
    await s.save({ wolt: 'w2', uber: 'u2', chosen: true, source: 'star' });
    expect(await s.all()).toEqual([
      { wolt: 'w1', uber: 'u1', chosen: true },
      { wolt: 'w2', uber: 'u2', chosen: true, source: 'star' },
    ]);
  });
  it('remove drops exactly that pair', async () => {
    const a = fakeArea();
    const s = pairStore(a);
    await s.save({ wolt: 'w1', uber: 'u1', chosen: true });
    await s.save({ wolt: 'w2', uber: 'u2', chosen: true, source: 'star' });
    await s.remove({ wolt: 'w2', uber: 'u2', chosen: true, source: 'star' });
    await s.remove({ wolt: 'w1', uber: 'u9', chosen: true }); // not stored: nothing happens
    expect(a.data[PAIRS_KEY]).toEqual([{ wolt: 'w1', uber: 'u1', chosen: true }]);
  });
  it('a hand pick replaces a star-made pair for the same ids', async () => {
    const s = pairStore(fakeArea());
    await s.save({ wolt: 'w1', uber: 'u1', chosen: true, source: 'star' });
    await s.save({ wolt: 'w2', uber: 'u1', chosen: true });
    expect(await s.all()).toEqual([{ wolt: 'w2', uber: 'u1', chosen: true }]);
  });
  it('ignores an unknown source', async () => {
    const s = pairStore(fakeArea({ [PAIRS_KEY]: [{ wolt: 'w1', uber: 'u1', chosen: true, source: 'robot' }] }));
    expect(await s.all()).toEqual([]);
  });
});
