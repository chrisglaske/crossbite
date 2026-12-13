import { describe, expect, it } from 'vitest';
import { chooseBadge } from '../../src/list/badge';
import type { ListFacts, ListResult } from '../../src/list/types';

const facts = (f: Partial<ListFacts> = {}): ListFacts => ({ delivering: true, eta: null, feeCents: null, deal: undefined, ...f });
const eta = (minMinutes: number, maxMinutes: number) => ({ minMinutes, maxMinutes });
const match = (away: Partial<ListFacts> = {}): ListResult => ({
  kind: 'match',
  away: { ...facts(away), id: 'u1', name: "McDonald's Titania Palast", url: 'https://www.ubereats.com/store/x/y' },
  home: null,
});

describe('chooseBadge', () => {
  it('none gives only-home', () => {
    expect(chooseBadge('wolt', {}, { kind: 'none' }, 'en')).toEqual({
      kind: 'only-home',
      tone: 'home',
      text: 'Only on Wolt',
      label: 'Not found on Uber Eats',
      better: false,
      app: 'wolt',
    });
  });

  it('unknown gives no badge', () => {
    expect(chooseBadge('wolt', {}, { kind: 'unknown' }, 'en')).toBeNull();
  });

  it('matched but not delivering is closed-away', () => {
    const b = chooseBadge('wolt', { feeCents: 299 }, match({ delivering: false, feeCents: 0, deal: '2 für 1 Deal' }), 'en')!;
    expect(b).toMatchObject({ kind: 'closed-away', tone: 'muted', text: 'Closed on Uber Eats now', better: false, app: 'uber' });
    expect(b.label).toBe('Closed on Uber Eats now');
  });

  it('an away deal wins over fee and time', () => {
    const b = chooseBadge(
      'wolt',
      { deal: null, feeCents: 0, eta: eta(10, 20) },
      match({ deal: '2 für 1 Deal', feeCents: 299, eta: eta(40, 50) }),
      'en',
    )!;
    expect(b).toMatchObject({ kind: 'deal', tone: 'away', text: 'Uber Eats deal: 2 für 1 Deal', better: true, app: 'uber' });
    expect(b.label).toBe('Uber Eats deal: 2 für 1 Deal');
  });

  it('an unknown deal is never a win or a loss', () => {
    expect(chooseBadge('wolt', { deal: '10 % Rabatt' }, match({ deal: undefined }), 'en')).toMatchObject({
      kind: 'also',
      text: 'Also on Uber Eats',
    });
    const b = chooseBadge('wolt', { deal: undefined, feeCents: 299 }, match({ deal: '2 für 1 Deal', feeCents: 99 }), 'en')!;
    expect(b.kind).toBe('fee');
  });

  it('deal label is cut at 28 characters', () => {
    const b = chooseBadge('wolt', { deal: null }, match({ deal: '30% Rabatt auf ausgewählte Artikel' }), 'en')!;
    const deal = b.text.slice('Uber Eats deal: '.length);
    expect(deal).toHaveLength(28);
    expect(deal.endsWith('…')).toBe(true);
    expect(deal).toBe('30% Rabatt auf ausgewählte …');
  });

  it('free delivery on the other app', () => {
    expect(chooseBadge('wolt', { feeCents: 199 }, match({ feeCents: 0 }), 'en')).toMatchObject({
      kind: 'fee',
      tone: 'away',
      text: 'Uber Eats: free delivery',
      better: true,
      app: 'uber',
    });
  });

  it('fee less on the other app', () => {
    expect(chooseBadge('wolt', { feeCents: 299 }, match({ feeCents: 99 }), 'en')!.text).toBe('Uber Eats: delivery €2.00 less');
  });

  it('49 cents is not enough, 50 is', () => {
    expect(chooseBadge('wolt', { feeCents: 148 }, match({ feeCents: 99 }), 'en')!.kind).toBe('also');
    expect(chooseBadge('wolt', { feeCents: 149 }, match({ feeCents: 99 }), 'en')!.kind).toBe('fee');
  });

  it('faster on the other app', () => {
    expect(chooseBadge('wolt', { eta: eta(30, 40) }, match({ eta: eta(15, 25) }), 'en')).toMatchObject({
      kind: 'faster',
      tone: 'away',
      text: 'Uber Eats: 15 min faster',
      label: 'Uber Eats: 15 min faster',
      better: true,
      app: 'uber',
    });
  });

  it('9 minutes is not enough, 10 is', () => {
    expect(chooseBadge('wolt', { eta: eta(24, 34) }, match({ eta: eta(15, 25) }), 'en')!.kind).toBe('also');
    expect(chooseBadge('wolt', { eta: eta(25, 35) }, match({ eta: eta(15, 25) }), 'en')!.kind).toBe('faster');
  });

  it('home better', () => {
    expect(chooseBadge('wolt', { feeCents: 0 }, match({ feeCents: 199 }), 'en')).toMatchObject({
      kind: 'home-better',
      tone: 'home',
      text: 'Better on Wolt',
      label: 'Better on Wolt',
      better: false,
      app: 'wolt',
    });
    expect(chooseBadge('wolt', { eta: eta(10, 20) }, match({ eta: eta(30, 40) }), 'en')!.kind).toBe('home-better');
    expect(chooseBadge('wolt', { deal: '10 % Rabatt' }, match({ deal: null }), 'en')!.kind).toBe('home-better');
  });

  it('same when everything is known and close', () => {
    const home = { feeCents: 99, eta: eta(20, 30), deal: null };
    expect(chooseBadge('wolt', home, match({ feeCents: 129, eta: eta(25, 35), deal: null }), 'en')).toMatchObject({
      kind: 'same',
      tone: 'same',
      text: 'Same on Uber Eats',
      better: false,
      app: 'uber',
    });
    expect(chooseBadge('wolt', { ...home, deal: 'A' }, match({ feeCents: 129, eta: eta(25, 35), deal: 'B' }), 'en')!.kind).toBe('same');
    expect(chooseBadge('wolt', home, match({ feeCents: 129, eta: eta(25, 35), deal: undefined }), 'en')!.text).toBe('Also on Uber Eats');
  });

  it('also when not enough data', () => {
    expect(chooseBadge('wolt', { feeCents: 99, eta: eta(20, 30), deal: null }, match({ feeCents: 99, eta: null, deal: null }), 'en')).toMatchObject({
      kind: 'also',
      tone: 'muted',
      text: 'Also on Uber Eats',
      label: 'Also on Uber Eats',
      app: 'uber',
      better: false,
    });
  });

  it('names Wolt as the other app on Uber pages', () => {
    expect(chooseBadge('uber', {}, { kind: 'none' }, 'en')).toMatchObject({ text: 'Only on Uber Eats', label: 'Not found on Wolt' });
    expect(chooseBadge('uber', {}, match({ delivering: false }), 'en')).toMatchObject({ text: 'Closed on Wolt now', app: 'wolt' });
  });

  it('on Uber pages names Wolt on away facts and Uber Eats when Uber is better', () => {
    expect(chooseBadge('uber', { eta: eta(60, 70) }, match({ eta: eta(15, 25) }), 'en')).toMatchObject({
      kind: 'faster',
      text: 'Wolt: 45 min faster',
      label: 'Wolt: 45 min faster',
      app: 'wolt',
    });
    expect(chooseBadge('uber', { eta: eta(57, 67) }, match({ eta: eta(15, 25) }), 'en')!.text).toBe('Wolt: 42 min faster');
    expect(chooseBadge('uber', { feeCents: 0 }, match({ feeCents: 199 }), 'en')).toMatchObject({
      kind: 'home-better',
      text: 'Better on Uber Eats',
      label: 'Better on Uber Eats',
      app: 'uber',
    });
    expect(chooseBadge('uber', {}, { kind: 'none' }, 'en')).toMatchObject({ kind: 'only-home', app: 'uber' });
    expect(chooseBadge('uber', { feeCents: 199 }, match({ feeCents: 0 }), 'en')!.text).toBe('Wolt: free delivery');
    expect(chooseBadge('uber', { deal: null }, match({ deal: '2 für 1 Deal' }), 'en')!.text).toBe('Wolt deal: 2 für 1 Deal');
  });

  it('on Wolt pages names Uber Eats on away facts and Wolt when Wolt is better', () => {
    expect(chooseBadge('wolt', { eta: eta(25, 35) }, match({ eta: eta(15, 25) }), 'en')).toMatchObject({ text: 'Uber Eats: 10 min faster', app: 'uber' });
    expect(chooseBadge('wolt', { eta: eta(10, 20) }, match({ eta: eta(30, 40) }), 'en')).toMatchObject({ text: 'Better on Wolt', app: 'wolt' });
  });

  it('speaks German on Uber pages', () => {
    expect(chooseBadge('uber', { eta: eta(57, 67) }, match({ eta: eta(15, 25) }), 'de')).toMatchObject({
      text: 'Wolt: 42 Min. schneller',
      label: 'Wolt: 42 Min. schneller',
    });
    expect(chooseBadge('uber', { feeCents: 0 }, match({ feeCents: 199 }), 'de')!.text).toBe('Besser bei Uber Eats');
    expect(chooseBadge('uber', { deal: null }, match({ deal: '2 für 1 Deal' }), 'de')!.text).toBe('Wolt-Angebot: 2 für 1 Deal');
  });

  it('speaks German', () => {
    expect(chooseBadge('wolt', { eta: eta(30, 40) }, match({ eta: eta(15, 25) }), 'de')!.text).toBe('Uber Eats: 15 Min. schneller');
    expect(chooseBadge('wolt', { feeCents: 299 }, match({ feeCents: 99 }), 'de')!.text).toBe('Uber Eats: Lieferung 2,00 € günstiger');
    expect(chooseBadge('wolt', {}, { kind: 'none' }, 'de')).toMatchObject({ text: 'Nur bei Wolt', label: 'Nicht bei Uber Eats gefunden' });
    expect(chooseBadge('wolt', { feeCents: 199 }, match({ feeCents: 0 }), 'de')!.text).toBe('Uber Eats: Lieferung gratis');
    expect(chooseBadge('wolt', { deal: null }, match({ deal: '2 für 1 Deal' }), 'de')!.text).toBe('Uber-Eats-Angebot: 2 für 1 Deal');
    expect(chooseBadge('wolt', {}, match({ delivering: false }), 'de')!.text).toBe('Bei Uber Eats gerade geschlossen');
  });
});
