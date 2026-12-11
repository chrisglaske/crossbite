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
  onWolt: 'On Wolt',
  tags: 'Show the other app\'s price on every item',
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
  onWolt: 'Auf Wolt',
  tags: 'Preis der anderen App bei jedem Artikel zeigen',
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
};

export const O: Record<Lang, OptionsStrings> = { de, en };

/** Puts a version number into a string's {v}. */
export const fill = (s: string, v: string): string => s.replace('{v}', v);
