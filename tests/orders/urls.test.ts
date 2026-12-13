import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { uberOrderId, woltOrderId } from '../../src/orders/urls';

// JSON fixtures are read like the others (readFileSync + JSON.parse); tsconfig has no resolveJsonModule.
const table = JSON.parse(readFileSync('tests/fixtures/orders/urls.json', 'utf8')) as Record<
  'wolt' | 'uber',
  [string, string | null][]
>;

describe('woltOrderId', () => {
  it.each(table.wolt)('%s → %s', (url, id) => expect(woltOrderId(url)).toBe(id));
  it('returns null for unparsable input', () => expect(woltOrderId('not a url')).toBeNull());
});

describe('uberOrderId', () => {
  it.each(table.uber)('%s → %s', (url, id) => expect(uberOrderId(url)).toBe(id));
  it('returns null for unparsable input', () => expect(uberOrderId('not a url')).toBeNull());
});
