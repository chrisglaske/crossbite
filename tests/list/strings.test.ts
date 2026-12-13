import { describe, expect, it } from 'vitest';
import { L } from '../../src/list/strings';

/** Every string value, with functions called on sample arguments. */
function values(s: Record<string, unknown>): string[] {
  return Object.values(s).map((v) => (typeof v === 'function' ? (v as (...a: unknown[]) => string)('Wolt', 'Text', 3) : String(v)));
}

describe('list strings', () => {
  it('en and de have the same keys, and every value is non-empty', () => {
    expect(Object.keys(L.de).sort()).toEqual(Object.keys(L.en).sort());
    for (const lang of ['en', 'de'] as const) {
      for (const v of values(L[lang] as unknown as Record<string, unknown>)) expect(v.trim()).not.toBe('');
    }
  });

  it('no badge string says here or there', () => {
    for (const lang of ['en', 'de'] as const) {
      for (const v of values(L[lang] as unknown as Record<string, unknown>)) {
        expect(v).not.toMatch(/\b(here|there|hier|dort)\b/i);
      }
    }
  });

  it('names the app in every fact', () => {
    expect(L.en.faster('Wolt', 42)).toBe('Wolt: 42 min faster');
    expect(L.de.faster('Wolt', 42)).toBe('Wolt: 42 Min. schneller');
    expect(L.en.feeFree('Wolt')).toBe('Wolt: free delivery');
    expect(L.de.feeFree('Wolt')).toBe('Wolt: Lieferung gratis');
    expect(L.en.feeLess('Wolt', '€0.80')).toBe('Wolt: delivery €0.80 less');
    expect(L.de.feeLess('Wolt', '0,80 €')).toBe('Wolt: Lieferung 0,80 € günstiger');
    expect(L.en.deal('Wolt', '2 for 1')).toBe('Wolt deal: 2 for 1');
    expect(L.de.deal('Wolt', '2 für 1')).toBe('Wolt-Angebot: 2 für 1');
    expect(L.de.deal('Uber Eats', '2 für 1')).toBe('Uber-Eats-Angebot: 2 für 1');
    expect(L.en.homeBetter('Uber Eats')).toBe('Better on Uber Eats');
    expect(L.de.homeBetter('Uber Eats')).toBe('Besser bei Uber Eats');
  });

  it('has the chip copy', () => {
    expect(L.en.chip('Uber Eats', 4)).toBe('Better on Uber Eats (4)');
    expect(L.de.chip('Uber Eats', 4)).toBe('Besser bei Uber Eats (4)');
    expect(L.en.chipTitle('Wolt')).toBe("Fade restaurants that aren't better on Wolt");
    expect(L.de.chipTitle('Wolt')).toBe('Restaurants abblenden, die bei Wolt nicht besser sind');
  });
});
