import { describe, expect, it } from 'vitest';
import {
  MAX_ORDERS,
  PENDING_KEY,
  PENDING_MAX_AGE_MS,
  SAVINGS_KEY,
  monthTotals,
  orderKey,
  parsePending,
  parseSavings,
  prune,
  savingsStore,
  summarize,
  type PendingOrder,
  type SavedOrder,
} from '../src/savings';

/** In-memory chrome.storage.local stand-in: single-key get, set, remove; records writes. */
function memoryStore(initial: Record<string, unknown> = {}) {
  const data: Record<string, unknown> = { ...initial };
  const writes: Record<string, unknown>[] = [];
  return {
    data,
    writes,
    get: async (key: string) => (key in data ? { [key]: structuredClone(data[key]) } : {}),
    set: async (items: Record<string, unknown>) => {
      writes.push(structuredClone(items));
      Object.assign(data, structuredClone(items));
    },
    remove: async (keys: string | string[]) => {
      for (const k of [keys].flat()) delete data[k];
    },
  };
}
const store = (m: ReturnType<typeof memoryStore>) => savingsStore(m);

const NOW = new Date(2026, 11, 12, 20).getTime();
const ID = '5f1e0a2b3c4d5e6f7a8b9c0d';

const pending = (o: Partial<PendingOrder> = {}): PendingOrder => ({
  app: 'wolt', restaurant: 'McD', paidCents: 2000, savingCents: 100, basis: 'all-in', exact: true, approx: false, at: NOW - 60_000, ...o,
});
const saved = (savingCents: number, at: number, o: Partial<SavedOrder> = {}): SavedOrder => ({
  key: 'wolt:0123456789abcdef', app: 'wolt', restaurant: 'McD', paidCents: 2000, savingCents, otherCents: 2000 + savingCents,
  basis: 'all-in', exact: true, approx: false, at, ...o,
});

describe('orderKey', () => {
  it('is the app plus 16 hex of a SHA-256 fingerprint, stable and app-specific', async () => {
    const a = await orderKey('wolt', ID);
    expect(a).toMatch(/^wolt:[0-9a-f]{16}$/);
    expect(await orderKey('wolt', ID)).toBe(a);
    expect((await orderKey('uber', ID)).slice(5)).not.toBe(a.slice(5));
    expect(a).not.toContain(ID.slice(0, 8));
  });
});

