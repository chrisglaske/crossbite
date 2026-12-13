import { describe, expect, it } from 'vitest';
import { EMPTY_MEMORY, FEES_KEY, MAX_OBSERVATIONS, addObservation, feeStore, parseFeeMemory, type CheckoutFees } from '../src/feeMemory';

const wolt: CheckoutFees = { subtotalCents: 3097, serviceCents: 149, smallOrderCents: 0, deliveryCents: 0, otherCents: 0, totalCents: 3246, member: true };

describe('fee memory', () => {
  it('starts empty and drops malformed entries', () => {
    expect(parseFeeMemory(undefined)).toEqual(EMPTY_MEMORY);
    expect(parseFeeMemory({ wolt: [{ ...wolt, at: 1 }, { subtotalCents: 'x' }, null], uber: 'nope' }))
      .toEqual({ wolt: [{ ...wolt, at: 1 }], uber: [] });
  });
  it('drops entries with a zero subtotal, negative fees, odd member or missing time', () => {
    const bad = [
      { ...wolt, subtotalCents: 0, at: 1 },
      { ...wolt, serviceCents: -1, at: 1 },
      { ...wolt, deliveryCents: 1.5, at: 1 },
      { ...wolt, member: 'yes', at: 1 },
      { ...wolt },
    ];
    expect(parseFeeMemory({ wolt: bad, uber: [{ ...wolt, member: null, otherCents: -36, at: 2 }] }))
      .toEqual({ wolt: [], uber: [{ ...wolt, member: null, otherCents: -36, at: 2 }] });
    expect(parseFeeMemory([1, 2])).toEqual(EMPTY_MEMORY);
  });
  it('replaces an observation with the same subtotal and membership', () => {
    const m = addObservation(addObservation(EMPTY_MEMORY, 'wolt', wolt, 1), 'wolt', { ...wolt, serviceCents: 199 }, 2);
    expect(m.wolt).toEqual([{ ...wolt, serviceCents: 199, at: 2 }]);
  });
  it('keeps an observation with the same subtotal but other membership', () => {
    const m = addObservation(addObservation(EMPTY_MEMORY, 'wolt', wolt, 1), 'wolt', { ...wolt, member: null }, 2);
    expect(m.wolt).toHaveLength(2);
  });
  it('does not change the memory it was given', () => {
    addObservation(EMPTY_MEMORY, 'wolt', wolt, 1);
    expect(EMPTY_MEMORY).toEqual({ wolt: [], uber: [] });
  });
  it('keeps the newest 20 per app', () => {
    let m = EMPTY_MEMORY;
    for (let i = 0; i < 25; i++) m = addObservation(m, 'uber', { ...wolt, subtotalCents: 1000 + i }, i);
    expect(m.uber).toHaveLength(MAX_OBSERVATIONS);
    expect(m.uber[0]!.at).toBe(5);
    expect(m.wolt).toEqual([]);
  });
  it('learn reads, adds and writes fees.v1', async () => {
    const data: Record<string, unknown> = {};
    const area = { get: async (k: string) => ({ [k]: data[k] }), set: async (o: Record<string, unknown>) => void Object.assign(data, o) };
    const store = feeStore(area as never);
    await store.learn('wolt', wolt, 7);
    expect(await store.load()).toEqual({ wolt: [{ ...wolt, at: 7 }], uber: [] });
    expect(data[FEES_KEY]).toEqual({ wolt: [{ ...wolt, at: 7 }], uber: [] });
  });
  it('load survives a corrupt stored value', async () => {
    const area = { get: async (k: string) => ({ [k]: 'garbage' }), set: async () => undefined };
    expect(await feeStore(area as never).load()).toEqual(EMPTY_MEMORY);
  });
});
