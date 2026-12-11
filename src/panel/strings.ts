export type Lang = 'de' | 'en';

export function langFromUrl(url: string): Lang {
  try {
    return new URL(url).pathname.split('/')[1] === 'de' ? 'de' : 'en';
  } catch {
    return 'en';
  }
}

const MINUS = '−';

function amount(cents: number, lang: Lang): string {
  const abs = Math.abs(Math.round(cents));
  const whole = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+$)/g, lang === 'de' ? '.' : ',');
  const frac = String(abs % 100).padStart(2, '0');
  const num = `${whole}${lang === 'de' ? ',' : '.'}${frac}`;
  return lang === 'de' ? `${num} €` : `€${num}`;
}

/** Euro amount; negative gets U+2212, positive no sign. */
export function money(cents: number, lang: Lang): string {
  return (Math.round(cents) < 0 ? MINUS : '') + amount(cents, lang);
}

/** Whole euros without decimals ("€15" / "15 €"), else money(). */
export function moneyShort(cents: number, lang: Lang): string {
  const c = Math.round(cents);
  if (c % 100 !== 0) return money(c, lang);
  const whole = `${c < 0 ? MINUS : ''}${Math.abs(c) / 100}`;
  return lang === 'de' ? `${whole} €` : c < 0 ? `${MINUS}€${Math.abs(c) / 100}` : `€${whole}`;
}

export interface Strings {
  loading: string;
  /** Uber Eats home: Wolt is the app being checked */
  loadingWolt: string;
  noAddress: string;
  noAddressLink: string;
  noAddressAfter: string;
  noBranchTitle: string;
  noBranchTitleWolt: string;
  noBranch(brand: string): string;
  noBranchWolt(brand: string): string;
  error: string;
  noAnswer: string;
  extensionUpdated: string;
  dataChanged: string;
  /** Wolt rate-limited the request (HTTP 429) */
  woltBusy: string;

  same: string;
  someMissing(n: number): string;
  someMissingWolt(n: number): string;
  noneMatched: string;
  noneMatchedWolt: string;
  emptyCart(cheaperUber: number, cheaperWolt: number, same: number): string;
  freeFrom(threshold: string): string;

  items: string;
  delivery: string;
  deals: string;
  openUber: string;
  openWolt: string;
  comparedWith(name: string): string;
  change: string;
  closeBranches: string;
  branchListLabel: string;
  distanceUber(km: string): string;
  headsUpTitle: string;
  headsUpAmount(amount: string, exact: boolean): string;
  headsUpBasisAll: string;
  headsUpBasisItems: string;
  headsUpOpen: string;
  headsUpOpenLabel: string;
  headsUpSame: string;
  headsUpSameBasisAll: string;
  headsUpSameBasisItems: string;
  headsUpWoltTitle: string;
  headsUpWoltAmount(amount: string, exact: boolean): string;
  headsUpWoltBasis: string;
  /** Uber Eats checkout, cheaper on Uber Eats */
  headsUpUberBasis: string;
  /** Uber Eats checkout, cheaper on Wolt: the link's accessible name (its text is openWolt) */
  headsUpOpenWoltLabel: string;
  dismiss: string;
  distance(km: string): string;
  freeExtra(name: string, n: number): string;
  cartDealAdd(amount: string, label: string): string;
  wolt: string;
  uber: string;
  woltPlus: string;
  uberOne: string;
  membershipUnknown: string;
  footnote: string;

  otherBranch(brand: string): string;
  addressDiffers: string;

  bogo(buy: number, get: number): string;
  percentOff(p: number): string;
  amountOff(a: string): string;
  notOnUber: string;
  soldOutUber: string;
  notOnWolt: string;
  soldOutWolt: string;
  tagSame: string;
  tagSameLabel: string;
  tagMaybe(price: string): string;
  /** `app` is the app whose price the tag shows (the away app); defaults to Uber Eats */
  tagMaybeLabel(name: string, price: string, app?: 'wolt' | 'uber'): string;
  tagLabel(text: string, app?: 'wolt' | 'uber'): string;

