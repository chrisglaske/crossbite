import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { cartFromDraftOrders } from '../../src/ubereats/cart';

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
