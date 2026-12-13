// The core checks of "Is Crossbite working?". Each one is language-free: it returns text keys and raw numbers, and the
// page words them. Only read-only requests; a check maps its own expected errors, runChecks catches the rest.
import type { App } from '../compare';
import { checkSetup } from '../options/setup';
import { classifyError } from './classify';
import { createRegistry } from './registry';
import type { CompareRecord, ListRecord } from './status';
import { APP_NAME, type HealthTextKey } from './strings';
import type { CheckResult, Failure, HealthCheck, HealthContext } from './types';

const APPS: readonly App[] = ['wolt', 'uber'];

/** Minutes since an event, in 5-minute steps under an hour and whole hours above, so it can't pin an order time. */
export function roundAgeMin(ms: number): number {
  const min = Math.floor(Math.max(0, ms) / 60_000);
  return min < 60 ? Math.floor(min / 5) * 5 : Math.floor(min / 60) * 60;
}

export const woltMenuCheck: HealthCheck = {
  id: 'wolt-menu',
  title: 'titleWoltMenu',
  async run(ctx) {
    const { compare } = await ctx.status.load();
    const recs = APPS.map((a) => compare[a]).filter((r): r is CompareRecord => !!r?.woltVenue);
    const newest = recs.sort((a, b) => b.at - a.at)[0]?.woltVenue;
    if (!newest) return { state: 'not-yet', text: { key: 'woltMenuNotYet' } };
    try {
      const items = await ctx.wolt.assortment(newest.slug);
      return { state: 'ok', text: { key: 'woltMenuOk', vars: { n: items.length, name: newest.name } }, facts: { items: items.length } };
    } catch (e) {
      const failure = classifyError(e);
      switch (failure.cls) {
        case 'data-changed':
          return { state: 'problem', text: { key: 'woltMenuDataChanged' }, failure };
        case 'rate-limited':
          return { state: 'warn', text: { key: 'woltBusy' }, failure };
        case 'http':
          // the remembered restaurant left Wolt: not Crossbite's fault
          if (failure.status === 404) return { state: 'warn', text: { key: 'woltMenuGone' }, failure };
          return { state: 'problem', text: { key: 'woltUnreachable' }, failure };
        case 'network':
          return { state: 'problem', text: { key: 'woltUnreachable' }, failure };
        default:
          return { state: 'problem', text: { key: 'genericFailed' }, failure };
      }
    }
  },
};

export const uberAccountCheck: HealthCheck = {
  id: 'uber-account',
  title: 'titleUberAccount',
  async run(ctx) {
    const s = await checkSetup(ctx.getCookie);
    // signed out wins: one sentence, not two
    if (s.signedIn === false) return { state: 'problem', text: { key: 'signedOut' }, failure: { cls: 'signed-out' }, link: 'uber' };
    if (!s.address) return { state: 'problem', text: { key: 'noAddress' }, failure: { cls: 'no-address' }, link: 'uber' };
    return { state: 'ok', text: { key: 'okReady' } };
  },
};

export const uberCartCheck: HealthCheck = {
  id: 'uber-cart',
  title: 'titleUberCart',
  async run(ctx) {
    const s = await checkSetup(ctx.getCookie);
    if (s.signedIn === false) return { state: 'not-yet', text: { key: 'signInFirst' } };
    try {
      await ctx.uber.draftOrders();
      return { state: 'ok', text: { key: 'okReadable' } };
    } catch (e) {
      const failure = classifyError(e);
      switch (failure.cls) {
        case 'data-changed':
          return { state: 'problem', text: { key: 'cartDataChanged' }, failure };
        case 'rate-limited':
          return { state: 'warn', text: { key: 'uberBusy' }, failure };
        case 'http':
        case 'network':
          return { state: 'problem', text: { key: 'cartUnreachable' }, failure };
        default:
          return { state: 'problem', text: { key: 'genericFailed' }, failure };
      }
    }
  },
};

const COMPARE_KEYS: Record<App, { notYet: HealthTextKey; noBranch: HealthTextKey; dataChanged: HealthTextKey }> = {
  wolt: { notYet: 'compareNotYetWolt', noBranch: 'compareNoBranchWolt', dataChanged: 'compareDataChangedWolt' },
  uber: { notYet: 'compareNotYetUber', noBranch: 'compareNoBranchUber', dataChanged: 'compareDataChangedUber' },
};

function compareResult(app: App, rec: CompareRecord | undefined, now: number): CheckResult {
  const keys = COMPARE_KEYS[app];
  if (!rec) return { state: 'not-yet', text: { key: keys.notYet } };
  const agoMs = Math.max(0, now - rec.at);
  const facts = { ageMin: roundAgeMin(agoMs) };
  const worked = (key: HealthTextKey): CheckResult =>
    rec.restaurant
      ? { state: 'ok', text: { key, vars: { agoMs, name: rec.restaurant } }, facts }
      : { state: 'ok', text: { key: 'compareOkNoName', vars: { agoMs } }, facts };
  switch (rec.outcome) {
    case 'ok':
      return worked('compareOk');
    case 'no-branch':
      return worked(keys.noBranch);
    case 'no-uber-address':
      return { state: 'warn', text: { key: 'compareNoAddress' }, facts };
    case 'error': {
      const failure: Failure = rec.failure ?? { cls: 'unknown' };
      switch (failure.cls) {
        case 'data-changed':
          return { state: 'problem', text: { key: keys.dataChanged, vars: { agoMs } }, failure, facts };
        case 'rate-limited':
          return { state: 'warn', text: { key: 'compareBusy', vars: { agoMs } }, failure, facts };
        case 'reload':
          return { state: 'warn', text: { key: 'compareReloaded' }, failure, facts };
        case 'no-address':
          return { state: 'warn', text: { key: 'compareNoAddress' }, failure, facts };
        default:
          return { state: 'problem', text: { key: 'compareFailed', vars: { agoMs } }, failure, facts };
      }
    }
  }
}

