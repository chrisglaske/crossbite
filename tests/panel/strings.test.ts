import { describe, expect, it } from 'vitest';
import { S, langFromUrl, money, moneyShort } from '../../src/panel/strings';

describe('langFromUrl', () => {
  it('reads the language prefix of a wolt url', () => {
    expect(langFromUrl('https://wolt.com/de/deu/berlin/restaurant/x')).toBe('de');
    expect(langFromUrl('https://wolt.com/en/deu/berlin/restaurant/x')).toBe('en');
    expect(langFromUrl('https://wolt.com/deu/berlin/restaurant/x')).toBe('en');
    expect(langFromUrl('not a url')).toBe('en');
  });
});

describe('money', () => {
  it('formats per language', () => {
    expect(money(210, 'de')).toBe('2,10 €');
    expect(money(210, 'en')).toBe('€2.10');
    expect(money(0, 'de')).toBe('0,00 €');
  });
  it('uses U+2212 for negatives and no sign for positives', () => {
    expect(money(-40, 'de')).toBe('−0,40 €');
    expect(money(-40, 'en')).toBe('−€0.40');
    expect(money(40, 'de')).not.toMatch(/[+−-]/);
  });
});

describe('S labels', () => {
  it('has the radiogroup and table names', () => {
    expect([S.en.segLabel, S.en.tableLabel]).toEqual(['Filter menu items', 'Price breakdown']);
    expect([S.de.segLabel, S.de.tableLabel]).toEqual(['Menüartikel filtern', 'Preisaufschlüsselung']);
  });
});

describe('S', () => {
  it('has identical keys in both languages', () => {
    expect(Object.keys(S.de).sort()).toEqual(Object.keys(S.en).sort());
    for (const k of Object.keys(S.en) as (keyof typeof S.en)[]) {
      expect(typeof S.de[k]).toBe(typeof S.en[k]);
    }
  });
  it('builds parametrised strings', () => {
    expect(S.en.someMissing(1)).toBe("1 item isn't on Uber Eats, left out");
    expect(S.en.someMissing(3)).toBe("3 items aren't on Uber Eats, left out");
    expect(S.en.distance('0.4')).toBe('0.4 km from this Wolt branch');
    expect(S.de.distance('0,4')).toBe('0,4 km von dieser Wolt-Filiale');
    expect(S.en.bogo(1, 1)).toBe('2-for-1');
    expect(S.de.bogo(1, 1)).toBe('2 für 1');
    expect(S.de.percentOff(20)).toBe('20 % Rabatt');
    expect(S.en.footnote).toBe('Item prices, delivery and deals — service & small-order fees not included.');
    expect(S.de.footnote).toBe('Artikelpreise, Lieferung und Deals — Service- und Mindestbestellgebühren nicht enthalten.');
  });

  it('emptyCart is singular for one item', () => {
    expect(S.en.emptyCart(1, 2, 3)).toBe('1 item cheaper on Uber Eats, 2 on Wolt');
    expect(S.en.emptyCart(30, 12, 3)).toBe('30 items cheaper on Uber Eats, 12 on Wolt');
  });

  it('emptyCart omits a zero clause', () => {
    expect(S.en.emptyCart(0, 29, 3)).toBe('29 items cheaper on Wolt');
    expect(S.en.emptyCart(1, 0, 3)).toBe('1 item cheaper on Uber Eats');
    expect(S.en.emptyCart(0, 1, 3)).toBe('1 item cheaper on Wolt');
    expect(S.en.emptyCart(0, 0, 3)).toBe('Same prices on both apps');
    expect(S.en.emptyCart(0, 0, 0)).toBe('No item is cheaper on either app');
    expect(S.de.emptyCart(0, 0, 0)).toBe('Kein Artikel ist bei einer App günstiger');
    expect(S.de.emptyCart(0, 29, 3)).toBe('29 Artikel günstiger bei Wolt');
    expect(S.de.emptyCart(5, 0, 3)).toBe('5 Artikel günstiger bei Uber Eats');
    expect(S.de.emptyCart(5, 29, 3)).toBe('5 Artikel günstiger bei Uber Eats, 29 bei Wolt');
    expect(S.de.emptyCart(0, 0, 3)).toBe('Gleiche Preise bei beiden Apps');
  });

  it('freeFrom words a free-delivery threshold', () => {
    expect(S.en.freeFrom('€15')).toBe('€0 from €15');
    expect(S.de.freeFrom('15 €')).toBe('0 € ab 15 €');
  });
});

