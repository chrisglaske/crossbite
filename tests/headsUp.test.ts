import { describe, expect, it } from 'vitest';
import { HEADS_UP_KEY, HEADS_UP_MAX_AGE_MS, cartsMatch, checkoutComparison, headsUpFor, headsUpStore, orderSavingCents, type HeadsUpEntry } from '../src/headsUp';

const lines = [
  { name: 'Big Mac', qty: 2 },
  { name: 'Fries', qty: 1 },
];
const entry = (over: Partial<HeadsUpEntry> = {}): HeadsUpEntry => ({
  key: 'wolt:mcd',
  home: 'wolt',
  at: 1_000,
  lines,
  verdict: 'uber',
  savingsCents: 150,
  exact: true,
  basis: 'all-in',
  awayUrl: 'https://www.ubereats.com/store/x',
  dismissed: false,
  ...over,
});

describe('cartsMatch', () => {
  it('ignores order', () => expect(cartsMatch(lines, [...lines].reverse())).toBe(true));
  it('normalizes names', () =>
    expect(cartsMatch([{ name: 'Big Mac', qty: 1 }], [{ name: 'BIG MAC ', qty: 1 }])).toBe(true));
  it('sums duplicate names', () =>
    expect(cartsMatch([{ name: 'Fries', qty: 2 }], [{ name: 'Fries', qty: 1 }, { name: 'fries', qty: 1 }])).toBe(true));
  it('detects a qty change', () => expect(cartsMatch(lines, [{ name: 'Big Mac', qty: 1 }, lines[1]])).toBe(false));
  it('detects an extra line', () => expect(cartsMatch(lines, [...lines, { name: 'Cola', qty: 1 }])).toBe(false));
  it('matches empty carts', () => expect(cartsMatch([], [])).toBe(true));
});

