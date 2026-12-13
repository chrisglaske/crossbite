import { describe, expect, it } from 'vitest';
import { ago, APP_NAME, H, say, type HealthTextKey } from '../../src/health/strings';

describe('health strings', () => {
  it('has identical, non-empty keys in both languages', () => {
    expect(Object.keys(H.de).sort()).toEqual(Object.keys(H.en).sort());
    for (const k of Object.keys(H.en) as HealthTextKey[]) {
      expect(H.en[k].trim()).not.toBe('');
      expect(H.de[k].trim()).not.toBe('');
    }
  });

  it('uses the same variables in both languages', () => {
    const vars = (t: string) => [...t.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const k of Object.keys(H.en) as HealthTextKey[]) expect(vars(H.de[k]), k).toEqual(vars(H.en[k]));
  });

  it('uses sentence case for titles and buttons', () => {
    expect([H.en.section, H.en.checkAgain, H.en.copyReport]).toEqual(['Is Crossbite working?', 'Check again', 'Copy report for GitHub']);
    expect([H.de.section, H.de.checkAgain, H.de.copyReport]).toEqual(['Funktioniert Crossbite?', 'Erneut prüfen', 'Bericht für GitHub kopieren']);
  });

  it('has all seven check titles', () => {
    expect([H.en.titleWoltMenu, H.en.titleUberAccount, H.en.titleUberCart, H.en.titleCompareWolt, H.en.titleCompareUber, H.en.titleCheckout, H.en.titleFees]).toEqual([
      'Wolt menus and prices', 'Signed in to Uber Eats, address set', 'Uber Eats cart', 'Comparisons on Wolt', 'Comparisons on Uber Eats', 'Checkout note', 'Fees learned at checkout',
    ]);
    expect(H.de.titleFees).toBe('An der Kasse gelernte Gebühren');
  });

  it('fills variables', () => {
    expect(say('en', 'woltMenuOk', { n: 48, name: 'Falafel Baba' })).toBe('Read 48 items at Falafel Baba.');
    expect(say('de', 'problemsMany', { n: 3 })).toBe('3 Probleme gefunden.');
    expect(say('en', 'feesCounts', { w: '1 checkout', u: 'not yet' })).toBe('Wolt: 1 checkout · Uber Eats: not yet');
  });

  it('words relative times in both languages', () => {
    expect(ago(20_000, 'en')).toBe('just now');
    expect(ago(-5_000, 'de')).toBe('gerade eben');
    expect(ago(5 * 60_000, 'en')).toBe('5 minutes ago');
    expect(ago(5 * 60_000, 'de')).toBe('vor 5 Minuten');
    expect(ago(3 * 3_600_000 + 50 * 60_000, 'en')).toBe('3 hours ago');
    expect(ago(26 * 3_600_000, 'en')).toBe('yesterday');
    expect(ago(26 * 3_600_000, 'de')).toBe('gestern');
  });

  it('names the apps', () => {
    expect(APP_NAME).toEqual({ wolt: 'Wolt', uber: 'Uber Eats' });
  });
});

describe('list badge strings', () => {
  it('has the list badge texts in both languages', () => {
    const keys = ['titleListBadges', 'listOk', 'listNotYet', 'listOff', 'listBusy', 'listDataChanged', 'listFailed'] as const;
    expect(keys.map((k) => H.en[k])).toEqual([
      'Badges on restaurant lists',
      'Worked {ago} on {app}.',
      'Open a restaurant list on Wolt or Uber Eats to check this.',
      'Turned off in settings.',
      '{app} was busy, so badges paused for a few minutes.',
      '{app} changed its restaurant list data. Badges are paused until Crossbite is updated.',
      "Badges didn't load last time.",
    ]);
    expect(keys.map((k) => H.de[k])).toEqual([
      'Hinweise in Restaurantlisten',
      'Hat {ago} auf {app} funktioniert.',
      'Öffne eine Restaurantliste auf Wolt oder Uber Eats, um das zu prüfen.',
      'In den Einstellungen ausgeschaltet.',
      '{app} war ausgelastet, die Hinweise pausieren ein paar Minuten.',
      '{app} hat die Daten der Restaurantliste geändert. Die Hinweise pausieren, bis Crossbite aktualisiert ist.',
      'Die Hinweise wurden beim letzten Mal nicht geladen.',
    ]);
  });

  it('words listOk with the relative time', () => {
    expect(say('de', 'listOk', { ago: 'vor 5 Minuten', app: 'Wolt' })).toBe('Hat vor 5 Minuten auf Wolt funktioniert.');
    expect(say('en', 'listOk', { ago: '5 minutes ago', app: 'Uber Eats' })).toBe('Worked 5 minutes ago on Uber Eats.');
  });
});
