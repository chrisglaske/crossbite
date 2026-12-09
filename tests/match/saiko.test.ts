// Real menus of one restaurant on both apps (tests/fixtures/match/saiko.json, seen 2026-12-08).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { matchItems, type ItemMatch } from '../../src/match/items';
import type { MenuItem } from '../../src/model';

const f = JSON.parse(readFileSync(resolve(process.cwd(), 'tests/fixtures/match/saiko.json'), 'utf8')) as {
  wolt: [string, number][];
  ubereats: [string, number][];
};
const items = (p: string, l: [string, number][]): MenuItem[] => l.map(([name, priceCents], i) => ({ id: `${p}${i}`, name, priceCents, available: true }));
const matches = matchItems(items('w', f.wolt), items('u', f.ubereats));
const pairOf = (wolt: string): ItemMatch | undefined => matches.find((m) => m.wolt.name === wolt);

describe('matching the Saiko Sushi menus', () => {
  it('finds most items on both apps', () => {
    expect(matches.filter((m) => m.status === 'match').length).toBeGreaterThanOrEqual(175);
    expect(f.wolt.length - matches.length).toBeLessThanOrEqual(15);
  });

  it.each([
    ['Sake Maki', 'Sake Maki (6 Stück)'],
    ['Tamago Nigiri', 'Nigiri Tamago'],
    ['Ebi Avocado Maki', 'Ebi-Avocado Maki (6 Stück)'],
    ['Mini Saiko Roll Sake', 'Mini-Saiko Roll Sake (6 Stück)'],
    ['Spezial Ebi Roll', 'Special Ebi Rolls'],
    ['Coca-Cola® 0,2 l', 'Coca Cola 200 ml🥤'],
  ])('pairs %s with %s', (wolt, uber) => {
    expect(pairOf(wolt)).toMatchObject({ status: 'match', uber: { name: uber } });
  });

  it('keeps different items apart', () => {
    expect(pairOf('Sake Maki')?.uber.name).not.toBe('Salmon Maki');
    expect(pairOf('Salmon Maki')?.uber.name).toBe('Salmon Maki');
    expect(pairOf('Ebi Avocado Maki')?.uber.name).not.toBe('Big Avocado Maki');
    for (const m of matches.filter((x) => x.status === 'match')) {
      expect(/^big\b/i.test(m.uber.name), `${m.wolt.name} = ${m.uber.name}`).toBe(/^big\b/i.test(m.wolt.name));
    }
  });
});
