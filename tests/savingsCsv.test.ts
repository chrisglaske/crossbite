import { describe, expect, it } from 'vitest';
import type { SavedOrder } from '../src/savings';
import { csvFileName, savingsCsv } from '../src/savingsCsv';

const AT = new Date(2026, 11, 4, 19).getTime();
const order = (o: Partial<SavedOrder> = {}): SavedOrder => ({
  key: 'uber:0123456789abcdef', app: 'uber', restaurant: 'McD', paidCents: 1840, savingCents: 280, otherCents: 2120,
  basis: 'all-in', exact: true, approx: false, at: AT, ...o,
});
const rows = (csv: string) => csv.slice(1).split('\r\n');

describe('savingsCsv', () => {
  it('writes an English file with commas and dot decimals', () => {
    const csv = savingsCsv([order({ restaurant: "McDonald's" })], 'en');
    expect(csv.startsWith('﻿')).toBe(true);
    expect(rows(csv)).toEqual(['date,app,restaurant,paid,other app,saved,basis,estimate', "2026-12-04,Uber Eats,McDonald's,18.40,21.20,2.80,whole order,no", '']);
  });

  it('writes a German file with semicolons and decimal commas', () => {
    expect(rows(savingsCsv([order({ app: 'wolt', key: 'wolt:0123456789abcdef' })], 'de'))).toEqual([
      'Datum;App;Restaurant;Bezahlt;Andere App;Gespart;Basis;Schätzung',
      '2026-12-04;Wolt;McD;18,40;21,20;2,80;ganze Bestellung;nein',
      '',
    ]);
  });

  it('writes negative savings with a minus sign', () => {
    const r = rows(savingsCsv([order({ paidCents: 2000, savingCents: -90, otherCents: 1910 })], 'en'))[1]!.split(',');
    expect(r[5]).toBe('-0.90');
    expect(rows(savingsCsv([order({ savingCents: -1205 })], 'de'))[1]!.split(';')[5]).toBe('-12,05');
  });

  it('marks items-only and estimated orders', () => {
    expect(rows(savingsCsv([order({ basis: 'items' })], 'en'))[1]!.split(',').slice(6)).toEqual(['items only', 'no']);
    expect(rows(savingsCsv([order({ approx: true })], 'en'))[1]!.split(',')[7]).toBe('yes');
    expect(rows(savingsCsv([order({ exact: false })], 'de'))[1]!.split(';').slice(6)).toEqual(['ganze Bestellung', 'ja']);
    expect(rows(savingsCsv([order({ basis: 'items' })], 'de'))[1]!.split(';')[6]).toBe('nur Artikel');
  });

  it('lists the orders oldest first', () => {
    const csv = savingsCsv([order({ at: AT, restaurant: 'New' }), order({ at: AT - 86_400_000 * 3, restaurant: 'Old' })], 'en');
    expect(rows(csv).slice(1, 3).map((r) => r.split(',')[2])).toEqual(['Old', 'New']);
  });

  it('guards text cells against formulas and quotes separators', () => {
    expect(rows(savingsCsv([order({ restaurant: '=HYPERLINK("x")' })], 'en'))[1]).toContain(`,"'=HYPERLINK(""x"")",`);
    expect(rows(savingsCsv([order({ restaurant: 'Bao; Bar' })], 'de'))[1]).toContain(';"Bao; Bar";');
    expect(rows(savingsCsv([order({ restaurant: 'Bao; Bar' })], 'en'))[1]).toContain(',Bao; Bar,');
    expect(rows(savingsCsv([order({ restaurant: 'A, B' })], 'en'))[1]).toContain(',"A, B",');
    expect(rows(savingsCsv([order({ restaurant: 'A, B' })], 'de'))[1]).toContain(';A, B;');
    expect(rows(savingsCsv([order({ restaurant: '+49' })], 'en'))[1]).toContain(",'+49,");
    expect(rows(savingsCsv([order({ restaurant: '@x' })], 'en'))[1]).toContain(",'@x,");
    expect(rows(savingsCsv([order({ restaurant: '-x' })], 'en'))[1]).toContain(",'-x,");
    expect(rows(savingsCsv([order({ restaurant: '\tx' })], 'en'))[1]).toContain(",'\tx,");
    expect(savingsCsv([order({ restaurant: 'a\nb' })], 'en')).toContain(',"a\nb",');
  });

  it('writes only the header with no orders', () => {
    expect(savingsCsv([], 'en')).toBe('﻿date,app,restaurant,paid,other app,saved,basis,estimate\r\n');
  });
});

describe('csvFileName', () => {
  it('names the file by local date', () => expect(csvFileName(new Date(2026, 11, 12, 23, 59).getTime())).toBe('crossbite-savings-2026-12-12.csv'));
});
