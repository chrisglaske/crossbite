// Texts of the toolbar panel (the action popup), English and German.
import type { Lang } from '../panel/strings';

export interface PopupStrings {
  title: string;
  thisTab: string;
  checkingTab: string;
  /** the active tab is not Wolt or Uber Eats */
  elsewhere: string;
  /** a Wolt / Uber Eats tab whose Crossbite does not answer */
  reload: string;
  /** on the site but not on a restaurant page; `other` is the app it compares with */
  browse: (other: string) => string;
  loading: (other: string) => string;
  /** heading of the tab's result */
  onApp: (name: string, app: string) => string;
  saved: string;
  savedEmpty: string;
  /** link under a filled summary to the settings page's savings section */
  seeAll: string;
  ordersLine: (orders: number, onCheaper: number) => string;
  since: (month: string) => string;
  paidMore: string;
  yours: string;
  yoursEmpty: string;
  yoursNote: string;
  remove: string;
  removeLabel: (name: string) => string;
  /** accessible name of an app link in a starred restaurant's row */
  openOn: (name: string, app: string) => string;
  seenToday: string;
  seenYesterday: string;
  seenDays: (days: number) => string;
  /** deal texts; `p` is a formatted percent number, `amount` and `min` formatted money */
  percentFrom: (p: string, min: string) => string;
  percentOrder: (p: string) => string;
  amountFrom: (amount: string, min: string) => string;
  amountOrder: (amount: string) => string;
  itemDeals: (n: number) => string;
  freeDelivery: string;
  noDeals: string;
  howTo: string;
  settings: string;
  unofficial: string;
}

const en: PopupStrings = {
  title: 'Crossbite',
  thisTab: 'This tab',
  checkingTab: 'Checking this tab…',
  elsewhere: 'Open a restaurant on Wolt or Uber Eats and Crossbite compares it here.',
  reload: 'Reload this tab to compare it.',
  browse: (other) => `Open a restaurant to compare it with ${other}.`,
  loading: (other) => `Comparing with ${other}…`,
  onApp: (name, app) => `${name} on ${app}`,
  saved: 'Saved with Crossbite',
  savedEmpty: "Nothing counted yet. Compare your cart in Crossbite's card, then order as usual: what you saved, or paid extra, adds up here.",
  seeAll: 'See all',
  ordersLine: (n, k) => `${n} ${n === 1 ? 'order' : 'orders'}, ${k} of them on the cheaper app`,
  since: (month) => `since ${month}`,
  paidMore: 'You paid more than on the other app so far.',
  yours: 'Your restaurants',
  yoursEmpty: "Star a restaurant in Crossbite's card on Wolt or Uber Eats (☆ next to the verdict) to keep an eye on its deals here.",
  yoursNote: 'Deals as Crossbite last saw them when you opened the restaurant.',
  remove: 'Remove',
  removeLabel: (name) => `Remove ${name} from your restaurants`,
  openOn: (name, app) => `Open ${name} on ${app}`,
  seenToday: 'Seen today',
  seenYesterday: 'Seen yesterday',
  seenDays: (n) => `Seen ${n} days ago`,
  percentFrom: (p, min) => `${p}% off from ${min}`,
  percentOrder: (p) => `${p}% off your order`,
  amountFrom: (amount, min) => `${amount} off from ${min}`,
  amountOrder: (amount) => `${amount} off your order`,
  itemDeals: (n) => (n === 1 ? '1 item deal' : `${n} item deals`),
  freeDelivery: 'Free delivery',
  noDeals: 'No deals',
  howTo: 'How to update',
  settings: 'Settings',
  unofficial: 'Unofficial. Not affiliated with Wolt or Uber.',
};

const de: PopupStrings = {
  title: 'Crossbite',
  thisTab: 'Dieser Tab',
  checkingTab: 'Dieser Tab wird geprüft…',
  elsewhere: 'Öffne ein Restaurant bei Wolt oder Uber Eats, dann vergleicht Crossbite es hier.',
  reload: 'Lade diesen Tab neu, um ihn zu vergleichen.',
  browse: (other) => `Öffne ein Restaurant, um es mit ${other} zu vergleichen.`,
  loading: (other) => `Wird mit ${other} verglichen…`,
  onApp: (name, app) => `${name} bei ${app}`,
  saved: 'Mit Crossbite gespart',
  savedEmpty: 'Noch nichts gezählt. Vergleiche deinen Warenkorb in der Crossbite-Karte und bestell wie gewohnt: Was du sparst oder mehr zahlst, wird hier zusammengezählt.',
  seeAll: 'Alle ansehen',
  ordersLine: (n, k) => `${n} ${n === 1 ? 'Bestellung' : 'Bestellungen'}, ${k} davon in der günstigeren App`,
  since: (month) => `seit ${month}`,
  paidMore: 'Bisher hast du mehr bezahlt als in der anderen App.',
  yours: 'Deine Restaurants',
  yoursEmpty: 'Markiere ein Restaurant in der Crossbite-Karte bei Wolt oder Uber Eats mit dem Stern (☆ neben dem Ergebnis), um seine Angebote hier im Blick zu behalten.',
  yoursNote: 'Angebote, wie Crossbite sie beim letzten Öffnen des Restaurants gesehen hat.',
  remove: 'Entfernen',
  removeLabel: (name) => `${name} aus deinen Restaurants entfernen`,
  openOn: (name, app) => `${name} bei ${app} öffnen`,
  seenToday: 'Heute gesehen',
  seenYesterday: 'Gestern gesehen',
  seenDays: (n) => `Vor ${n} Tagen gesehen`,
  percentFrom: (p, min) => `${p} % Rabatt ab ${min}`,
  percentOrder: (p) => `${p} % Rabatt auf die Bestellung`,
  amountFrom: (amount, min) => `${amount} Rabatt ab ${min}`,
  amountOrder: (amount) => `${amount} Rabatt auf die Bestellung`,
  itemDeals: (n) => (n === 1 ? '1 Artikel-Angebot' : `${n} Artikel-Angebote`),
  freeDelivery: 'Kostenlose Lieferung',
  noDeals: 'Keine Angebote',
  howTo: 'So aktualisierst du',
  settings: 'Einstellungen',
  unofficial: 'Inoffiziell. Nicht mit Wolt oder Uber verbunden.',
};

export const P: Record<Lang, PopupStrings> = { en, de };
