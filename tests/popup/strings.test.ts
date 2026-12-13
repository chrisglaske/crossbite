import { describe, expect, it } from 'vitest';
import { P } from '../../src/popup/strings';

describe('panel strings', () => {
  it('has the same keys in English and German', () => expect(Object.keys(P.de).sort()).toEqual(Object.keys(P.en).sort()));

  it('uses the spec copy', () => {
    expect(P.en.thisTab).toBe('This tab');
    expect(P.de.yours).toBe('Deine Restaurants');
    expect(P.en.onApp('Saiko Ramen', 'Wolt')).toBe('Saiko Ramen on Wolt');
    expect(P.de.onApp('Saiko Ramen', 'Wolt')).toBe('Saiko Ramen bei Wolt');
    expect(P.en.elsewhere).toBe('Open a restaurant on Wolt or Uber Eats and Crossbite compares it here.');
    expect(P.de.reload).toBe('Lade diesen Tab neu, um ihn zu vergleichen.');
    expect(P.en.browse('Uber Eats')).toBe('Open a restaurant to compare it with Uber Eats.');
    expect(P.de.loading('Wolt')).toBe('Wird mit Wolt verglichen…');
    expect(P.de.howTo).toBe('So aktualisierst du');
    expect(P.en.unofficial).toBe('Unofficial. Not affiliated with Wolt or Uber.');
  });

  it('names app links for screen readers', () => {
    expect(P.en.openOn('Saiko Ramen', 'Uber Eats')).toBe('Open Saiko Ramen on Uber Eats');
    expect(P.de.openOn('Saiko Ramen', 'Wolt')).toBe('Saiko Ramen bei Wolt öffnen');
    expect(P.de.removeLabel('Saiko Ramen')).toBe('Saiko Ramen aus deinen Restaurants entfernen');
  });

  it('words orders in singular and plural', () => {
    expect(P.en.ordersLine(1, 1)).toBe('1 order, 1 of them on the cheaper app');
    expect(P.en.ordersLine(14, 9)).toBe('14 orders, 9 of them on the cheaper app');
    expect(P.de.ordersLine(1, 0)).toBe('1 Bestellung, 0 davon in der günstigeren App');
    expect(P.de.ordersLine(14, 9)).toBe('14 Bestellungen, 9 davon in der günstigeren App');
  });
});
