import type { Lang } from '../panel/strings';

export interface OptionsStrings {
  title: string;
  welcome: string;
  welcomeBody: string;
  setup: string;
  signedIn: string;
  address: string;
  done: string;
  notDone: string;
  openUber: string;
  tryIt: string;
  onWolt: string;
  tags: string;
  badges: string;
  langTheme: string;
  language: string;
  theme: string;
  followWolt: string;
  english: string;
  deutsch: string;
  light: string;
  dark: string;
  saved: string;
  unofficial: string;
  update: string;
  isOut: string;
  youHave: string;
  whatsNew: string;
  step1: string;
  step2: string;
  step3: string;
  download: string;
  reload: string;
  updatedTo: string;
  reloadTabs: string;
  upToDate: string;
  checkNow: string;
  checking: string;
  version: string;
  checkFailed: string;
  /** "Your savings" card */
  savings: string;
  savingsIntro: string;
  savingsEmpty: string;
  savedSince: (amount: string, month: string) => string;
  /** `amount` is the absolute value of a negative total */
  paidMoreSince: (amount: string, month: string) => string;
  ordersLine: (orders: number, onCheaper: number) => string;
  perMonth: string;
  soFar: (month: string) => string;
  orders: string;
  paid: (amount: string) => string;
  estimate: string;
  estimateTitle: string;
  itemsOnly: string;
  itemsOnlyTitle: string;
  removeOrder: string;
  removeOrderLabel: (name: string, date: string) => string;
  orderRemoved: string;
  showMore: (n: number) => string;
  exportCsv: string;
  forgetAll: string;
  forgetAsk: (n: number) => string;
  forgetYes: string;
  forgetNo: string;
  forgotten: string;
  savingsLocal: string;
  /** savings CSV column names, in order */
  csvHead: string[];
  csvWhole: string;
  csvItems: string;
  csvYes: string;
  csvNo: string;
}

const en: OptionsStrings = {
  title: 'Crossbite',
  welcome: 'Welcome!',
  welcomeBody: 'On a Wolt or Uber Eats restaurant page, this extension shows what the same order costs on the other app. It uses your Uber Eats delivery address, so check the setup below.',
  setup: 'Setup',
  signedIn: 'Signed in to Uber Eats',
  address: 'Uber Eats delivery address',
  done: 'Done',
  notDone: 'Not done',
  openUber: 'Open Uber Eats to set it',
  tryIt: 'Try it on Wolt',
  onWolt: 'On Wolt and Uber Eats',
  tags: 'Show the other app\'s price on every item',
  badges: 'Show badges on restaurant lists',
  langTheme: 'Language & theme',
  language: 'Language',
  theme: 'Theme',
  followWolt: 'Follow the page',
  english: 'English',
  deutsch: 'Deutsch',
  light: 'Light',
  dark: 'Dark',
  saved: 'Changes save right away and apply to open Wolt and Uber Eats tabs.',
  unofficial: 'Unofficial. Not affiliated with Wolt or Uber.',
  update: "Update",
  isOut: "Crossbite v{v} is out",
  youHave: "You have v{v}",
  whatsNew: "What's new",
  step1: "Download the zip and unzip it.",
  step2: "Replace your crossbite folder with the new one (same place, same name).",
  step3: "Click Reload Crossbite, then reload your Wolt or Uber Eats tab.",
  download: "Download v{v}",
  reload: "Reload Crossbite",
  updatedTo: "Updated to v{v}",
  reloadTabs: "Reload any open Wolt or Uber Eats tab to use the new version.",
  upToDate: "You're up to date (v{v})",
  checkNow: "Check now",
  checking: "Checking…",
  version: "Crossbite v{v}",
  checkFailed: "Couldn't check for updates (v{v})",
  savings: 'Your savings',
  savingsIntro: 'When you order after comparing in Crossbite, it notes what you paid and what the same cart would have cost on the other app. Ordering on the pricier app counts against the total.',
  savingsEmpty: "No orders counted yet. Compare your cart in Crossbite's card, then order as usual: the order shows up here.",
  savedSince: (amount, month) => `${amount} saved since ${month}`,
  paidMoreSince: (amount, month) => `${amount} more than on the other app since ${month}`,
  ordersLine: (n, k) => `${n} ${n === 1 ? 'order' : 'orders'}, ${k} of them on the cheaper app`,
  perMonth: 'Per month',
  soFar: (month) => `${month} so far`,
  orders: 'Orders',
  paid: (amount) => `paid ${amount}`,
  estimate: '≈',
  estimateTitle: 'Fees were estimated when you compared',
  itemsOnly: 'items only',
  itemsOnlyTitle: 'Compared on items and deals only',
  removeOrder: 'Remove',
  removeOrderLabel: (name, date) => `Remove the order at ${name} on ${date}`,
  orderRemoved: 'Order removed.',
  showMore: (n) => `Show ${n} more`,
  exportCsv: 'Export CSV',
  forgetAll: 'Forget everything',
  forgetAsk: (n) => (n === 1 ? "Forget this order? This can't be undone." : `Forget all ${n} orders? This can't be undone.`),
  forgetYes: 'Forget',
  forgetNo: 'Keep',
  forgotten: 'Savings forgotten.',
  savingsLocal: 'Only on this computer. Nothing is sent anywhere.',
  csvHead: ['date', 'app', 'restaurant', 'paid', 'other app', 'saved', 'basis', 'estimate'],
  csvWhole: 'whole order',
  csvItems: 'items only',
  csvYes: 'yes',
  csvNo: 'no',
};