const compareCheck = (app: App): HealthCheck => ({
  id: `compare-${app}`,
  title: app === 'wolt' ? 'titleCompareWolt' : 'titleCompareUber',
  async run(ctx) {
    const { compare } = await ctx.status.load();
    return compareResult(app, compare[app], ctx.now());
  },
});
export const compareWoltCheck = compareCheck('wolt');
export const compareUberCheck = compareCheck('uber');

/** The app a failure's endpoint belongs to ("wolt …" / "uber …"), else `fallback`. */
const endpointApp = (f: Failure, fallback: App): App => (f.endpoint?.startsWith('wolt ') ? 'wolt' : f.endpoint?.startsWith('uber ') ? 'uber' : fallback);

export const listBadgesCheck: HealthCheck = {
  id: 'list-badges',
  title: 'titleListBadges',
  async run(ctx) {
    const settings = ctx.settings ? await ctx.settings.load().catch(() => null) : null;
    if (settings && !settings.badges) return { state: 'not-yet', text: { key: 'listOff' } };
    const { list } = await ctx.status.load();
    const newest = APPS.map((a) => [a, list[a]] as const)
      .filter((e): e is readonly [App, ListRecord] => !!e[1])
      .sort((x, y) => y[1].at - x[1].at)[0];
    if (!newest) return { state: 'not-yet', text: { key: 'listNotYet' } };
    const [app, rec] = newest;
    const agoMs = Math.max(0, ctx.now() - rec.at);
    const facts = { ageMin: roundAgeMin(agoMs), badges: rec.badges };
    if (rec.outcome === 'ok') return { state: 'ok', text: { key: 'listOk', vars: { agoMs, app: APP_NAME[app] } }, facts };
    const failure: Failure = rec.failure ?? { cls: 'unknown' };
    const named = { app: APP_NAME[endpointApp(failure, app)] };
    switch (failure.cls) {
      case 'rate-limited':
        return { state: 'warn', text: { key: 'listBusy', vars: named }, failure, facts };
      case 'data-changed':
        return { state: 'problem', text: { key: 'listDataChanged', vars: named }, failure, facts };
      default:
        return { state: 'problem', text: { key: 'listFailed' }, failure, facts };
    }
  },
};

export const checkoutNoteCheck: HealthCheck = {
  id: 'checkout-note',
  title: 'titleCheckout',
  async run(ctx) {
    const { checkout } = await ctx.status.load();
    const seen = APPS.filter((a) => checkout[a]);
    if (!seen.length) return { state: 'not-yet', text: { key: 'checkoutNotYet' } };
    const facts: Record<string, boolean> = {};
    for (const a of seen) {
      facts[`${a}Cart`] = checkout[a]!.cart;
      facts[`${a}Fees`] = checkout[a]!.fees;
    }
    const unreadable = seen.filter((a) => !checkout[a]!.cart);
    // a heads-up, never a problem: an Uber checkout with two equally recent drafts looks the same
    if (unreadable.length) {
      return {
        state: 'warn',
        more: unreadable.map((a) => ({ key: 'checkoutUnreadable', vars: { app: APP_NAME[a] } })),
        failure: { cls: 'data-changed', endpoint: `${unreadable[0]!} checkout page` },
        facts,
      };
    }
    return { state: 'ok', text: { key: 'checkoutOk', vars: { apps: seen.map((a) => APP_NAME[a]).join(', ') } }, facts };
  },
};

export const feesCheck: HealthCheck = {
  id: 'fees',
  title: 'titleFees',
  async run(ctx) {
    // storage gone is not a problem: the fees are simply estimates
    const memory = await ctx.fees.load().catch(() => ({ wolt: [], uber: [] }));
    const w = memory.wolt.length;
    const u = memory.uber.length;
    const missing = APPS.filter((a) => (a === 'wolt' ? w : u) === 0);
    const r: CheckResult = { state: missing.length ? 'not-yet' : 'ok', text: { key: 'feesCounts', vars: { w, u } }, facts: { wolt: w, uber: u } };
    if (missing.length) r.more = missing.map((a) => ({ key: 'feesEstimate', vars: { app: APP_NAME[a] } }));
    return r;
  },
};

export function coreChecks(): HealthCheck[] {
  return [woltMenuCheck, uberAccountCheck, uberCartCheck, compareWoltCheck, compareUberCheck, listBadgesCheck, checkoutNoteCheck, feesCheck];
}

/** The registry the settings page runs. Later parts add their own checks here. */
export function defaultRegistry() {
  const r = createRegistry<HealthContext>();
  for (const c of coreChecks()) r.add(c);
  return r;
}