describe('savingsStore', () => {
  it('confirm turns the pending order into a saved order and clears it', async () => {
    const mem = memoryStore();
    const s = store(mem);
    await s.setPending(pending({ app: 'wolt', paidCents: 2410, savingCents: 140 }));
    expect(await s.confirm('wolt', ID, NOW)).toBe('saved');
    const [o] = await s.list();
    expect(o).toMatchObject({ app: 'wolt', paidCents: 2410, savingCents: 140, otherCents: 2550, at: NOW });
    expect(o!.key).toMatch(/^wolt:[0-9a-f]{16}$/);
    expect(JSON.stringify(mem.data)).not.toContain(ID);
    expect(mem.data[PENDING_KEY]).toEqual({});
  });

  it('confirm writes both keys in one set', async () => {
    const mem = memoryStore();
    const s = store(mem);
    await s.setPending(pending());
    mem.writes.length = 0;
    await s.confirm('wolt', ID, NOW);
    expect(mem.writes).toHaveLength(1);
    expect(Object.keys(mem.writes[0]!).sort()).toEqual([PENDING_KEY, SAVINGS_KEY].sort());
  });

  it('a second confirm for the same id is a duplicate and keeps the pending order', async () => {
    const mem = memoryStore();
    const s = store(mem);
    await s.setPending(pending());
    await s.confirm('wolt', ID, NOW);
    await s.setPending(pending({ paidCents: 999 }));
    expect(await s.confirm('wolt', ID, NOW + 1000)).toBe('duplicate');
    expect((mem.data[PENDING_KEY] as Record<string, PendingOrder>).wolt?.paidCents).toBe(999);
    expect(await s.list()).toHaveLength(1);
  });

  it('confirm without a fresh pending order for that app saves nothing', async () => {
    const mem = memoryStore();
    const s = store(mem);
    expect(await s.confirm('wolt', ID, NOW)).toBe('none');
    await s.setPending(pending({ app: 'uber' }));
    expect(await s.confirm('wolt', ID, NOW)).toBe('none');
    expect((mem.data[PENDING_KEY] as Record<string, PendingOrder>).uber).toBeDefined();
    await s.setPending(pending({ app: 'wolt', at: NOW - PENDING_MAX_AGE_MS - 1 }));
    expect(await s.confirm('wolt', ID, NOW)).toBe('none');
    expect((mem.data[PENDING_KEY] as Record<string, PendingOrder>).wolt).toBeUndefined();
    expect((mem.data[PENDING_KEY] as Record<string, PendingOrder>).uber).toBeDefined();
    expect(await s.list()).toEqual([]);
  });

  it('saving is negative when the order app was the pricier one', async () => {
    const s = store(memoryStore());
    await s.setPending(pending({ paidCents: 2000, savingCents: -90 }));
    await s.confirm('wolt', ID, NOW);
    const [o] = await s.list();
    expect(o).toMatchObject({ savingCents: -90, otherCents: 1910 });
    expect(await s.summary()).toEqual({ totalCents: -90, orders: 1, onCheaperApp: 0, since: NOW });
  });

  it('setPending replaces per app and dropPending removes only that app', async () => {
    const mem = memoryStore();
    const s = store(mem);
    await s.setPending(pending({ app: 'wolt', paidCents: 1 }));
    await s.setPending(pending({ app: 'uber', paidCents: 2 }));
    await s.setPending(pending({ app: 'wolt', paidCents: 3 }));
    let p = mem.data[PENDING_KEY] as Record<string, PendingOrder>;
    expect(p.wolt?.paidCents).toBe(3);
    expect(p.uber?.paidCents).toBe(2);
    await s.dropPending('wolt');
    p = mem.data[PENDING_KEY] as Record<string, PendingOrder>;
    expect(p.wolt).toBeUndefined();
    expect(p.uber?.paidCents).toBe(2);
  });

  it('lists newest first, summarizes and is null with no orders', async () => {
    const s = store(memoryStore());
    expect(await s.summary()).toBeNull();
    await s.setPending(pending({ savingCents: 100 }));
    await s.confirm('wolt', 'a', NOW - 1000);
    await s.setPending(pending({ savingCents: 50 }));
    await s.confirm('wolt', 'b', NOW);
    expect((await s.list()).map((o) => o.at)).toEqual([NOW, NOW - 1000]);
    expect(await s.summary()).toEqual({ totalCents: 150, orders: 2, onCheaperApp: 2, since: NOW - 1000 });
  });

  it('remove and forget', async () => {
    const mem = memoryStore();
    const s = store(mem);
    await s.setPending(pending());
    await s.confirm('wolt', 'a', NOW - 1000);
    await s.setPending(pending());
    await s.confirm('wolt', 'b', NOW);
    const [first] = await s.list();
    await s.remove(first!.key);
    expect((await s.list()).map((o) => o.at)).toEqual([NOW - 1000]);
    await s.setPending(pending({ app: 'uber' }));
    await s.forget();
    expect(SAVINGS_KEY in mem.data).toBe(false);
    expect(PENDING_KEY in mem.data).toBe(false);
  });

  it('cuts a long restaurant name to 120 characters so it still parses', async () => {
    const s = store(memoryStore());
    await s.setPending(pending({ restaurant: 'x'.repeat(200) }));
    expect(await s.confirm('wolt', ID, NOW)).toBe('saved');
    expect((await s.list())[0]!.restaurant).toHaveLength(120);
  });
});

