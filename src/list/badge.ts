// Picks the one most useful thing to say about the other app for a restaurant card (spec "Badge choice").
import type { App } from '../compare';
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
  const app = APP_NAME[home === 'wolt' ? 'uber' : 'wolt'];
  if (result.kind === 'unknown') return null;
  if (result.kind === 'none') {
    return { kind: 'only-home', tone: 'home', text: s.onlyHome(APP_NAME[home]), label: s.onlyLabel(app), better: false };
  }
  const make = (kind: BadgeKind, tone: Badge['tone'], text: string, better = false): Badge => ({
    kind,
    tone,
    text,
    label: s.badgeLabel(app, text),
    better,
  });

  const away = result.away;
  if (!away.delivering) return make('closed-away', 'muted', s.closedAway(app));

  const homeDeal = homeFacts.deal;
  const homeFee = homeFacts.feeCents ?? null;
  const homeEta = homeFacts.eta ?? null;
  if (hasDeal(away.deal) && homeDeal === null) return make('deal', 'away', s.deal(cut(away.deal)), true);

  const feeDiff = away.feeCents != null && homeFee != null ? homeFee - away.feeCents : null; // > 0: cheaper there
  if (feeDiff != null && feeDiff >= FEE_STEP_CENTS) {
    return make('fee', 'away', away.feeCents === 0 ? s.feeFree : s.feeLess(money(feeDiff, lang)), true);
  }
  const timeDiff = away.eta && homeEta ? mid(homeEta) - mid(away.eta) : null; // > 0: faster there
  if (timeDiff != null && timeDiff >= TIME_STEP_MIN) return make('faster', 'away', s.faster(Math.round(timeDiff)), true);

  const homeWins =
    (hasDeal(homeDeal) && away.deal === null) ||
    (feeDiff != null && -feeDiff >= FEE_STEP_CENTS) ||
    (timeDiff != null && -timeDiff >= TIME_STEP_MIN);
  if (homeWins) return make('home-better', 'home', s.homeBetter);

  const dealsKnown = homeDeal !== undefined && away.deal !== undefined;
  if (feeDiff != null && timeDiff != null && dealsKnown && hasDeal(homeDeal) === hasDeal(away.deal)) {
    return make('same', 'same', s.same(app));
  }
  return make('also', 'muted', s.also(app));
}
