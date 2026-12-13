// Copy of the restaurant list badges and the "Better on …" chip, English and German.
import type { Lang } from '../panel/strings';

export interface ListStrings {
  // Each badge names the app it is about (never "here" / "there").
  deal: (app: string, deal: string) => string;
  feeFree: (app: string) => string;
  feeLess: (app: string, amount: string) => string;
  faster: (app: string, n: number) => string;
  homeBetter: (home: string) => string;
  same: (app: string) => string;
  also: (app: string) => string;
  onlyHome: (home: string) => string;
  closedAway: (app: string) => string;
  /** accessible name / tooltip of an "Only on …" badge */
  onlyLabel: (app: string) => string;
  chip: (app: string, n: number) => string;
  chipTitle: (app: string) => string;
}

export const L: Record<Lang, ListStrings> = {
  en: {
    deal: (app, deal) => `${app} deal: ${deal}`,
    feeFree: (app) => `${app}: free delivery`,
    feeLess: (app, amount) => `${app}: delivery ${amount} less`,
    faster: (app, n) => `${app}: ${n} min faster`,
    homeBetter: (home) => `Better on ${home}`,
    same: (app) => `Same on ${app}`,
    also: (app) => `Also on ${app}`,
    onlyHome: (home) => `Only on ${home}`,
    closedAway: (app) => `Closed on ${app} now`,
    onlyLabel: (app) => `Not found on ${app}`,
    chip: (app, n) => `Better on ${app} (${n})`,
    chipTitle: (app) => `Fade restaurants that aren't better on ${app}`,
  },
  de: {
    // a compound with a two-word name is hyphenated throughout: "Uber-Eats-Angebot"
    deal: (app, deal) => `${app.replace(/ /g, '-')}-Angebot: ${deal}`,
    feeFree: (app) => `${app}: Lieferung gratis`,
    feeLess: (app, amount) => `${app}: Lieferung ${amount} günstiger`,
    faster: (app, n) => `${app}: ${n} Min. schneller`,
    homeBetter: (home) => `Besser bei ${home}`,
    same: (app) => `Gleich bei ${app}`,
    also: (app) => `Auch bei ${app}`,
    onlyHome: (home) => `Nur bei ${home}`,
    closedAway: (app) => `Bei ${app} gerade geschlossen`,
    onlyLabel: (app) => `Nicht bei ${app} gefunden`,
    chip: (app, n) => `Besser bei ${app} (${n})`,
    chipTitle: (app) => `Restaurants abblenden, die bei ${app} nicht besser sind`,
  },
};
