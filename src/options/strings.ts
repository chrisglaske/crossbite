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
};

export const O: Record<Lang, OptionsStrings> = { de, en };
