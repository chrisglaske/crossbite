import { describe, expect, it } from 'vitest';
import { healthStatusStore, HEALTH_KEYS, parseCheckoutRecord, parseCompareRecord, parseListRecord } from '../../src/health/status';

function memoryStore(initial: Record<string, unknown> = {}) {
  const data: Record<string, unknown> = { ...initial };
  const writes: Record<string, unknown>[] = [];
  const pick = (keys: string[]) => Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]]));
  return {
    data,
    writes,
    get: async (keys: string | string[]) => pick(typeof keys === 'string' ? [keys] : keys),
    set: async (items: Record<string, unknown>) => {
      writes.push(structuredClone(items));
      Object.assign(data, structuredClone(items));
    },
  };
}
const asArea = (m: ReturnType<typeof memoryStore>) => m as unknown as Pick<chrome.storage.StorageArea, 'get' | 'set'>;

describe('healthStatusStore', () => {
  it('writes one key per app and kind and loads them back', async () => {
    const area = memoryStore();
    const s = healthStatusStore(asArea(area));
    await s.recordCompare('wolt', { at: 1, outcome: 'ok', restaurant: 'Falafel Baba', woltVenue: { slug: 'falafel-baba', name: 'Falafel Baba' } });
    await s.recordCheckout('uber', { at: 2, cart: true, fees: false });
    expect(area.writes).toEqual([{ 'health.compare.wolt.v1': expect.any(Object) }, { 'health.checkout.uber.v1': { at: 2, cart: true, fees: false } }]);
    expect(await s.load()).toEqual({
      compare: { wolt: { at: 1, outcome: 'ok', restaurant: 'Falafel Baba', woltVenue: { slug: 'falafel-baba', name: 'Falafel Baba' } } },
      checkout: { uber: { at: 2, cart: true, fees: false } },
      list: {},
    });
  });

  it('uses the six documented keys', () => {
    expect(HEALTH_KEYS).toEqual({
      compare: { wolt: 'health.compare.wolt.v1', uber: 'health.compare.uber.v1' },
      checkout: { wolt: 'health.checkout.wolt.v1', uber: 'health.checkout.uber.v1' },
      list: { wolt: 'health.list.wolt.v1', uber: 'health.list.uber.v1' },
    });
  });

  it('skips malformed stored records and keeps the good ones', async () => {
    const area = memoryStore({ 'health.compare.uber.v1': { at: 'yesterday', outcome: 'ok' }, 'health.checkout.wolt.v1': { at: 5, cart: false, fees: true } });
    expect(await healthStatusStore(asArea(area)).load()).toEqual({ compare: {}, checkout: { wolt: { at: 5, cart: false, fees: true } }, list: {} });
  });

  it('loads empty status when storage throws', async () => {
    const area = {
      get: async () => {
        throw new Error('Extension context invalidated.');
      },
      set: async () => {},
    };
    expect(await healthStatusStore(asArea(area as never)).load()).toEqual({ compare: {}, checkout: {}, list: {} });
  });
});

describe('parse records', () => {
  it('drops malformed records', () => {
    for (const bad of [null, 'x', [], { at: '1', outcome: 'ok' }, { at: 1, outcome: 'great' }, { at: NaN, outcome: 'ok' }]) expect(parseCompareRecord(bad)).toBeUndefined();
    expect(parseCompareRecord({ at: 1, outcome: 'error', failure: { cls: 'nope', endpoint: 'evil', status: 'x' } })).toEqual({ at: 1, outcome: 'error', failure: { cls: 'unknown' } });
    expect(parseCompareRecord({ at: 1, outcome: 'ok', woltVenue: { slug: 3 } })).toEqual({ at: 1, outcome: 'ok' });
    expect(parseCheckoutRecord({ at: 1, cart: 'yes', fees: false })).toBeUndefined();
    expect(parseCheckoutRecord(null)).toBeUndefined();
    expect(parseCompareRecord({ at: 1, outcome: 'ok', woltVenue: { slug: '../x?y', name: 'X' } })).toEqual({ at: 1, outcome: 'ok' });
    expect(parseCompareRecord({ at: 1, outcome: 'ok', woltVenue: { slug: 'x', name: '' } })).toEqual({ at: 1, outcome: 'ok' });
    expect(parseCompareRecord({ at: 1, outcome: 'ok', restaurant: '' })).toEqual({ at: 1, outcome: 'ok' });
    expect(parseCompareRecord({ at: 1, outcome: 'ok', restaurant: 'x'.repeat(500) })!.restaurant).toHaveLength(120);
    expect(parseCompareRecord({ at: 1, outcome: 'ok', woltVenue: { slug: 'x', name: 'y'.repeat(500) } })!.woltVenue!.name).toHaveLength(120);
  });

  it('keeps a valid failure with its endpoint and status, and nothing extra', () => {
    expect(parseCompareRecord({ at: 1, outcome: 'error', failure: { cls: 'http', endpoint: 'uber getStoreV1', status: 403, message: 'secret' }, extra: 'x' })).toEqual({
      at: 1,
      outcome: 'error',
      failure: { cls: 'http', endpoint: 'uber getStoreV1', status: 403 },
    });
    expect(parseCompareRecord({ at: 1, outcome: 'error', failure: 'boom' })).toEqual({ at: 1, outcome: 'error', failure: { cls: 'unknown' } });
  });
});

describe('list records', () => {
  it('a list record round-trips', async () => {
    const area = memoryStore();
    const s = healthStatusStore(asArea(area));
    await s.recordList('uber', { at: 3, outcome: 'error', badges: 4, failure: { cls: 'rate-limited', endpoint: 'wolt restaurants' } });
    await s.recordList('wolt', { at: 4, outcome: 'ok', badges: 7 });
    expect(area.writes).toEqual([
      { 'health.list.uber.v1': { at: 3, outcome: 'error', badges: 4, failure: { cls: 'rate-limited', endpoint: 'wolt restaurants' } } },
      { 'health.list.wolt.v1': { at: 4, outcome: 'ok', badges: 7 } },
    ]);
    expect((await s.load()).list).toEqual({
      uber: { at: 3, outcome: 'error', badges: 4, failure: { cls: 'rate-limited', endpoint: 'wolt restaurants' } },
      wolt: { at: 4, outcome: 'ok', badges: 7 },
    });
  });

  it('a bad record is ignored', async () => {
    for (const bad of [null, 'x', { at: 'now', outcome: 'ok', badges: 1 }, { at: 1, outcome: 'meh', badges: 1 }, { at: 1, outcome: 'ok' }]) expect(parseListRecord(bad)).toBeUndefined();
    expect(parseListRecord({ at: 1, outcome: 'error', badges: 0, failure: { cls: 'nope', endpoint: 'evil' }, name: 'X' })).toEqual({ at: 1, outcome: 'error', badges: 0, failure: { cls: 'unknown' } });
    const area = memoryStore({ 'health.list.wolt.v1': { at: 1, outcome: 'bad', badges: 1 } });
    expect((await healthStatusStore(asArea(area)).load()).list).toEqual({});
  });

  it('badges is clamped to a non-negative integer', () => {
    expect(parseListRecord({ at: 1, outcome: 'ok', badges: -3 })!.badges).toBe(0);
    expect(parseListRecord({ at: 1, outcome: 'ok', badges: 2.7 })!.badges).toBe(2);
    expect(parseListRecord({ at: 1, outcome: 'ok', badges: Infinity })).toBeUndefined();
  });
});
