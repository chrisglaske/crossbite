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

  it('has the chip copy', () => {
    expect(L.en.chip('Uber Eats', 4)).toBe('Better on Uber Eats (4)');
    expect(L.de.chip('Uber Eats', 4)).toBe('Besser bei Uber Eats (4)');
    expect(L.en.chipTitle('Wolt')).toBe("Fade restaurants that aren't better on Wolt");
    expect(L.de.chipTitle('Wolt')).toBe('Restaurants abblenden, die bei Wolt nicht besser sind');
  });
});
