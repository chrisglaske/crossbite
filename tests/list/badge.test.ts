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
    });
  });

  it('unknown gives no badge', () => {
    expect(chooseBadge('wolt', {}, { kind: 'unknown' }, 'en')).toBeNull();
  });

  it('matched but not delivering is closed-away', () => {
    const b = chooseBadge('wolt', { feeCents: 299 }, match({ delivering: false, feeCents: 0, deal: '2 für 1 Deal' }), 'en')!;
    expect(b).toMatchObject({ kind: 'closed-away', tone: 'muted', text: 'Closed on Uber Eats now', better: false });
    expect(b.label).toBe('Uber Eats: Closed on Uber Eats now');
  });

  it('deal there wins over fee and time', () => {
    const b = chooseBadge(
      'wolt',
      { deal: null, feeCents: 0, eta: eta(10, 20) },
      match({ deal: '2 für 1 Deal', feeCents: 299, eta: eta(40, 50) }),
      'en',
    )!;
    expect(b).toMatchObject({ kind: 'deal', tone: 'away', text: 'Deal there: 2 für 1 Deal', better: true });
    expect(b.label).toBe('Uber Eats: Deal there: 2 für 1 Deal');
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
    const deal = b.text.slice('Deal there: '.length);
    expect(deal).toHaveLength(28);
    expect(deal.endsWith('…')).toBe(true);
    expect(deal).toBe('30% Rabatt auf ausgewählte …');
  });

  it('free delivery there', () => {
    expect(chooseBadge('wolt', { feeCents: 199 }, match({ feeCents: 0 }), 'en')).toMatchObject({
      kind: 'fee',
      tone: 'away',
      text: 'Free delivery there',
      better: true,
    });
  });

  it('fee less there', () => {
    expect(chooseBadge('wolt', { feeCents: 299 }, match({ feeCents: 99 }), 'en')!.text).toBe('Delivery €2.00 less there');
  });

  it('49 cents is not enough, 50 is', () => {
    expect(chooseBadge('wolt', { feeCents: 148 }, match({ feeCents: 99 }), 'en')!.kind).toBe('also');
    expect(chooseBadge('wolt', { feeCents: 149 }, match({ feeCents: 99 }), 'en')!.kind).toBe('fee');
  });

  it('faster there', () => {
    expect(chooseBadge('wolt', { eta: eta(30, 40) }, match({ eta: eta(15, 25) }), 'en')).toMatchObject({
      kind: 'faster',
      tone: 'away',
      text: '15 min faster there',
      better: true,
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
      text: 'Better here',
      better: false,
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
    });
    expect(chooseBadge('wolt', { ...home, deal: 'A' }, match({ feeCents: 129, eta: eta(25, 35), deal: 'B' }), 'en')!.kind).toBe('same');
    expect(chooseBadge('wolt', home, match({ feeCents: 129, eta: eta(25, 35), deal: undefined }), 'en')!.text).toBe('Also on Uber Eats');
  });

  it('also when not enough data', () => {
    expect(chooseBadge('wolt', { feeCents: 99, eta: eta(20, 30), deal: null }, match({ feeCents: 99, eta: null, deal: null }), 'en')).toMatchObject({
      kind: 'also',
      tone: 'muted',
      text: 'Also on Uber Eats',
      label: 'Uber Eats: Also on Uber Eats',
      better: false,
    });
  });

  it('names Wolt as the other app on Uber pages', () => {
    expect(chooseBadge('uber', {}, { kind: 'none' }, 'en')).toMatchObject({ text: 'Only on Uber Eats', label: 'Not found on Wolt' });
    expect(chooseBadge('uber', {}, match({ delivering: false }), 'en')!.text).toBe('Closed on Wolt now');
  });

  it('speaks German', () => {
    expect(chooseBadge('wolt', { eta: eta(30, 40) }, match({ eta: eta(15, 25) }), 'de')!.text).toBe('Dort 15 Min. schneller');
    expect(chooseBadge('wolt', { feeCents: 299 }, match({ feeCents: 99 }), 'de')!.text).toBe('Dort Lieferung 2,00 € günstiger');
    expect(chooseBadge('wolt', {}, { kind: 'none' }, 'de')).toMatchObject({ text: 'Nur bei Wolt', label: 'Nicht bei Uber Eats gefunden' });
    expect(chooseBadge('wolt', { feeCents: 199 }, match({ feeCents: 0 }), 'de')!.text).toBe('Dort Lieferung gratis');
    expect(chooseBadge('wolt', { deal: null }, match({ deal: '2 für 1 Deal' }), 'de')!.text).toBe('Dort Angebot: 2 für 1 Deal');
    expect(chooseBadge('wolt', {}, match({ delivering: false }), 'de')!.text).toBe('Bei Uber Eats gerade geschlossen');
  });
});
