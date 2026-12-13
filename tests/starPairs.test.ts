import { describe, expect, it } from 'vitest';
import { PAIRS_KEY, pairStore, type Pair } from '../src/pairs';
import { syncStarPairs } from '../src/starPairs';
import type { Star } from '../src/stars';

function fakeArea(initial: Record<string, unknown> = {}) {
  const data: Record<string, unknown> = { ...initial };
  let writes = 0;
  const area = {
    get: async (key: string) => (key in data ? { [key]: structuredClone(data[key]) } : {}),
    set: async (obj: Record<string, unknown>) => {
      writes++;
      Object.assign(data, structuredClone(obj));
    },
  };
  return { data, writes: () => writes, area: area as unknown as Pick<chrome.storage.StorageArea, 'get' | 'set'> };
}

const side = { cart: null, itemDeals: 0, freeDelivery: false };
const star = (slug: string, id: string, starredAt = 1): Star => ({
  wolt: { slug, name: slug, url: `https://wolt.com/de/deu/berlin/restaurant/${slug}` },
  uber: { id, name: id, url: `https://www.ubereats.com/de/store/x/${id}` },
  starredAt,
  seenAt: starredAt,
  deals: { wolt: side, uber: side },
});

async function run(stars: Star[], initial: Pair[] = []) {
  const a = fakeArea(initial.length ? { [PAIRS_KEY]: initial } : {});
  const pairs = pairStore(a.area);
  const changed: Pair[] = [];
  await syncStarPairs(stars, pairs, (p) => changed.push(p));
  return { a, pairs, changed };
}

describe('syncStarPairs', () => {
  it('star adds a star-made pair', async () => {
    const { pairs } = await run([star('w1', 'u1')]);
    expect(await pairs.forHome('uber', 'u1')).toEqual({ wolt: 'w1', uber: 'u1', chosen: true, source: 'star' });
    expect(await pairs.forHome('wolt', 'w1')).toEqual({ wolt: 'w1', uber: 'u1', chosen: true, source: 'star' });
  });

  it('unstar removes only the star-made pair', async () => {
    const { pairs } = await run([], [
      { wolt: 'w1', uber: 'u1', chosen: true, source: 'star' },
      { wolt: 'w2', uber: 'u2', chosen: true },
    ]);
    expect(await pairs.all()).toEqual([{ wolt: 'w2', uber: 'u2', chosen: true }]);
  });

  it('a hand-picked pair for the Uber id wins: the star does not overwrite it, unstarring keeps it', async () => {
    const hand: Pair = { wolt: 'w-hand', uber: 'u1', chosen: true };
    const first = await run([star('w-star', 'u1')], [hand]);
    expect(await first.pairs.all()).toEqual([hand]);
    expect(first.changed).toEqual([]);
    const second = await run([], [hand]);
    expect(await second.pairs.all()).toEqual([hand]);
  });

  it('a hand-picked pair for the Wolt slug wins too', async () => {
    const hand: Pair = { wolt: 'w1', uber: 'u-hand', chosen: true };
    const { pairs } = await run([star('w1', 'u1')], [hand]);
    expect(await pairs.all()).toEqual([hand]);
  });

  it('migration: existing stars produce their pairs once, and a second run changes nothing', async () => {
    const a = fakeArea();
    const pairs = pairStore(a.area);
    const stars = [star('w1', 'u1'), star('w2', 'u2')];
    await syncStarPairs(stars, pairs, () => {});
    const writes = a.writes();
    const changed: Pair[] = [];
    await syncStarPairs(stars, pairs, (p) => changed.push(p));
    expect(changed).toEqual([]);
    expect(a.writes()).toBe(writes);
    expect(await pairs.all()).toHaveLength(2);
  });

  it('calls onChanged for every added and removed pair', async () => {
    const { changed } = await run([star('w1', 'u1')], [{ wolt: 'w0', uber: 'u0', chosen: true, source: 'star' }]);
    expect(changed).toEqual([
      { wolt: 'w0', uber: 'u0', chosen: true, source: 'star' },
      { wolt: 'w1', uber: 'u1', chosen: true, source: 'star' },
    ]);
  });

  it('a star whose branch changed moves its pair', async () => {
    const { pairs, changed } = await run([star('w1', 'u2')], [{ wolt: 'w1', uber: 'u1', chosen: true, source: 'star' }]);
    expect(await pairs.all()).toEqual([{ wolt: 'w1', uber: 'u2', chosen: true, source: 'star' }]);
    expect(changed).toHaveLength(2);
  });

  it('two stars sharing one Uber store: the most recently starred one keeps the pair', async () => {
    const { pairs } = await run([star('w-new', 'u1', 5), star('w-old', 'u1', 2)]);
    expect(await pairs.all()).toEqual([{ wolt: 'w-new', uber: 'u1', chosen: true, source: 'star' }]);
    const again = await run([star('w-old', 'u1', 2), star('w-new', 'u1', 5)], await pairs.all());
    expect(again.changed).toEqual([]);
  });
});