  itemsSuffix: string;

  pillMenu(n: number, app: string, other: number, otherApp: string): [string, string];
  pillAnswer(app: string, a: string): string;
  pillAtLeast(app: string, a: string): string;
  samePrice: string;
  menuKicker: string;
  menuBig(n: number, app: string): string;
  orderKicker(app: string): string;
  orderSameKicker: string;
  save(a: string): string;
  saveAtLeast(a: string): string;
  itemsKicker(app: string): string;
  line(qty: number, name: string): string;
  total: string;
  unknown: string;
  dealsNote(app: string, labels: string[]): string;
  memberNote(parts: [string, string][]): string;
  segAll: string;
  segUber: string;
  segWolt: string;
  segMissing: string;
  segMissingWolt: string;
  showing(label: string): string;
  hint: string;
  /** Uber Eats home: the tags show Wolt prices */
  hintWolt: string;
  hintNoTags: string;
  hintDismiss: string;
  settingsLink: string;
  openWidget: string;
  collapseWidget: string;
  clearFilter: string;
  segLabel: string;
  tableLabel: string;
}

const en: Strings = {
  loading: 'Checking Uber Eats…',
  loadingWolt: 'Checking Wolt…',
  noAddress: 'Uber Eats has no delivery address for you yet.',
  noAddressLink: 'Set your address on Uber Eats',
  noAddressAfter: ', then reload this page.',
  noBranchTitle: 'Not on Uber Eats nearby',
  noBranchTitleWolt: 'Not on Wolt',
  noBranch: (brand) => `No ${brand} on Uber Eats within 3 km delivers to your Uber Eats address.`,
  noBranchWolt: (brand) => `No ${brand} nearby on Wolt`,
  error: "Couldn't compare prices.",
  noAnswer: 'No answer from the extension. Reload the page, or reload the extension in chrome://extensions.',
  extensionUpdated: 'The extension was updated. Reload this page to compare prices.',
  dataChanged: 'Wolt or Uber Eats changed their data format — this extension may need an update.',
  woltBusy: 'Wolt is busy right now. Try again in a minute.',

  same: 'Same price on both',
  someMissing: (n) => (n === 1 ? "1 item isn't on Uber Eats, left out" : `${n} items aren't on Uber Eats, left out`),
  someMissingWolt: (n) => (n === 1 ? "1 item isn't on Wolt, left out" : `${n} items aren't on Wolt, left out`),
  noneMatched: 'None of your items are on Uber Eats',
  noneMatchedWolt: 'None of your items are on Wolt',
  emptyCart: (x, y, same) => {
    const n = (k: number) => `${k} ${k === 1 ? 'item' : 'items'}`;
    if (x > 0 && y > 0) return `${n(x)} cheaper on Uber Eats, ${y} on Wolt`;
    if (x > 0) return `${n(x)} cheaper on Uber Eats`;
    if (y > 0) return `${n(y)} cheaper on Wolt`;
    return same > 0 ? 'Same prices on both apps' : 'No item is cheaper on either app';
  },
  freeFrom: (t) => `€0 from ${t}`,

  items: 'Items',
  delivery: 'Delivery',
  deals: 'Deals',
  openUber: 'Open on Uber Eats ↗',
  openWolt: 'Open on Wolt ↗',
  comparedWith: (name) => `Compared with ${name}`,
  change: 'Change',
  closeBranches: 'Close',
  branchListLabel: 'Other branches',
  distanceUber: (km) => `${km} km from this Uber Eats store`,
  headsUpTitle: 'Uber Eats',
  headsUpAmount: (a, exact) => `${exact ? '' : 'at least '}${a} cheaper`,
  headsUpBasisAll: 'Items & delivery compared',
  headsUpBasisItems: 'Items only compared',
  headsUpOpen: 'Open ↗',
  headsUpOpenLabel: 'Open on Uber Eats',
  headsUpSame: 'Same price',
  headsUpSameBasisAll: 'Good to order here · items & delivery compared',
  headsUpSameBasisItems: 'Good to order here · items only compared',
  headsUpWoltTitle: 'Wolt',
  headsUpWoltAmount: (a, exact) => `${exact ? '' : 'at least '}${a} cheaper`,
  headsUpWoltBasis: 'Than Uber Eats · good to order here',
  headsUpUberBasis: 'Than Wolt · good to order here',
  headsUpOpenWoltLabel: 'Open on Wolt',
  dismiss: 'Dismiss',
  distance: (km) => `${km} km from this Wolt branch`,
  freeExtra: (name, n) => `Add ${n} more ${name}, it's free`,
  cartDealAdd: (a, label) => `Add ${a} more for ${label}`,
  wolt: 'Wolt',
  uber: 'Uber Eats',
  woltPlus: 'Wolt+',
  uberOne: 'Uber One',
  membershipUnknown: 'membership status unknown',
  footnote: 'Item prices, delivery and deals — service & small-order fees not included.',

  otherBranch: (brand) => `Another ${brand} branch is close by — check this is the one you want.`,
  addressDiffers: 'Uber Eats is set to a different address than Wolt, so prices and fees may not match your order.',

  bogo: (buy, get) => `${buy + get}-for-${buy}`,
  percentOff: (p) => `${p}% off`,
  amountOff: (a) => `${a} off`,
  notOnUber: 'Not on Uber Eats',
  soldOutUber: 'Sold out on Uber Eats',
  notOnWolt: 'Not on Wolt',
  soldOutWolt: 'Sold out on Wolt',
  tagSame: 'Same',
  tagSameLabel: 'same price',
  tagMaybe: (price) => `≈ ${price}?`,
  tagMaybeLabel: (name, price, app = 'uber') => `Maybe on ${app === 'wolt' ? 'Wolt' : 'Uber Eats'}: ${name} ${price}`,
  tagLabel: (text, app = 'uber') => `${app === 'wolt' ? 'Wolt' : 'Uber Eats'}: ${text}`,

  itemsSuffix: ' (items)',

  pillMenu: (n, app, other, otherApp) => [`${n} ${n === 1 ? 'item' : 'items'}`, ` cheaper on ${app}${other > 0 ? ` · ${other} on ${otherApp}` : ''}`],
  pillAnswer: (app, a) => `${app} ${MINUS}${a}`,
  pillAtLeast: (app, a) => `${app} ${MINUS}${a}+`,
  samePrice: 'Same price',
  menuKicker: 'On this menu',
  menuBig: (n, app) => `${n} cheaper on ${app}`,
  orderKicker: (app) => `Your order is cheaper on ${app}`,
  orderSameKicker: 'Your order',
  save: (a) => `Save ${a}`,
  saveAtLeast: (a) => `Save at least ${a}`,
  itemsKicker: (app) => `Items cheaper on ${app} by`,
  line: (qty, name) => `${qty}× ${name}`,
  total: 'Total',
  unknown: 'unknown',
  dealsNote: (app, labels) => `${app} deals: ${labels.join(', ')}`,
  memberNote: (parts) => parts.map(([app, status]) => `${app}: ${status}`).join(' · '),
  segAll: 'All',
  segUber: 'Uber cheaper',
  segWolt: 'Wolt cheaper',
  segMissing: 'Not on Uber',
  segMissingWolt: 'Not on Wolt',
  showing: (label) => `Showing: ${label}`,
  hint: 'Every item shows its Uber Eats price. Add items to see which app is cheaper for your order.',
  hintWolt: 'Every item shows its Wolt price. Add items to see which app is cheaper for your order.',
  hintNoTags: 'Add items to see which app is cheaper for your order.',
  hintDismiss: 'Got it',
  settingsLink: 'Settings',
  openWidget: 'Open price comparison',
  collapseWidget: 'Collapse',
  clearFilter: 'Clear filter',
  segLabel: 'Filter menu items',
  tableLabel: 'Price breakdown',
};

