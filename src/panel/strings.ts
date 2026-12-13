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
  noneMatched: string;
  noneMatchedWolt: string;
  /** Uber home, Wolt sent only part of its menu: no line matched, but that proves nothing */
  noneCheckableWolt: string;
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
  /** approx: the saving rests on estimated fees (wins over "at least") */
  headsUpAmount(amount: string, exact: boolean, approx?: boolean): string;
  headsUpBasisAll: string;
  headsUpBasisItems: string;
  headsUpOpen: string;
  headsUpOpenLabel: string;
  headsUpSame: string;
  /** a tie that rests on estimated fees */
  headsUpSameAbout: string;
  headsUpSameBasisAll: string;
  headsUpSameBasisItems: string;
  headsUpWoltTitle: string;
  headsUpWoltAmount(amount: string, exact: boolean, approx?: boolean): string;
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
  /** foot of the all-in table and the menu view: what the totals include */
  footnote: string;
  /** foot of the items-only table when a delivery fee isn't known */
  footnoteItems: string;
  /** foot of the items-only table when an item isn't on the other app */
  footnoteIncomplete: string;
  /** items-only footnote when Wolt's menu is partial, so an unmatched line may still be on Wolt */
  footnotePartial: string;
  /** shown under the footnote while a fee on the all-in table is an estimate */
  approxNote: string;
  serviceFee: string;
  smallOrderFee: string;
  deliveryTime: string;
  minutes(min: number, max: number): string;
  /** a cell whose amount is an estimate */
  approxCell(a: string): string;
  /** accessible name of an estimate cell */
  about(a: string): string;
  pillAbout(app: string, a: string): string;
  /** same-price result while a fee is an estimate */
  sameAbout: string;

  otherBranch(brand: string): string;
  otherBranchListed(brand: string): string;
  addressDiffers: string;

  bogo(buy: number, get: number): string;
  percentOff(p: number): string;
  amountOff(a: string): string;
  notOnUber: string;
  soldOutUber: string;
  notOnWolt: string;
  soldOutWolt: string;
  /** Uber page, Wolt sent only part of its menu: an unmatched item may still be on Wolt */
  cantCheckWolt: string;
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
  orderSameKicker: string;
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
  /** star button in the card head: off, on, and when 50 are already starred */
  star: string;
  starred: string;
  starsFull: string;
  clearFilter: string;
  segLabel: string;
  tableLabel: string;

  /** order card kicker when items, deals and every fee are compared */
  kickerAllIn: string;
  /** order card kicker when only items and deals are compared */
  kickerItems: string;
  verdictCheaper(app: string, a: string): string;
  verdictAtLeast(app: string, a: string): string;
  verdictAbout(app: string, a: string): string;
  /** overlapping totals where one app can never be dearer */
  verdictUpTo(app: string, a: string): string;
  /** overlapping totals that could go either way */
  tooClose: string;
  pillUpTo(app: string, a: string): string;
  rangeNote: string;
  /** cart lines in the Items row: "3 items", or "2 of 3 items" when some aren't compared */
  itemsCount(n: number, of: number): string;
  itemsTotal: string;
  showItems: string;
  hideItems: string;
  unsureLine: string;
  sureExact(e: number, m: number): string;
  sureUnsure(name: string, more: number): string;
  sureMissingOne(name: string, app: string): string;
  sureMissingMany(n: number, app: string): string;
  sureCantCheckOne(name: string, app: string): string;
  sureCantCheckMany(n: number, app: string): string;
  onCheaper: string;
  details: string;
  faster: string;
  memberDeliveryLearned(app: string, plan: string): string;
  memberDeliveryGuess(app: string, plan: string, from: string): string;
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
  noneMatched: 'None of your items are on Uber Eats',
  noneMatchedWolt: 'None of your items are on Wolt',
  noneCheckableWolt: "Can't check your items on Wolt",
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
  headsUpAmount: (a, exact, approx = false) => `${approx ? 'about ' : exact ? '' : 'at least '}${a} cheaper`,
  headsUpBasisAll: 'Items, delivery & fees compared',
  headsUpBasisItems: 'Items only compared',
  headsUpOpen: 'Open ↗',
  headsUpOpenLabel: 'Open on Uber Eats',
  headsUpSame: 'Same price',
  headsUpSameAbout: 'About the same',
  headsUpSameBasisAll: 'Good to order here · items, delivery & fees compared',
  headsUpSameBasisItems: 'Good to order here · items only compared',
  headsUpWoltTitle: 'Wolt',
  headsUpWoltAmount: (a, exact, approx = false) => `${approx ? 'about ' : exact ? '' : 'at least '}${a} cheaper`,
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
  footnote: 'Includes items, deals, delivery, service and small-order fees. Not included: tips, credits and promo codes.',
  footnoteItems: "Items and deals only: delivery isn't known for this order yet, so fees aren't counted either.",
  footnoteIncomplete: "Items and deals only: an item isn't on both apps, so delivery and fees aren't counted.",
  footnotePartial: "Items and deals only: Wolt didn't send its full menu, so an item can't be checked and delivery and fees aren't counted.",
  approxNote: "≈ is an estimate. Crossbite learns each app's fees when you open its checkout.",
  serviceFee: 'Service fee',
  smallOrderFee: 'Small-order fee',
  deliveryTime: 'Delivery time',
  minutes: (min, max) => (min === max ? `${min} min` : `${min}–${max} min`),
  approxCell: (a) => `≈ ${a}`,
  about: (a) => `about ${a}`,
  pillAbout: (app, a) => `${app} about ${MINUS}${a}`,
  sameAbout: 'About the same on both',

  otherBranch: (brand) => `Another ${brand} branch is close by — check this is the one you want.`,
  otherBranchListed: (brand) => `Another ${brand} branch is close by — open Details to check or change it.`,
  addressDiffers: 'Uber Eats is set to a different address than Wolt, so prices and fees may not match your order.',

  bogo: (buy, get) => `${buy + get}-for-${buy}`,
  percentOff: (p) => `${p}% off`,
  amountOff: (a) => `${a} off`,
  notOnUber: 'Not on Uber Eats',
  soldOutUber: 'Sold out on Uber Eats',
  notOnWolt: 'Not on Wolt',
  soldOutWolt: 'Sold out on Wolt',
  cantCheckWolt: "Can't check on Wolt",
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
  orderSameKicker: 'Your order',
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
  star: 'Star this restaurant',
  starred: 'Starred — click to remove',
  starsFull: 'You can star up to 50 restaurants. Remove one in the Crossbite panel.',
  clearFilter: 'Clear filter',
  segLabel: 'Filter menu items',
  tableLabel: 'Price breakdown',

  kickerAllIn: 'Your order, everything included',
  kickerItems: 'Your order, items and deals only',
  verdictCheaper: (app, a) => `${app} is ${a} cheaper`,
  verdictAtLeast: (app, a) => `${app} is at least ${a} cheaper`,
  verdictAbout: (app, a) => `${app} is about ${a} cheaper`,
  verdictUpTo: (app, a) => `${app} is up to ${a} cheaper`,
  tooClose: 'Too close to call',
  pillUpTo: (app, a) => `${app} up to ${MINUS}${a}`,
  rangeNote: 'The delivery fee is a range, so the total is too.',
  itemsCount: (n, of) => (n === of ? `${n} ${n === 1 ? 'item' : 'items'}` : `${n} of ${of} ${of === 1 ? 'item' : 'items'}`),
  itemsTotal: 'Items total',
  showItems: 'Show items',
  hideItems: 'Hide items',
  unsureLine: 'Not sure this is the same item',
  sureExact: (e, m) => `Exact for ${e} of ${m} ${m === 1 ? 'item' : 'items'}`,
  sureUnsure: (name, more) => `not sure about ${name}${more > 0 ? ` and ${more} more` : ''}`,
  sureMissingOne: (name, app) => `${name} isn't on ${app}`,
  sureMissingMany: (n, app) => `${n} items aren't on ${app}`,
  sureCantCheckOne: (name, app) => `${name} can't be checked on ${app}`,
  sureCantCheckMany: (n, app) => `${n} items can't be checked on ${app}`,
  onCheaper: "You're on the cheaper app",
  details: 'Details',
  faster: 'Faster',
  memberDeliveryLearned: (app, plan) => `${app}: €0 delivery with ${plan} at this order size, as at your earlier checkouts.`,
  memberDeliveryGuess: (app, plan, from) => `${app}: delivery counted as €0 with ${plan} from ${from} (≈: none of your ${app} checkouts confirms it for this order size yet).`,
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
  noneMatched: 'Keiner deiner Artikel ist bei Uber Eats',
  noneMatchedWolt: 'Keiner deiner Artikel ist bei Wolt',
  noneCheckableWolt: 'Deine Artikel sind auf Wolt nicht prüfbar',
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
  headsUpAmount: (a, exact, approx = false) => `${approx ? 'ca. ' : exact ? '' : 'mindestens '}${a} günstiger`,
  headsUpBasisAll: 'Artikel, Lieferung & Gebühren verglichen',
  headsUpBasisItems: 'Nur Artikel verglichen',
  headsUpOpen: 'Öffnen ↗',
  headsUpOpenLabel: 'Bei Uber Eats öffnen',
  headsUpSame: 'Gleicher Preis',
  headsUpSameAbout: 'Etwa gleich',
  headsUpSameBasisAll: 'Hier gut bestellen · Artikel, Lieferung & Gebühren verglichen',
  headsUpSameBasisItems: 'Hier gut bestellen · nur Artikel verglichen',
  headsUpWoltTitle: 'Wolt',
  headsUpWoltAmount: (a, exact, approx = false) => `${approx ? 'ca. ' : exact ? '' : 'mindestens '}${a} günstiger`,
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
  footnote: 'Enthält Artikel, Deals, Lieferung, Service- und Kleinbestellgebühren. Nicht enthalten: Trinkgeld, Guthaben und Gutscheincodes.',
  footnoteItems: 'Nur Artikel und Deals: Die Lieferung ist für diese Bestellung noch nicht bekannt, daher sind auch keine Gebühren eingerechnet.',
  footnoteIncomplete: 'Nur Artikel und Deals: Ein Artikel ist nicht bei beiden Apps, daher sind Lieferung und Gebühren nicht eingerechnet.',
  footnotePartial: 'Nur Artikel und Deals: Wolt hat nicht das ganze Menü geschickt, daher ist ein Artikel nicht prüfbar und Lieferung und Gebühren sind nicht eingerechnet.',
  approxNote: '≈ ist geschätzt. Crossbite lernt die Gebühren jeder App, wenn du dort die Kasse öffnest.',
  serviceFee: 'Servicegebühr',
  smallOrderFee: 'Kleinbestellzuschlag',
  deliveryTime: 'Lieferzeit',
  minutes: (min, max) => (min === max ? `${min} Min.` : `${min}–${max} Min.`),
  approxCell: (a) => `≈ ${a}`,
  about: (a) => `ca. ${a}`,
  pillAbout: (app, a) => `${app} ca. ${MINUS}${a}`,
  sameAbout: 'Etwa gleich bei beiden',

  otherBranch: (brand) => `Eine weitere ${brand}-Filiale ist in der Nähe — prüfe, ob es die richtige ist.`,
  otherBranchListed: (brand) => `Eine weitere ${brand}-Filiale ist in der Nähe — unter Details prüfen oder ändern.`,
  addressDiffers: 'Uber Eats nutzt eine andere Adresse als Wolt, daher können Preise und Gebühren von deiner Bestellung abweichen.',

  bogo: (buy, get) => `${buy + get} für ${buy}`,
  percentOff: (p) => `${p} % Rabatt`,
  amountOff: (a) => `${a} Rabatt`,
  notOnUber: 'Nicht bei Uber Eats',
  soldOutUber: 'Bei Uber Eats ausverkauft',
  notOnWolt: 'Nicht bei Wolt',
  soldOutWolt: 'Bei Wolt ausverkauft',
  cantCheckWolt: 'Auf Wolt nicht prüfbar',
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
  orderSameKicker: 'Deine Bestellung',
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
  star: 'Restaurant merken',
  starred: 'Gemerkt — klicken zum Entfernen',
  starsFull: 'Du kannst bis zu 50 Restaurants merken. Entferne eins im Crossbite-Panel.',
  clearFilter: 'Filter entfernen',
  segLabel: 'Menüartikel filtern',
  tableLabel: 'Preisaufschlüsselung',

  kickerAllIn: 'Deine Bestellung, alles inklusive',
  kickerItems: 'Deine Bestellung, nur Artikel und Deals',
  verdictCheaper: (app, a) => `${app} ist ${a} günstiger`,
  verdictAtLeast: (app, a) => `${app} ist mindestens ${a} günstiger`,
  verdictAbout: (app, a) => `${app} ist ca. ${a} günstiger`,
  verdictUpTo: (app, a) => `${app} ist bis zu ${a} günstiger`,
  tooClose: 'Zu knapp für ein Urteil',
  pillUpTo: (app, a) => `${app} bis zu ${MINUS}${a}`,
  rangeNote: 'Die Liefergebühr ist eine Spanne, daher auch die Summe.',
  itemsCount: (n, of) => (n === of ? `${n} Artikel` : `${n} von ${of} ${of === 1 ? 'Artikel' : 'Artikeln'}`),
  itemsTotal: 'Artikel gesamt',
  showItems: 'Artikel anzeigen',
  hideItems: 'Artikel ausblenden',
  unsureLine: 'Unsicher, ob es derselbe Artikel ist',
  sureExact: (e, m) => `Exakt für ${e} von ${m} ${m === 1 ? 'Artikel' : 'Artikeln'}`,
  sureUnsure: (name, more) => `unsicher bei ${name}${more > 0 ? ` und ${more} weiteren` : ''}`,
  sureMissingOne: (name, app) => `${name} gibt es nicht bei ${app}`,
  sureMissingMany: (n, app) => `${n} Artikel gibt es nicht bei ${app}`,
  sureCantCheckOne: (name, app) => `${name} ist auf ${app} nicht prüfbar`,
  sureCantCheckMany: (n, app) => `${n} Artikel sind auf ${app} nicht prüfbar`,
  onCheaper: 'Du bist schon in der günstigeren App',
  details: 'Details',
  faster: 'Schneller',
  memberDeliveryLearned: (app, plan) => `${app}: 0 € Lieferung mit ${plan} bei dieser Bestellgröße, wie bei deinen früheren Bestellungen.`,
  memberDeliveryGuess: (app, plan, from) => `${app}: Lieferung mit ${plan} ab ${from} als 0 € gerechnet (≈: noch keine deiner Bestellungen bei ${app} bestätigt das für diese Bestellgröße).`,
};

export const S: Record<Lang, Strings> = { de, en };
