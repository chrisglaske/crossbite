import { describe, expect, it } from 'vitest';
import { deliveryRange, freeDeliveryFromCents } from '../src/fees';

describe('freeDeliveryFromCents', () => {
  it('reads the german threshold', () => {
    expect(freeDeliveryFromCents('0 € Liefergebühr für 15 € oder mehr')).toBe(1500);
  });
  it('reads the english threshold', () => {
    expect(freeDeliveryFromCents('€0 delivery fee on orders over €15')).toBe(1500);
  });
  it('returns null otherwise', () => {
    expect(freeDeliveryFromCents('€1.29')).toBeNull();
    expect(freeDeliveryFromCents('')).toBeNull();
  });
});

describe('deliveryRange', () => {
  it('reads a fixed fee that carries a fee word', () => {
    const p = (c: number) => ({ minCents: c, maxCents: c });
    expect(deliveryRange('1,49 € Liefergebühr', 0)).toEqual(p(149));
    expect(deliveryRange('0 € Liefergebühr', 0)).toEqual(p(0));
    expect(deliveryRange('€1.49 Delivery Fee', 0)).toEqual(p(149));
    expect(deliveryRange('Lieferung 1,99 €', 0)).toEqual(p(199));
    expect(deliveryRange('Delivery €1.99', 0)).toEqual(p(199));
  });
  it('never reads a threshold label as one price', () => {
    expect(deliveryRange('€0 Delivery Fee on €15+', 0)).toBeNull();
    expect(deliveryRange('0 € Liefergebühr für 15 € oder mehr', 0)).toBeNull();
    expect(deliveryRange('Delivery fee tbd', 0)).toBeNull();
  });
  it('parses both live range formats', () => {
    expect(deliveryRange('0 € - 1,29 €', 0)).toEqual({ minCents: 0, maxCents: 129 });
    expect(deliveryRange('€0 - €1.29', 0)).toEqual({ minCents: 0, maxCents: 129 });
  });
  it('applies a free-delivery threshold only when reached', () => {
    const label = '0 € Liefergebühr für 15 € oder mehr';
    expect(deliveryRange(label, 1499)).toBeNull();
    expect(deliveryRange(label, 1500)).toEqual({ minCents: 0, maxCents: 0 });
  });
  it('parses a single price', () => {
    expect(deliveryRange('€1.29', 0)).toEqual({ minCents: 129, maxCents: 129 });
  });
  it('returns null for garbage or missing labels', () => {
    expect(deliveryRange('free!', 0)).toBeNull();
    expect(deliveryRange(undefined, 0)).toBeNull();
    expect(deliveryRange(null, 0)).toBeNull();
  });
});
