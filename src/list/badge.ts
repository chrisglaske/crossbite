// Picks the one most useful thing to say about the other app for a restaurant card (spec "Badge choice").
import { away as otherApp, type App } from '../compare';
import { APP_NAME } from '../health/strings';
import { money, type Lang } from '../panel/strings';
import { L } from './strings';
import type { Eta, ListFacts, ListResult } from './types';

export type BadgeKind = 'only-home' | 'closed-away' | 'deal' | 'fee' | 'faster' | 'home-better' | 'same' | 'also';

export interface Badge {
  kind: BadgeKind;
  tone: 'away' | 'home' | 'same' | 'muted';
  text: string;
  /** accessible name and tooltip */
  label: string;
  /** the app the badge is about; its mark is shown on the badge */
  app: App;
  /** counts for the "Better on …" chip */
  better: boolean;
}

/** Fee differences below this are noise. */
export const FEE_STEP_CENTS = 50;
/** Delivery time differences (range midpoints) below this are noise. */
export const TIME_STEP_MIN = 10;
const DEAL_MAX = 28;

const mid = (e: Eta) => (e.minMinutes + e.maxMinutes) / 2;
const cut = (s: string) => (s.length > DEAL_MAX ? `${s.slice(0, DEAL_MAX - 1)}…` : s);
const hasDeal = (d: string | null | undefined): d is string => typeof d === 'string';

export function chooseBadge(home: App, homeFacts: Partial<ListFacts>, result: ListResult, lang: Lang): Badge | null {
  const s = L[lang];
  const awayApp = otherApp(home);
  const app = APP_NAME[awayApp];
  const homeName = APP_NAME[home];
  if (result.kind === 'unknown' || result.kind === 'pending') return null;
  if (result.kind === 'none') {
    return { kind: 'only-home', tone: 'home', text: s.onlyHome(homeName), label: s.onlyLabel(app), better: false, app: home };
  }
  // the text names the app it is about, so it doubles as the accessible name
  const make = (kind: BadgeKind, tone: Badge['tone'], text: string, better = false, about: App = awayApp): Badge => ({
    kind,
    tone,
    text,
    label: text,
    better,
    app: about,
  });

  const away = result.away;
  if (!away.delivering) return make('closed-away', 'muted', s.closedAway(app));

  const homeDeal = homeFacts.deal;
  const homeFee = homeFacts.feeCents ?? null;
  const homeEta = homeFacts.eta ?? null;
  if (hasDeal(away.deal) && homeDeal === null) return make('deal', 'away', s.deal(app, cut(away.deal)), true);

  const feeDiff = away.feeCents != null && homeFee != null ? homeFee - away.feeCents : null; // > 0: cheaper there
  if (feeDiff != null && feeDiff >= FEE_STEP_CENTS) {
    return make('fee', 'away', away.feeCents === 0 ? s.feeFree(app) : s.feeLess(app, money(feeDiff, lang)), true);
  }
  const timeDiff = away.eta && homeEta ? mid(homeEta) - mid(away.eta) : null; // > 0: faster there
  if (timeDiff != null && timeDiff >= TIME_STEP_MIN) return make('faster', 'away', s.faster(app, Math.round(timeDiff)), true);

  const homeWins =
    (hasDeal(homeDeal) && away.deal === null) ||
    (feeDiff != null && -feeDiff >= FEE_STEP_CENTS) ||
    (timeDiff != null && -timeDiff >= TIME_STEP_MIN);
  if (homeWins) return make('home-better', 'home', s.homeBetter(homeName), false, home);

  const dealsKnown = homeDeal !== undefined && away.deal !== undefined;
  if (feeDiff != null && timeDiff != null && dealsKnown && hasDeal(homeDeal) === hasDeal(away.deal)) {
    return make('same', 'same', s.same(app));
  }
  return make('also', 'muted', s.also(app));
}
