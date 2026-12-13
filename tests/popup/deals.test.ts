import { describe, expect, it } from 'vitest';
import { dealText, seenText } from '../../src/popup/deals';
import type { Lang } from '../../src/panel/strings';
import type { SideDeal } from '../../src/stars';

const DAY = 86_400_000;
const NONE: SideDeal = { cart: null, itemDeals: 0, freeDelivery: false };

describe('dealText', () => {
  it.each<[SideDeal, Lang, string]>([
    [{ cart: { percent: 20, amountOffCents: null, minTotalCents: 2500 }, itemDeals: 0, freeDelivery: false }, 'en', '20% off from €25'],
    [{ cart: { percent: 20, amountOffCents: null, minTotalCents: 2500 }, itemDeals: 0, freeDelivery: false }, 'de', '20 % Rabatt ab 25 €'],
    [{ cart: { percent: 10, amountOffCents: null, minTotalCents: 0 }, itemDeals: 0, freeDelivery: false }, 'en', '10% off your order'],
    [{ cart: { percent: 10, amountOffCents: null, minTotalCents: 0 }, itemDeals: 0, freeDelivery: false }, 'de', '10 % Rabatt auf die Bestellung'],
    [{ cart: { percent: null, amountOffCents: 500, minTotalCents: 2000 }, itemDeals: 0, freeDelivery: false }, 'de', '5 € Rabatt ab 20 €'],
    [{ cart: { percent: null, amountOffCents: 500, minTotalCents: 0 }, itemDeals: 0, freeDelivery: false }, 'en', '€5 off your order'],
    [{ cart: null, itemDeals: 1, freeDelivery: true }, 'en', '1 item deal'],
    [{ cart: null, itemDeals: 1, freeDelivery: false }, 'de', '1 Artikel-Angebot'],
    [{ cart: null, itemDeals: 3, freeDelivery: false }, 'de', '3 Artikel-Angebote'],
    [{ cart: { percent: 20, amountOffCents: null, minTotalCents: 2500 }, itemDeals: 2, freeDelivery: false }, 'en', '20% off from €25 + 2 item deals'],
    [{ cart: { percent: 20, amountOffCents: null, minTotalCents: 2500 }, itemDeals: 1, freeDelivery: false }, 'de', '20 % Rabatt ab 25 € + 1 Artikel-Angebot'],
    [{ cart: null, itemDeals: 0, freeDelivery: true }, 'de', 'Kostenlose Lieferung'],
    [{ cart: null, itemDeals: 0, freeDelivery: true }, 'en', 'Free delivery'],
    [NONE, 'en', 'No deals'],
    [NONE, 'de', 'Keine Angebote'],
  ])('deal text %#', (d, lang, text) => expect(dealText(d, lang).text).toBe(text));

  it('marks "No deals" as no deal and the rest as a deal', () => {
    expect(dealText(NONE, 'en').any).toBe(false);
    expect(dealText({ ...NONE, freeDelivery: true }, 'en').any).toBe(true);
  });
});

describe('seenText', () => {
  it('words when it was seen', () => {
    expect(seenText(0, 'en')).toBe('Seen today');
    expect(seenText(DAY - 1, 'en')).toBe('Seen today');
    expect(seenText(DAY, 'de')).toBe('Gestern gesehen');
    expect(seenText(DAY, 'en')).toBe('Seen yesterday');
    expect(seenText(2 * DAY, 'en')).toBe('Seen 2 days ago');
    expect(seenText(5 * DAY, 'de')).toBe('Vor 5 Tagen gesehen');
    expect(seenText(0, 'de')).toBe('Heute gesehen');
  });

  it('treats a time in the future as today', () => expect(seenText(-3 * DAY, 'en')).toBe('Seen today'));
});