describe('headsUpFor', () => {
  const now = 1_000 + 5 * 60_000;
  it('returns the view when fresh, cheaper on Uber and the carts match', () =>
    expect(headsUpFor(entry(), lines, now)).toEqual({ verdict: 'uber', savingsCents: 150, exact: true, basis: 'all-in', home: 'wolt', awayUrl: 'https://www.ubereats.com/store/x', approx: false }));
  it('carries approx into the view (missing = false)', () => {
    expect(headsUpFor(entry({ approx: true }), lines, now)!.approx).toBe(true);
    expect(headsUpFor(entry(), lines, now)!.approx).toBe(false);
  });
  describe("the checkout's store name (Uber checkout)", () => {
    const named = entry({ storeName: "McDonald's Titania Palast" });
    it('shows the note when the store name matches, ignoring case, accents and spacing', () => {
      expect(headsUpFor(named, lines, now, "McDonald's Titania Palast")).not.toBeNull();
      expect(headsUpFor(named, lines, now, "  MCDONALD'S  titania palast ")).not.toBeNull();
    });
    it('shows nothing for another store, an unreadable name or an entry without one', () => {
      expect(headsUpFor(named, lines, now, 'Burger King Steglitz')).toBeNull();
      expect(headsUpFor(named, lines, now, null)).toBeNull();
      expect(headsUpFor(named, lines, now, '')).toBeNull();
      expect(headsUpFor(entry(), lines, now, "McDonald's Titania Palast")).toBeNull();
    });
    it('is not checked when the site has no store name to compare (Wolt)', () => {
      expect(headsUpFor(entry(), lines, now, undefined)).not.toBeNull();
    });
  });
  it('passes the basis through', () => expect(headsUpFor(entry({ basis: 'items' }), lines, now)).toMatchObject({ basis: 'items' }));
  it('is null without an entry or checkout cart', () => {
    expect(headsUpFor(null, lines, now)).toBeNull();
    expect(headsUpFor(entry(), null, now)).toBeNull();
  });
  it('expires at exactly the max age', () => {
    expect(headsUpFor(entry(), lines, 1_000 + HEADS_UP_MAX_AGE_MS - 1)).not.toBeNull();
    expect(headsUpFor(entry(), lines, 1_000 + HEADS_UP_MAX_AGE_MS)).toBeNull();
  });
  it('treats a future timestamp as fresh', () => expect(headsUpFor(entry({ at: now + 5000 }), lines, now)).not.toBeNull());
  it.each(['incomplete', 'empty'] as const)('is null for verdict %s', (verdict) =>
    expect(headsUpFor(entry({ verdict }), lines, now)).toBeNull());
  it('passes a same verdict through with zero savings', () =>
    expect(headsUpFor(entry({ verdict: 'same', savingsCents: 0 }), lines, now)).toEqual({ verdict: 'same', savingsCents: 0, exact: true, basis: 'all-in', home: 'wolt', awayUrl: 'https://www.ubereats.com/store/x', approx: false }));
  it('shows a wolt verdict with the absolute saving', () =>
    expect(headsUpFor(entry({ verdict: 'wolt', savingsCents: -150 }), lines, now)).toMatchObject({ verdict: 'wolt', savingsCents: 150 }));
  it('is null for a wolt verdict with savings of zero or more', () => {
    expect(headsUpFor(entry({ verdict: 'wolt', savingsCents: 0 }), lines, now)).toBeNull();
    expect(headsUpFor(entry({ verdict: 'wolt', savingsCents: 150 }), lines, now)).toBeNull();
  });
  it('is null for an uber verdict without positive savings', () => {
    expect(headsUpFor(entry({ savingsCents: 0 }), lines, now)).toBeNull();
    expect(headsUpFor(entry({ savingsCents: -5 }), lines, now)).toBeNull();
  });
  it('falls back to all-in for an old entry without basis', () =>
    expect(headsUpFor(entry({ basis: undefined as never }), lines, now)).toMatchObject({ basis: 'all-in' }));
  it('is null when the carts differ', () => expect(headsUpFor(entry(), [lines[0]], now)).toBeNull());
  it('passes the home through', () =>
    expect(headsUpFor(entry({ key: 'uber:u1', home: 'uber', awayUrl: 'https://wolt.com/x' }), lines, now)).toMatchObject({ home: 'uber', awayUrl: 'https://wolt.com/x' }));
  it('is null for an entry without a known home', () => expect(headsUpFor(entry({ home: undefined as never }), lines, now)).toBeNull());
  it('is null once dismissed', () => expect(headsUpFor(entry({ dismissed: true }), lines, now)).toBeNull());
});

function fakeArea(initial: Record<string, unknown> = {}) {
  const data = { ...initial };
  const area = {
    get: async (key: string) => (key in data ? { [key]: data[key] } : {}),
    set: async (obj: Record<string, unknown>) => void Object.assign(data, obj),
  };
  return { data, ...(area as unknown as Pick<chrome.storage.StorageArea, 'get' | 'set'>) };
}
const { dismissed: _d, ...fresh } = entry();

