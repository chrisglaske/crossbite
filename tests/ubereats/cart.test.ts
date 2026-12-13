import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { cartFromDraftOrders, countDrafts, latestDraft } from '../../src/ubereats/cart';

const drafts = JSON.parse(readFileSync('tests/fixtures/ubereats/draft-orders.json', 'utf8'));
const STORE = 'c8b15df2-20a5-51fe-bde0-9579301185f8';

const draft = (items: unknown[], over: Record<string, unknown> = {}) => ({
  data: { draftOrders: [{ restaurantUUID: STORE, state: 'UNORDERED', shoppingCart: { items }, ...over }] },
});
const item = (title: string, quantity: number, low?: number) => ({
  title,
  quantity,
  ...(low === undefined ? {} : { billingInfo: { priceInfo: { unitPrice: { amountE5: { high: 0, low } } } } }),
});

describe('cartFromDraftOrders', () => {
  it("reads the current store's draft: lines and the total from unit prices", () => {
    expect(cartFromDraftOrders(drafts, STORE)).toEqual({
      lines: [
        { name: 'McDouble® Chili Cheese', qty: 1 },
        { name: 'Cheeseburger', qty: 2 },
      ],
      totalCents: 639 + 2 * 349,
    });
  });

  it('is an empty cart when no draft belongs to the store', () => {
    expect(cartFromDraftOrders(drafts, '00000000-0000-0000-0000-000000000000')).toEqual({ lines: [], totalCents: null });
    expect(cartFromDraftOrders({ data: { draftOrders: [] } }, STORE)).toEqual({ lines: [], totalCents: null });
  });

  it('skips drafts that were already ordered', () => {
    expect(cartFromDraftOrders(draft([item('Big Mac', 1, 999000)], { state: 'ORDERED' }), STORE)).toEqual({ lines: [], totalCents: null });
  });

  it('merges lines with the same name', () => {
    expect(cartFromDraftOrders(draft([item('Big Mac', 1, 999000), item('Big Mac', 2, 999000)]), STORE)).toEqual({
      lines: [{ name: 'Big Mac', qty: 3 }],
      totalCents: 2997,
    });
  });

  it('has no total when any item lacks its unit price', () => {
    expect(cartFromDraftOrders(draft([item('Big Mac', 1, 999000), item('Cola', 1)]), STORE)).toEqual({
      lines: [
        { name: 'Big Mac', qty: 1 },
        { name: 'Cola', qty: 1 },
      ],
      totalCents: null,
    });
  });

  it('is null (unreadable) for malformed answers', () => {
    expect(cartFromDraftOrders(null, STORE)).toBeNull();
    expect(cartFromDraftOrders({ status: 'failure' }, STORE)).toBeNull();
    expect(cartFromDraftOrders(draft([{ quantity: 1 }]), STORE)).toBeNull();
    expect(cartFromDraftOrders(draft([{ title: 'X', quantity: 0 }]), STORE)).toBeNull();
    expect(cartFromDraftOrders(draft([{ title: 'X', quantity: 1.5 }]), STORE)).toBeNull();
    expect(cartFromDraftOrders({ data: { draftOrders: [{ restaurantUUID: STORE, shoppingCart: {} }] } }, STORE)).toBeNull();
  });
});

describe('latestDraft', () => {
  const other = (lastEditedAt: unknown, state = 'UNORDERED') => ({
    restaurantUUID: 'o', state, lastEditedAt, shoppingCart: { items: [item('Falafel', 1, 500_000)] },
  });
  const all = (...extra: unknown[]) => ({ data: { draftOrders: [...drafts.data.draftOrders, ...extra] } });

  it('is the only unordered draft, with its cart', () =>
    expect(latestDraft(drafts)).toEqual({ store: STORE, cart: cartFromDraftOrders(drafts, STORE) }));
  it('is the most recently edited unordered draft', () => {
    expect(latestDraft(all(other('2026-02-01T00:00:00.000Z')))).toEqual({ store: 'o', cart: { lines: [{ name: 'Falafel', qty: 1 }], totalCents: 500 } });
    expect(latestDraft(all(other('2025-02-01T00:00:00.000Z')))?.store).toBe(STORE);
    expect(latestDraft(all(other('2027-02-01T00:00:00.000Z', 'ORDERED')))?.store).toBe(STORE);
  });
  it('is null without unordered drafts, for unreadable answers and when dates are missing among several', () => {
    expect(latestDraft({ data: { draftOrders: [] } })).toBeNull();
    expect(latestDraft({ data: { draftOrders: [other('2026-02-01T00:00:00.000Z', 'ORDERED')] } })).toBeNull();
    expect(latestDraft({})).toBeNull();
    expect(latestDraft(all(other(undefined)))).toBeNull();
    expect(latestDraft(all(other('2026-01-01T12:00:00.000Z')))).toBeNull(); // a tie can't be decided
    expect(latestDraft({ data: { draftOrders: [{ ...other('2026-01-01T12:00:00.000Z'), shoppingCart: null }] } })).toBeNull();
  });
});

describe('countDrafts', () => {
  it('counts unordered drafts and returns null for an unreadable answer', () => {
    expect(countDrafts(drafts)).toBe(1);
    expect(countDrafts({ data: {} })).toBeNull();
    expect(countDrafts({ data: { draftOrders: [{ state: 'ORDERED' }] } })).toBe(0);
  });
});