const de: OptionsStrings = {
  title: 'Crossbite',
  welcome: 'Willkommen!',
  welcomeBody: 'Auf einer Restaurantseite bei Wolt oder Uber Eats zeigt diese Erweiterung, was dieselbe Bestellung in der anderen App kostet. Dafür nutzt sie deine Lieferadresse bei Uber Eats, prüfe also kurz die Einrichtung unten.',
  setup: 'Einrichtung',
  signedIn: 'Bei Uber Eats angemeldet',
  address: 'Lieferadresse bei Uber Eats',
  done: 'Erledigt',
  notDone: 'Fehlt noch',
  openUber: 'Uber Eats öffnen und festlegen',
  tryIt: 'Auf Wolt ausprobieren',
  onWolt: 'Auf Wolt und Uber Eats',
  tags: 'Preis der anderen App bei jedem Artikel zeigen',
  badges: 'Hinweise in Restaurantlisten zeigen',
  langTheme: 'Sprache & Design',
  language: 'Sprache',
  theme: 'Design',
  followWolt: 'Wie die Seite',
  english: 'English',
  deutsch: 'Deutsch',
  light: 'Hell',
  dark: 'Dunkel',
  saved: 'Änderungen werden sofort gespeichert und gelten für offene Wolt- und Uber-Eats-Tabs.',
  unofficial: 'Inoffiziell. Nicht mit Wolt oder Uber verbunden.',
  update: "Update",
  isOut: "Crossbite v{v} ist da",
  youHave: "Du hast v{v}",
  whatsNew: "Was ist neu",
  step1: "Lade die ZIP-Datei herunter und entpacke sie.",
  step2: "Ersetze deinen Ordner crossbite durch den neuen (gleicher Ort, gleicher Name).",
  step3: "Klicke auf „Crossbite neu laden“ und lade dann deinen Wolt- oder Uber-Eats-Tab neu.",
  download: "v{v} herunterladen",
  reload: "Crossbite neu laden",
  updatedTo: "Auf v{v} aktualisiert",
  reloadTabs: "Lade offene Wolt- oder Uber-Eats-Tabs neu, um die neue Version zu nutzen.",
  upToDate: "Du bist auf dem neuesten Stand (v{v})",
  checkNow: "Jetzt prüfen",
  checking: "Wird geprüft…",
  version: "Crossbite v{v}",
  checkFailed: "Update-Prüfung gerade nicht möglich (v{v})",
  savings: 'Deine Ersparnis',
  savingsIntro: 'Wenn du nach einem Vergleich in Crossbite bestellst, merkt es sich, was du bezahlt hast und was derselbe Warenkorb in der anderen App gekostet hätte. Bestellst du in der teureren App, zählt das gegen die Summe.',
  savingsEmpty: 'Noch keine Bestellung gezählt. Vergleiche deinen Warenkorb in der Crossbite-Karte und bestell wie gewohnt: Die Bestellung erscheint dann hier.',
  savedSince: (amount, month) => `${amount} gespart seit ${month}`,
  paidMoreSince: (amount, month) => `${amount} mehr als in der anderen App seit ${month}`,
  ordersLine: (n, k) => `${n} ${n === 1 ? 'Bestellung' : 'Bestellungen'}, ${k} davon in der günstigeren App`,
  perMonth: 'Pro Monat',
  soFar: (month) => `${month} bisher`,
  orders: 'Bestellungen',
  paid: (amount) => `bezahlt ${amount}`,
  estimate: '≈',
  estimateTitle: 'Die Gebühren waren beim Vergleich geschätzt',
  itemsOnly: 'nur Artikel',
  itemsOnlyTitle: 'Nur Artikel und Angebote verglichen',
  removeOrder: 'Entfernen',
  removeOrderLabel: (name, date) => `Bestellung bei ${name} vom ${date} entfernen`,
  orderRemoved: 'Bestellung entfernt.',
  showMore: (n) => `${n} weitere anzeigen`,
  exportCsv: 'Als CSV exportieren',
  forgetAll: 'Alles vergessen',
  forgetAsk: (n) =>
    n === 1
      ? 'Diese Bestellung vergessen? Das lässt sich nicht rückgängig machen.'
      : `Alle ${n} Bestellungen vergessen? Das lässt sich nicht rückgängig machen.`,
  forgetYes: 'Vergessen',
  forgetNo: 'Behalten',
  forgotten: 'Ersparnis vergessen.',
  savingsLocal: 'Nur auf diesem Computer. Nichts wird irgendwohin gesendet.',
  csvHead: ['Datum', 'App', 'Restaurant', 'Bezahlt', 'Andere App', 'Gespart', 'Basis', 'Schätzung'],
  csvWhole: 'ganze Bestellung',
  csvItems: 'nur Artikel',
  csvYes: 'ja',
  csvNo: 'nein',
};

export const O: Record<Lang, OptionsStrings> = { de, en };

/** Puts a version number into a string's {v}. */
export const fill = (s: string, v: string): string => s.replace('{v}', v);
