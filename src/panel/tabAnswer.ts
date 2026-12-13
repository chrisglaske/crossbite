// What the toolbar panel shows for a tab: built in the content script from the same view model the widget uses.
import type { App } from '../compare';
import type { PanelState } from './state';
import type { Lang } from './strings';
import { widgetView, type TimeTile, type Verdict } from './widgetModel';

export type TabAnswer =
  | { kind: 'elsewhere' }
  | { kind: 'reload'; app: App }
  | { kind: 'browse'; app: App }
  | { kind: 'loading'; app: App }
  | { kind: 'message'; app: App; lead: string; rest: string; link: { href: string; text: string } | null }
  | { kind: 'result'; app: App; restaurant: string; kicker: string; verdict: Verdict | null; times: [TimeTile, TimeTile] | null };

export interface PanelTabRequest {
  type: 'panel-tab';
  lang: Lang;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isApp = (v: unknown): v is App => v === 'wolt' || v === 'uber';
const isLang = (v: unknown): v is Lang => v === 'en' || v === 'de';

export function isPanelTabRequest(m: unknown): m is PanelTabRequest {
  return isObj(m) && m.type === 'panel-tab' && isLang(m.lang);
}

export function tabAnswer(app: App, state: PanelState | null, lang: Lang): TabAnswer {
  if (!state) return { kind: 'browse', app };
  if (state.kind === 'loading') return { kind: 'loading', app };
  const view = widgetView(state, lang, 'all', false);
  if (state.kind === 'result' && view.card) {
    const { card } = view;
    return { kind: 'result', app, restaurant: state.comparison[state.comparison.home].name, kicker: card.kicker, verdict: card.verdict, times: card.times };
  }
  const { lead, rest, link } = view.pill;
  return { kind: 'message', app, lead, rest, link };
}

const isLink = (v: unknown) => v === null || (isObj(v) && isStr(v.href) && isStr(v.text));
const isVerdict = (v: unknown) =>
  v === null || (isObj(v) && isStr(v.text) && (v.app === null || isApp(v.app)) && (v.appName === null || isStr(v.appName)));
const isTile = (v: unknown) => isObj(v) && isApp(v.app) && isStr(v.name) && isStr(v.text) && typeof v.faster === 'boolean';
const isTimes = (v: unknown) => v === null || (Array.isArray(v) && v.length === 2 && v.every(isTile));

/** Shape check for an answer that crossed the message boundary. */
export function isTabAnswer(v: unknown): v is TabAnswer {
  if (!isObj(v)) return false;
  switch (v.kind) {
    case 'elsewhere':
      return true;
    case 'reload':
    case 'browse':
    case 'loading':
      return isApp(v.app);
    case 'message':
      return isApp(v.app) && isStr(v.lead) && isStr(v.rest) && isLink(v.link);
    case 'result':
      return isApp(v.app) && isStr(v.restaurant) && isStr(v.kicker) && isVerdict(v.verdict) && isTimes(v.times);
    default:
      return false;
  }
}
