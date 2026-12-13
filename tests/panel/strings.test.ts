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
  it('drops the texts the old order card used, and keeps the none kicker', () => {
    for (const k of ['orderKicker', 'save', 'saveAtLeast', 'saveAbout', 'itemsKicker', 'someMissing', 'someMissingWolt', 'footnoteRange']) {
      expect(k in S.en, k).toBe(false);
      expect(k in S.de, k).toBe(false);
    }
    expect([S.en.orderSameKicker, S.de.orderSameKicker]).toEqual(['Your order', 'Deine Bestellung']);
  });
  it('builds parametrised strings', () => {
    expect(S.en.sureMissingOne('Pommes', 'Uber Eats')).toBe("Pommes isn't on Uber Eats");
    expect(S.en.sureMissingMany(3, 'Uber Eats')).toBe("3 items aren't on Uber Eats");
    expect(S.en.distance('0.4')).toBe('0.4 km from this Wolt branch');
    expect(S.de.distance('0,4')).toBe('0,4 km von dieser Wolt-Filiale');
    expect(S.en.bogo(1, 1)).toBe('2-for-1');
    expect(S.de.bogo(1, 1)).toBe('2 für 1');
    expect(S.de.percentOff(20)).toBe('20 % Rabatt');
    expect(S.en.footnote).toBe('Includes items, deals, delivery, service and small-order fees. Not included: tips, credits and promo codes.');
    expect(S.de.footnote).toBe('Enthält Artikel, Deals, Lieferung, Service- und Kleinbestellgebühren. Nicht enthalten: Trinkgeld, Guthaben und Gutscheincodes.');
  });

  it('words fees, estimates and delivery times in both languages', () => {
    expect([S.en.serviceFee, S.de.serviceFee]).toEqual(['Service fee', 'Servicegebühr']);
    expect([S.en.smallOrderFee, S.de.smallOrderFee]).toEqual(['Small-order fee', 'Kleinbestellzuschlag']);
    expect([S.en.deliveryTime, S.de.deliveryTime]).toEqual(['Delivery time', 'Lieferzeit']);
    expect([S.en.minutes(20, 30), S.en.minutes(25, 25)]).toEqual(['20–30 min', '25 min']);
    expect([S.de.minutes(20, 30), S.de.minutes(25, 25)]).toEqual(['20–30 Min.', '25 Min.']);
    expect([S.en.approxCell('€1.49'), S.de.approxCell('1,49 €')]).toEqual(['≈ €1.49', '≈ 1,49 €']);
    expect([S.en.about('€1.49'), S.de.about('1,49 €')]).toEqual(['about €1.49', 'ca. 1,49 €']);
    expect([S.en.pillAbout('Wolt', '€0.69'), S.de.pillAbout('Wolt', '0,69 €')]).toEqual(['Wolt about −€0.69', 'Wolt ca. −0,69 €']);
    expect([S.en.verdictAbout('Wolt', '€0.69'), S.de.verdictAbout('Wolt', '0,69 €')]).toEqual(['Wolt is about €0.69 cheaper', 'Wolt ist ca. 0,69 € günstiger']);
    expect(S.en.footnoteItems).toBe("Items and deals only: delivery isn't known for this order yet, so fees aren't counted either.");
    expect(S.de.footnoteItems).toBe('Nur Artikel und Deals: Die Lieferung ist für diese Bestellung noch nicht bekannt, daher sind auch keine Gebühren eingerechnet.');
    expect(S.en.approxNote).toBe("≈ is an estimate. Crossbite learns each app's fees when you open its checkout.");
    expect(S.de.approxNote).toBe('≈ ist geschätzt. Crossbite lernt die Gebühren jeder App, wenn du dort die Kasse öffnest.');
    expect([S.en.sameAbout, S.de.sameAbout]).toEqual(['About the same on both', 'Etwa gleich bei beiden']);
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
    expect(S.en.headsUpAmount('€2.00', false, true)).toBe('about €2.00 cheaper');
    expect(S.de.headsUpAmount('2,00 €', false, true)).toBe('ca. 2,00 € günstiger');
    expect(S.en.headsUpWoltAmount('€2.00', false, true)).toBe('about €2.00 cheaper');
    expect(S.de.headsUpWoltAmount('2,00 €', false, true)).toBe('ca. 2,00 € günstiger');
    expect(S.en.headsUpSameAbout).toBe('About the same');
    expect(S.de.headsUpSameAbout).toBe('Etwa gleich');
    expect(S.en.headsUpBasisAll).toBe('Items, delivery & fees compared');
    expect(S.en.headsUpBasisItems).toBe('Items only compared');
    expect(S.de.headsUpBasisAll).toBe('Artikel, Lieferung & Gebühren verglichen');
    expect(S.de.headsUpBasisItems).toBe('Nur Artikel verglichen');
    expect(S.en.headsUpOpen).toBe('Open ↗');
    expect(S.de.headsUpOpen).toBe('Öffnen ↗');
    expect(S.en.headsUpOpenLabel).toBe('Open on Uber Eats');
    expect(S.de.headsUpOpenLabel).toBe('Bei Uber Eats öffnen');
    expect(S.en.headsUpSame).toBe('Same price');
    expect(S.de.headsUpSame).toBe('Gleicher Preis');
    expect(S.en.headsUpSameBasisAll).toBe('Good to order here · items, delivery & fees compared');
    expect(S.en.headsUpSameBasisItems).toBe('Good to order here · items only compared');
    expect(S.de.headsUpSameBasisAll).toBe('Hier gut bestellen · Artikel, Lieferung & Gebühren verglichen');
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

describe('verdict-first widget copy', () => {
  it('words the verdict-first widget in both languages', () => {
    expect(S.en.verdictCheaper('Wolt', '€2.29')).toBe('Wolt is €2.29 cheaper');
    expect(S.de.verdictCheaper('Wolt', '2,29 €')).toBe('Wolt ist 2,29 € günstiger');
    expect(S.en.verdictAtLeast('Wolt', '€1')).toBe('Wolt is at least €1 cheaper');
    expect(S.de.verdictAtLeast('Wolt', '1 €')).toBe('Wolt ist mindestens 1 € günstiger');
    expect(S.en.verdictAbout('Wolt', '€1')).toBe('Wolt is about €1 cheaper');
    expect(S.de.verdictAbout('Wolt', '1 €')).toBe('Wolt ist ca. 1 € günstiger');
    expect(S.en.verdictUpTo('Uber Eats', '€1.29')).toBe('Uber Eats is up to €1.29 cheaper');
    expect(S.de.verdictUpTo('Uber Eats', '1,29 €')).toBe('Uber Eats ist bis zu 1,29 € günstiger');
    expect([S.en.tooClose, S.de.tooClose]).toEqual(['Too close to call', 'Zu knapp für ein Urteil']);
    expect([S.en.pillUpTo('Wolt', '€1'), S.de.pillUpTo('Wolt', '1 €')]).toEqual(['Wolt up to −€1', 'Wolt bis zu −1 €']);
    expect([S.en.kickerAllIn, S.de.kickerAllIn]).toEqual(['Your order, everything included', 'Deine Bestellung, alles inklusive']);
    expect([S.en.kickerItems, S.de.kickerItems]).toEqual(['Your order, items and deals only', 'Deine Bestellung, nur Artikel und Deals']);
    expect(S.en.itemsCount(1, 1)).toBe('1 item');
    expect(S.en.itemsCount(3, 3)).toBe('3 items');
    expect(S.en.itemsCount(2, 3)).toBe('2 of 3 items');
    expect(S.de.itemsCount(3, 3)).toBe('3 Artikel');
    expect(S.de.itemsCount(2, 3)).toBe('2 von 3 Artikeln');
    expect(S.en.sureExact(1, 1)).toBe('Exact for 1 of 1 item');
    expect(S.en.sureExact(3, 3)).toBe('Exact for 3 of 3 items');
    expect(S.de.sureExact(3, 3)).toBe('Exakt für 3 von 3 Artikeln');
    expect(S.de.sureExact(1, 1)).toBe('Exakt für 1 von 1 Artikel');
    expect(S.en.sureUnsure('Big Mac', 0)).toBe('not sure about Big Mac');
    expect(S.en.sureUnsure('Big Mac', 2)).toBe('not sure about Big Mac and 2 more');
    expect(S.de.sureUnsure('Big Mac', 2)).toBe('unsicher bei Big Mac und 2 weiteren');
    expect(S.en.sureMissingOne('Pommes', 'Uber Eats')).toBe("Pommes isn't on Uber Eats");
    expect(S.de.sureMissingOne('Pommes', 'Wolt')).toBe('Pommes gibt es nicht bei Wolt');
    expect(S.en.sureMissingMany(2, 'Wolt')).toBe("2 items aren't on Wolt");
    expect(S.de.sureMissingMany(2, 'Uber Eats')).toBe('2 Artikel gibt es nicht bei Uber Eats');
    expect([S.en.onCheaper, S.de.onCheaper]).toEqual(["You're on the cheaper app", 'Du bist schon in der günstigeren App']);
    expect([S.en.itemsTotal, S.de.itemsTotal]).toEqual(['Items total', 'Artikel gesamt']);
    expect([S.en.showItems, S.en.hideItems, S.de.showItems, S.de.hideItems]).toEqual(['Show items', 'Hide items', 'Artikel anzeigen', 'Artikel ausblenden']);
    expect([S.en.unsureLine, S.de.unsureLine]).toEqual(['Not sure this is the same item', 'Unsicher, ob es derselbe Artikel ist']);
    expect([S.en.details, S.de.details]).toEqual(['Details', 'Details']);
    expect([S.en.faster, S.de.faster]).toEqual(['Faster', 'Schneller']);
    expect([S.en.rangeNote, S.de.rangeNote]).toEqual(['The delivery fee is a range, so the total is too.', 'Die Liefergebühr ist eine Spanne, daher auch die Summe.']);
    expect(S.en.memberDeliveryLearned('Wolt', 'Wolt+')).toBe('Wolt: €0 delivery with Wolt+ at this order size, as at your earlier checkouts.');
    expect(S.de.memberDeliveryLearned('Wolt', 'Wolt+')).toBe('Wolt: 0 € Lieferung mit Wolt+ bei dieser Bestellgröße, wie bei deinen früheren Bestellungen.');
    expect(S.en.memberDeliveryGuess('Wolt', 'Wolt+', '€12')).toBe('Wolt: delivery counted as €0 with Wolt+ from €12 (≈: none of your Wolt checkouts confirms it for this order size yet).');
    expect(S.de.memberDeliveryGuess('Wolt', 'Wolt+', '12 €')).toBe('Wolt: Lieferung mit Wolt+ ab 12 € als 0 € gerechnet (≈: noch keine deiner Bestellungen bei Wolt bestätigt das für diese Bestellgröße).');
    expect(S.en.otherBranchListed("McDonald's")).toBe("Another McDonald's branch is close by — open Details to check or change it.");
    expect(S.de.otherBranchListed("McDonald's")).toBe("Eine weitere McDonald's-Filiale ist in der Nähe — unter Details prüfen oder ändern.");
  });
});

describe('star texts', () => {
  it('names the star control in both languages', () => {
    expect([S.en.star, S.en.starred, S.en.starsFull]).toEqual(['Star this restaurant', 'Starred — click to remove', 'You can star up to 50 restaurants. Remove one in the Crossbite panel.']);
    expect([S.de.star, S.de.starred, S.de.starsFull]).toEqual(['Restaurant merken', 'Gemerkt — klicken zum Entfernen', 'Du kannst bis zu 50 Restaurants merken. Entferne eins im Crossbite-Panel.']);
  });
});

describe('cantCheckWolt', () => {
  it('reads plainly in both languages', () => {
    expect(S.en.cantCheckWolt).toBe("Can't check on Wolt");
    expect(S.de.cantCheckWolt).toBe('Auf Wolt nicht prüfbar');
  });
});
