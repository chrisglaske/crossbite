// Copy of the restaurant list badges and the "Better on …" chip, English and German.
import type { Lang } from '../panel/strings';

export interface ListStrings {
  deal: (deal: string) => string;
  feeFree: string;
  feeLess: (amount: string) => string;
  faster: (n: number) => string;
  homeBetter: string;
  same: (app: string) => string;
  also: (app: string) => string;
  onlyHome: (home: string) => string;
  closedAway: (app: string) => string;
  /** accessible name / tooltip of a badge */
  badgeLabel: (app: string, text: string) => string;
  /** accessible name / tooltip of an "Only on …" badge */
  onlyLabel: (app: string) => string;
  chip: (app: string, n: number) => string;
  chipTitle: (app: string) => string;
}

export const L: Record<Lang, ListStrings> = {
  en: {
    deal: (deal) => `Deal there: ${deal}`,
    feeFree: 'Free delivery there',
    feeLess: (amount) => `Delivery ${amount} less there`,
    faster: (n) => `${n} min faster there`,
    homeBetter: 'Better here',
    same: (app) => `Same on ${app}`,
    also: (app) => `Also on ${app}`,
    onlyHome: (home) => `Only on ${home}`,
    closedAway: (app) => `Closed on ${app} now`,
    badgeLabel: (app, text) => `${app}: ${text}`,
    onlyLabel: (app) => `Not found on ${app}`,
    chip: (app, n) => `Better on ${app} (${n})`,
    chipTitle: (app) => `Fade restaurants that aren't better on ${app}`,
  },
  de: {
    deal: (deal) => `Dort Angebot: ${deal}`,
    feeFree: 'Dort Lieferung gratis',
    feeLess: (amount) => `Dort Lieferung ${amount} günstiger`,
    faster: (n) => `Dort ${n} Min. schneller`,
    homeBetter: 'Hier besser',
    same: (app) => `Gleich bei ${app}`,
    also: (app) => `Auch bei ${app}`,
    onlyHome: (home) => `Nur bei ${home}`,
    closedAway: (app) => `Bei ${app} gerade geschlossen`,
    badgeLabel: (app, text) => `${app}: ${text}`,
    onlyLabel: (app) => `Nicht bei ${app} gefunden`,
    chip: (app, n) => `Besser bei ${app} (${n})`,
    chipTitle: (app) => `Restaurants abblenden, die bei ${app} nicht besser sind`,
  },
};