describe('prune', () => {
  it('prunes orders older than 24 months and keeps the newest 400', () => {
    const old = saved(1, new Date(2024, 10, 30, 23).getTime(), { key: 'wolt:000000000000000a' });
    const kept = saved(1, new Date(2024, 11, 1, 0, 5).getTime(), { key: 'wolt:000000000000000b' });
    expect(prune([kept, old], NOW)).toEqual([kept]);
    const many = Array.from({ length: 401 }, (_, i) => saved(1, NOW - i * 60_000, { key: `wolt:${i.toString(16).padStart(16, '0')}` }));
    const out = prune(many, NOW);
    expect(out).toHaveLength(MAX_ORDERS);
    expect(out.some((o) => o.at === NOW - 400 * 60_000)).toBe(false);
    expect(out[0]!.at).toBe(NOW);
  });
});

describe('parse', () => {
  it('parse drops malformed orders and pending entries', () => {
    const good = saved(10, NOW);
    expect(
      parseSavings({ orders: [{ ...good, paidCents: 1.5 }, { ...good, key: 'x' }, { ...good, app: 'lieferando' }, { ...good, restaurant: '' }, { ...good, at: NaN }, { ...good, basis: 'x' }, good, 'junk'] }),
    ).toEqual([good]);
    expect(parseSavings('nope')).toEqual([]);
    expect(parseSavings({ orders: 'x' })).toEqual([]);
    expect(parsePending([1])).toEqual({});
    const p = pending();
    expect(parsePending({ wolt: p, uber: { ...p, app: 'uber', paidCents: 'x' } })).toEqual({ wolt: p });
    expect(parsePending({ wolt: { ...p, app: 'uber' } })).toEqual({});
  });

  it('sorts parsed orders newest first', () => {
    const a = saved(1, NOW - 5, { key: 'wolt:000000000000000a' });
    const b = saved(1, NOW, { key: 'wolt:000000000000000b' });
    expect(parseSavings({ orders: [a, b] })).toEqual([b, a]);
  });
});

describe('summarize', () => {
  it('summarizes total, counts and the first order', () => {
    const t1 = NOW - 3000, t2 = NOW - 1000, t3 = NOW;
    expect(summarize([])).toBeNull();
    expect(summarize([saved(280, t1), saved(-90, t2), saved(0, t3)])).toEqual({ totalCents: 190, orders: 3, onCheaperApp: 1, since: Math.min(t1, t2, t3) });
  });
});

describe('monthTotals', () => {
  it('month totals start at the first order, cover at most 12 months and mark the current one', () => {
    const m = monthTotals([saved(100, new Date(2026, 11, 2).getTime()), saved(-30, new Date(2026, 2, 15).getTime()), saved(20, new Date(2026, 2, 16).getTime())], NOW);
    expect(m.map((x) => x.key)).toEqual(['2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
    expect(m[0]).toMatchObject({ cents: -10, orders: 2, current: false });
    expect(m[1]).toMatchObject({ cents: 0, orders: 0, current: false });
    expect(m[9]).toMatchObject({ cents: 100, orders: 1, current: true });
    expect(m[0]!.month.getTime()).toBe(new Date(2026, 2, 1).getTime());

    const long = monthTotals([saved(5, new Date(2025, 0, 10).getTime()), saved(7, new Date(2026, 0, 10).getTime())], NOW);
    expect(long).toHaveLength(12);
    expect(long[0]!.key).toBe('2026-01');
    expect(long[0]!.cents).toBe(7);
    expect(long[11]!.key).toBe('2026-12');

    const late = monthTotals([saved(9, new Date(2026, 10, 30, 23, 30).getTime())], NOW);
    expect(late[0]).toMatchObject({ key: '2026-11', cents: 9 });
    expect(monthTotals([], NOW)).toEqual([]);
  });

  it('crosses a year change', () => {
    const now = new Date(2027, 1, 3).getTime();
    expect(monthTotals([saved(1, new Date(2026, 10, 3).getTime())], now).map((x) => x.key)).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
  });
});