const de: Strings = {
  loading: 'Uber Eats wird geprüft…',
  loadingWolt: 'Wolt wird geprüft…',
  noAddress: 'Bei Uber Eats ist noch keine Lieferadresse für dich hinterlegt.',
  noAddressLink: 'Adresse bei Uber Eats festlegen',
  noAddressAfter: ', dann diese Seite neu laden.',
  noBranchTitle: 'Nicht in der Nähe bei Uber Eats',
  noBranchTitleWolt: 'Nicht bei Wolt',
  noBranch: (brand) => `Kein ${brand} bei Uber Eats im Umkreis von 3 km liefert an deine Uber-Eats-Adresse.`,
  noBranchWolt: (brand) => `Kein ${brand} in der Nähe bei Wolt`,
  error: 'Preise konnten nicht verglichen werden.',
  noAnswer: 'Keine Antwort von der Erweiterung. Seite neu laden oder die Erweiterung in chrome://extensions neu laden.',
  extensionUpdated: 'Die Erweiterung wurde aktualisiert. Lade diese Seite neu, um Preise zu vergleichen.',
  dataChanged: 'Wolt oder Uber Eats hat das Datenformat geändert — die Erweiterung braucht womöglich ein Update.',
  woltBusy: 'Wolt ist gerade ausgelastet. Versuch es in einer Minute noch einmal.',

  same: 'Gleicher Preis bei beiden',
  someMissing: (n) => (n === 1 ? '1 Artikel ist nicht bei Uber Eats, ausgelassen' : `${n} Artikel sind nicht bei Uber Eats, ausgelassen`),
  someMissingWolt: (n) => (n === 1 ? '1 Artikel ist nicht bei Wolt, ausgelassen' : `${n} Artikel sind nicht bei Wolt, ausgelassen`),
  noneMatched: 'Keiner deiner Artikel ist bei Uber Eats',
  noneMatchedWolt: 'Keiner deiner Artikel ist bei Wolt',
  emptyCart: (x, y, same) => {
    if (x > 0 && y > 0) return `${x} Artikel günstiger bei Uber Eats, ${y} bei Wolt`;
    if (x > 0) return `${x} Artikel günstiger bei Uber Eats`;
    if (y > 0) return `${y} Artikel günstiger bei Wolt`;
    return same > 0 ? 'Gleiche Preise bei beiden Apps' : 'Kein Artikel ist bei einer App günstiger';
  },
  freeFrom: (t) => `0 € ab ${t}`,

  items: 'Artikel',
  delivery: 'Lieferung',
  deals: 'Deals',
  openUber: 'Bei Uber Eats öffnen ↗',
  openWolt: 'Bei Wolt öffnen ↗',
  comparedWith: (name) => `Verglichen mit ${name}`,
  change: 'Ändern',
  closeBranches: 'Schließen',
  branchListLabel: 'Andere Filialen',
  distanceUber: (km) => `${km} km von dieser Uber-Eats-Filiale`,
  headsUpTitle: 'Uber Eats',
  headsUpAmount: (a, exact) => `${exact ? '' : 'mindestens '}${a} günstiger`,
  headsUpBasisAll: 'Artikel & Lieferung verglichen',
  headsUpBasisItems: 'Nur Artikel verglichen',
  headsUpOpen: 'Öffnen ↗',
  headsUpOpenLabel: 'Bei Uber Eats öffnen',
  headsUpSame: 'Gleicher Preis',
  headsUpSameBasisAll: 'Hier gut bestellen · Artikel & Lieferung verglichen',
  headsUpSameBasisItems: 'Hier gut bestellen · nur Artikel verglichen',
  headsUpWoltTitle: 'Wolt',
  headsUpWoltAmount: (a, exact) => `${exact ? '' : 'mindestens '}${a} günstiger`,
  headsUpWoltBasis: 'Als bei Uber Eats · hier gut bestellen',
  headsUpUberBasis: 'Als bei Wolt · hier gut bestellen',
  headsUpOpenWoltLabel: 'Bei Wolt öffnen',
  dismiss: 'Ausblenden',
  distance: (km) => `${km} km von dieser Wolt-Filiale`,
  freeExtra: (name, n) => `Noch ${n} × ${name} hinzufügen, dann gratis`,
  cartDealAdd: (a, label) => `Noch ${a} hinzufügen für ${label}`,
  wolt: 'Wolt',
  uber: 'Uber Eats',
  woltPlus: 'Wolt+',
  uberOne: 'Uber One',
  membershipUnknown: 'Mitgliedschaftsstatus unbekannt',
  footnote: 'Artikelpreise, Lieferung und Deals — Service- und Mindestbestellgebühren nicht enthalten.',

  otherBranch: (brand) => `Eine weitere ${brand}-Filiale ist in der Nähe — prüfe, ob es die richtige ist.`,
  addressDiffers: 'Uber Eats nutzt eine andere Adresse als Wolt, daher können Preise und Gebühren von deiner Bestellung abweichen.',

  bogo: (buy, get) => `${buy + get} für ${buy}`,
  percentOff: (p) => `${p} % Rabatt`,
  amountOff: (a) => `${a} Rabatt`,
  notOnUber: 'Nicht bei Uber Eats',
  soldOutUber: 'Bei Uber Eats ausverkauft',
  notOnWolt: 'Nicht bei Wolt',
  soldOutWolt: 'Bei Wolt ausverkauft',
  tagSame: 'Gleich',
  tagSameLabel: 'gleicher Preis',
  tagMaybe: (price) => `≈ ${price}?`,
  tagMaybeLabel: (name, price, app = 'uber') => `Vielleicht bei ${app === 'wolt' ? 'Wolt' : 'Uber Eats'}: ${name} ${price}`,
  tagLabel: (text, app = 'uber') => `${app === 'wolt' ? 'Wolt' : 'Uber Eats'}: ${text}`,

  itemsSuffix: ' (Artikel)',

  pillMenu: (n, app, other, otherApp) => [`${n} Artikel`, ` günstiger bei ${app}${other > 0 ? ` · ${other} bei ${otherApp}` : ''}`],
  pillAnswer: (app, a) => `${app} ${MINUS}${a}`,
  pillAtLeast: (app, a) => `${app} ${MINUS}${a}+`,
  samePrice: 'Gleicher Preis',
  menuKicker: 'Auf dieser Karte',
  menuBig: (n, app) => `${n} günstiger bei ${app}`,
  orderKicker: (app) => `Deine Bestellung ist bei ${app} günstiger`,
  orderSameKicker: 'Deine Bestellung',
  save: (a) => `${a} sparen`,
  saveAtLeast: (a) => `Mindestens ${a} sparen`,
  itemsKicker: (app) => `Artikel bei ${app} günstiger um`,
  line: (qty, name) => `${qty}× ${name}`,
  total: 'Gesamt',
  unknown: 'unbekannt',
  dealsNote: (app, labels) => `${app.replace(/ /g, '-')}-Deals: ${labels.join(', ')}`,
  memberNote: (parts) => parts.map(([app, status]) => `${app}: ${status}`).join(' · '),
  segAll: 'Alle',
  segUber: 'Uber günstiger',
  segWolt: 'Wolt günstiger',
  segMissing: 'Nicht bei Uber',
  segMissingWolt: 'Nicht bei Wolt',
  showing: (label) => `Angezeigt: ${label}`,
  hint: 'Jeder Artikel zeigt seinen Uber-Eats-Preis. Füge Artikel hinzu, um zu sehen, welche App für deine Bestellung günstiger ist.',
  hintWolt: 'Jeder Artikel zeigt seinen Wolt-Preis. Füge Artikel hinzu, um zu sehen, welche App für deine Bestellung günstiger ist.',
  hintNoTags: 'Füge Artikel hinzu, um zu sehen, welche App für deine Bestellung günstiger ist.',
  hintDismiss: 'Verstanden',
  settingsLink: 'Einstellungen',
  openWidget: 'Preisvergleich öffnen',
  collapseWidget: 'Einklappen',
  clearFilter: 'Filter entfernen',
  segLabel: 'Menüartikel filtern',
  tableLabel: 'Preisaufschlüsselung',
};

export const S: Record<Lang, Strings> = { de, en };