describe('moneyShort', () => {
  it('drops the decimals of whole euros only', () => {
    expect(moneyShort(1500, 'en')).toBe('€15');
    expect(moneyShort(1500, 'de')).toBe('15 €');
    expect(moneyShort(1550, 'en')).toBe('€15.50');
    expect(moneyShort(1550, 'de')).toBe('15,50 €');
    expect(moneyShort(0, 'en')).toBe('€0');
  });
});

describe('new copy', () => {
  it('amountOff', () => {
    expect(S.en.amountOff('€5.00')).toBe('€5.00 off');
    expect(S.de.amountOff('5,00 €')).toBe('5,00 € Rabatt');
  });
});

describe('heads-up strings', () => {
  it('words the checkout note per language and exactness', () => {
    expect(S.en.headsUpTitle).toBe('Uber Eats');
    expect(S.en.headsUpAmount('€2.00', true)).toBe('€2.00 cheaper');
    expect(S.en.headsUpAmount('€2.00', false)).toBe('at least €2.00 cheaper');
    expect(S.de.headsUpAmount('2,00 €', true)).toBe('2,00 € günstiger');
    expect(S.de.headsUpAmount('2,00 €', false)).toBe('mindestens 2,00 € günstiger');
    expect(S.en.headsUpBasisAll).toBe('Items & delivery compared');
    expect(S.en.headsUpBasisItems).toBe('Items only compared');
    expect(S.de.headsUpBasisAll).toBe('Artikel & Lieferung verglichen');
    expect(S.de.headsUpBasisItems).toBe('Nur Artikel verglichen');
    expect(S.en.headsUpOpen).toBe('Open ↗');
    expect(S.de.headsUpOpen).toBe('Öffnen ↗');
    expect(S.en.headsUpOpenLabel).toBe('Open on Uber Eats');
    expect(S.de.headsUpOpenLabel).toBe('Bei Uber Eats öffnen');
    expect(S.en.headsUpSame).toBe('Same price');
    expect(S.de.headsUpSame).toBe('Gleicher Preis');
    expect(S.en.headsUpSameBasisAll).toBe('Good to order here · items & delivery compared');
    expect(S.en.headsUpSameBasisItems).toBe('Good to order here · items only compared');
    expect(S.de.headsUpSameBasisAll).toBe('Hier gut bestellen · Artikel & Lieferung verglichen');
    expect(S.de.headsUpSameBasisItems).toBe('Hier gut bestellen · nur Artikel verglichen');
    expect(S.en.headsUpWoltTitle).toBe('Wolt');
    expect(S.de.headsUpWoltTitle).toBe('Wolt');
    expect(S.en.headsUpWoltAmount('€1.50', true)).toBe('€1.50 cheaper');
    expect(S.en.headsUpWoltAmount('€1.50', false)).toBe('at least €1.50 cheaper');
    expect(S.de.headsUpWoltAmount('1,50 €', true)).toBe('1,50 € günstiger');
    expect(S.de.headsUpWoltAmount('1,50 €', false)).toBe('mindestens 1,50 € günstiger');
    expect(S.en.headsUpWoltBasis).toBe('Than Uber Eats · good to order here');
    expect(S.de.headsUpWoltBasis).toBe('Als bei Uber Eats · hier gut bestellen');
    expect(S.en.dismiss).toBe('Dismiss');
    expect(S.de.dismiss).toBe('Ausblenden');
  });
});

describe('branch switcher strings', () => {
  it('words both directions in both languages', () => {
    expect([S.en.openWolt, S.de.openWolt]).toEqual(['Open on Wolt ↗', 'Bei Wolt öffnen ↗']);
    expect([S.en.comparedWith('X'), S.de.comparedWith('X')]).toEqual(['Compared with X', 'Verglichen mit X']);
    expect([S.en.change, S.de.change]).toEqual(['Change', 'Ändern']);
    expect([S.en.closeBranches, S.de.closeBranches]).toEqual(['Close', 'Schließen']);
    expect([S.en.branchListLabel, S.de.branchListLabel]).toEqual(['Other branches', 'Andere Filialen']);
    expect([S.en.segMissingWolt, S.de.segMissingWolt]).toEqual(['Not on Wolt', 'Nicht bei Wolt']);
    expect([S.en.noBranchWolt('B'), S.de.noBranchWolt('B')]).toEqual(['No B nearby on Wolt', 'Kein B in der Nähe bei Wolt']);
  });
});