describe('headsUpStore', () => {
  it('remembers and recalls with dismissed false', async () => {
    const store = headsUpStore(fakeArea());
    await store.remember(fresh);
    expect(await store.recall('wolt:mcd')).toEqual(entry());
  });
  it('recalls null for an unknown key', async () => expect(await headsUpStore(fakeArea()).recall('nope')).toBeNull());
  it('dismiss marks the entry dismissed', async () => {
    const store = headsUpStore(fakeArea());
    await store.remember(fresh);
    await store.dismiss('wolt:mcd');
    expect((await store.recall('wolt:mcd'))?.dismissed).toBe(true);
  });
  it('dismiss on a missing key is a no-op', async () => {
    const area = fakeArea();
    await headsUpStore(area).dismiss('nope');
    expect(area.data).toEqual({});
  });
  it('remember with different lines resets dismissed', async () => {
    const store = headsUpStore(fakeArea());
    await store.remember(fresh);
    await store.dismiss('wolt:mcd');
    await store.remember({ ...fresh, lines: [lines[0]] });
    expect((await store.recall('wolt:mcd'))?.dismissed).toBe(false);
  });
  it('remember with the same lines keeps dismissed', async () => {
    const store = headsUpStore(fakeArea());
    await store.remember(fresh);
    await store.dismiss('wolt:mcd');
    await store.remember({ ...fresh, at: 9_999, lines: [...lines].reverse() });
    const got = await store.recall('wolt:mcd');
    expect(got?.dismissed).toBe(true);
    expect(got?.at).toBe(9_999);
  });
  it('survives a worker restart', async () => {
    const area = fakeArea();
    await headsUpStore(area).remember(fresh);
    expect(await headsUpStore(area).recall('wolt:mcd')).toEqual(entry());
  });
  it('keeps other keys', async () => {
    const store = headsUpStore(fakeArea());
    await store.remember(fresh);
    await store.remember({ ...fresh, key: 'wolt:other' });
    expect(await store.recall('wolt:mcd')).not.toBeNull();
  });
  it('uses the v2 storage key', () => expect(HEADS_UP_KEY).toBe('headsUp.v2'));
  it("entries keyed by home don't collide", async () => {
    const store = headsUpStore(fakeArea());
    await store.remember({ ...fresh, key: 'wolt:x' });
    await store.remember({ ...fresh, key: 'uber:x', home: 'uber', awayUrl: 'https://wolt.com/x', verdict: 'wolt', savingsCents: -90 });
    await store.dismiss('uber:x');
    expect(await store.recall('wolt:x')).toMatchObject({ home: 'wolt', verdict: 'uber', dismissed: false });
    expect(await store.recall('uber:x')).toMatchObject({ home: 'uber', verdict: 'wolt', awayUrl: 'https://wolt.com/x', dismissed: true });
  });
  it('ignores v1 entries', async () => {
    const area = fakeArea({ 'headsUp.v1': { mcd: { ...entry(), slug: 'mcd' } } });
    expect(await headsUpStore(area).recall('mcd')).toBeNull();
    expect(await headsUpStore(area).recall('wolt:mcd')).toBeNull();
  });
  it.each([null, 'junk', 42, [1]])('treats a malformed stored value (%j) as empty', async (bad) => {
    const area = fakeArea({ [HEADS_UP_KEY]: bad });
    const store = headsUpStore(area);
    expect(await store.recall('wolt:mcd')).toBeNull();
    await store.remember(fresh);
    expect(await store.recall('wolt:mcd')).toEqual(entry());
  });
});

describe('checkoutComparison', () => {
  it('checkoutComparison ignores dismissed but keeps every other rule', () => {
    const e = entry({ dismissed: true });
    expect(checkoutComparison(e, e.lines, e.at + 1)).toBe(e);
    expect(headsUpFor(e, e.lines, e.at + 1)).toBeNull();
    expect(checkoutComparison(e, [{ name: 'Other', qty: 1 }], e.at + 1)).toBeNull();
    expect(checkoutComparison(e, e.lines, e.at + HEADS_UP_MAX_AGE_MS)).toBeNull();
    expect(checkoutComparison(entry({ verdict: 'incomplete' }), e.lines, e.at)).toBeNull();
    expect(checkoutComparison(e, e.lines, e.at, 'Another store')).toBeNull();
    expect(checkoutComparison(entry({ storeName: 'Store' }), e.lines, e.at, 'Store')).not.toBeNull();
    expect(checkoutComparison(null, e.lines, e.at)).toBeNull();
    expect(checkoutComparison(e, null, e.at)).toBeNull();
  });
});

describe('orderSavingCents', () => {
  it('orderSavingCents signs the saving from the app ordered on', () => {
    expect(orderSavingCents(entry({ home: 'uber', verdict: 'uber', savingsCents: 230 }))).toBe(230);
    expect(orderSavingCents(entry({ home: 'wolt', verdict: 'uber', savingsCents: 230 }))).toBe(-230);
    expect(orderSavingCents(entry({ home: 'wolt', verdict: 'wolt', savingsCents: -150 }))).toBe(150);
    expect(orderSavingCents(entry({ home: 'uber', verdict: 'wolt', savingsCents: -150 }))).toBe(-150);
    expect(orderSavingCents(entry({ verdict: 'same', savingsCents: 0 }))).toBe(0);
  });
});
