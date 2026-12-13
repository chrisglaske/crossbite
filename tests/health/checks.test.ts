import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  checkoutNoteCheck,
  compareUberCheck,
  compareWoltCheck,
  defaultRegistry,
  feesCheck,
  listBadgesCheck,
  roundAgeMin,
  uberAccountCheck,
  uberCartCheck,
  woltMenuCheck,
} from '../../src/health/checks';
import type { HealthStatus } from '../../src/health/status';
import type { Failure, HealthContext } from '../../src/health/types';
import type { FeeMemory, Observation } from '../../src/feeMemory';
import { DEFAULT_SETTINGS, type Settings } from '../../src/settings';
import { HttpError, ParseError } from '../../src/model';
import { WoltBusy } from '../../src/wolt/client';
import { parseWoltAssortment } from '../../src/wolt/parse';

const fixture = (p: string) => readFileSync(resolve(process.cwd(), 'tests/fixtures', p), 'utf8');
const locCookie = encodeURIComponent(fixture('ubereats/location-cookie.json'));
const falafelItems = parseWoltAssortment(JSON.parse(fixture('wolt/assortment-falafel-baba.json')));

const NOW = 10_000_000;

interface Over {
  cookies?: Record<string, string>;
  status?: Partial<HealthStatus>;
  assortment?: () => Promise<{ length: number }>;
  draftOrders?: () => Promise<number>;
  fees?: () => Promise<FeeMemory>;
  settings?: Settings;
}

function ctx(over: Over = {}): HealthContext & { slugsAsked: string[]; draftCalls: number } {
  const cookies = over.cookies ?? { sid: 'x', 'uev2.loc': locCookie };
  const c = {
    slugsAsked: [] as string[],
    draftCalls: 0,
    getCookie: async (n: string) => cookies[n] ?? null,
    wolt: {
      assortment: async (slug: string) => {
        c.slugsAsked.push(slug);
        return over.assortment ? over.assortment() : falafelItems;
      },
    },
    uber: {
      draftOrders: async () => {
        c.draftCalls++;
        return over.draftOrders ? over.draftOrders() : 1;
      },
    },
    status: { load: async (): Promise<HealthStatus> => ({ compare: {}, checkout: {}, list: {}, ...over.status }) },
    fees: { load: over.fees ?? (async (): Promise<FeeMemory> => ({ wolt: [], uber: [] })) },
    now: () => NOW,
    ...(over.settings ? { settings: { load: async () => over.settings! } } : {}),
  };
  return c;
}

const fail = (e: unknown) => async (): Promise<never> => {
  throw e;
};
const venue = { slug: 'falafel-baba', name: 'Falafel Baba' };
const withVenue: Partial<HealthStatus> = { compare: { wolt: { at: 1, outcome: 'ok', woltVenue: venue } } };
const obs = (n: number): Observation[] =>
  Array.from({ length: n }, (_, i) => ({ subtotalCents: 1000, serviceCents: 0, smallOrderCents: 0, deliveryCents: 0, otherCents: 0, totalCents: 1000, member: null, at: i }) as Observation);

describe('wolt-menu', () => {
  it('is not yet without a recorded Wolt venue', async () => {
    const c = ctx({ status: { compare: { wolt: { at: 1, outcome: 'no-branch', restaurant: 'X' } } } });
    expect(await woltMenuCheck.run(c)).toEqual({ state: 'not-yet', text: { key: 'woltMenuNotYet' } });
    expect(c.slugsAsked).toEqual([]);
  });

  it('reads the newest recorded venue', async () => {
    const c = ctx({
      status: { compare: { uber: { at: 5, outcome: 'ok', woltVenue: venue }, wolt: { at: 1, outcome: 'ok', woltVenue: { slug: 'old', name: 'Old' } } } },
    });
    const r = await woltMenuCheck.run(c);
    expect(c.slugsAsked).toEqual(['falafel-baba']);
    expect(r).toEqual({ state: 'ok', text: { key: 'woltMenuOk', vars: { n: 45, name: 'Falafel Baba' } }, facts: { items: 45 } });
  });

  it('skips a newer record without a venue', async () => {
    const c = ctx({ status: { compare: { uber: { at: 9, outcome: 'no-branch' }, wolt: { at: 1, outcome: 'ok', woltVenue: venue } } } });
    await woltMenuCheck.run(c);
    expect(c.slugsAsked).toEqual(['falafel-baba']);
  });

  it('data change is a problem, 429 and 404 are heads-ups, network is a problem', async () => {
    const pe = new ParseError('x');
    pe.endpoint = 'wolt assortment';
    expect(await woltMenuCheck.run(ctx({ status: withVenue, assortment: fail(pe) }))).toEqual({
      state: 'problem',
      text: { key: 'woltMenuDataChanged' },
      failure: { cls: 'data-changed', endpoint: 'wolt assortment' },
    });
    expect(await woltMenuCheck.run(ctx({ status: withVenue, assortment: fail(new WoltBusy('wolt assortment')) }))).toEqual({
      state: 'warn',
      text: { key: 'woltBusy' },
      failure: { cls: 'rate-limited', endpoint: 'wolt assortment', status: 429 },
    });
    expect(await woltMenuCheck.run(ctx({ status: withVenue, assortment: fail(new HttpError('wolt assortment', 404, 'm')) }))).toEqual({
      state: 'warn',
      text: { key: 'woltMenuGone' },
      failure: { cls: 'http', endpoint: 'wolt assortment', status: 404 },
    });
    expect(await woltMenuCheck.run(ctx({ status: withVenue, assortment: fail(new TypeError('Failed to fetch')) }))).toEqual({
      state: 'problem',
      text: { key: 'woltUnreachable' },
      failure: { cls: 'network' },
    });
  });

  it('other HTTP errors and unknown errors', async () => {
    expect(await woltMenuCheck.run(ctx({ status: withVenue, assortment: fail(new HttpError('wolt assortment', 500, 'm')) }))).toEqual({
      state: 'problem',
      text: { key: 'woltUnreachable' },
      failure: { cls: 'http', endpoint: 'wolt assortment', status: 500 },
    });
    expect(await woltMenuCheck.run(ctx({ status: withVenue, assortment: fail(new Error('weird')) }))).toEqual({
      state: 'problem',
      text: { key: 'genericFailed' },
      failure: { cls: 'unknown' },
    });
  });
});

describe('uber-account', () => {
  it('ok, signed out (problem with link) and no address (problem with link)', async () => {
    expect(await uberAccountCheck.run(ctx())).toEqual({ state: 'ok', text: { key: 'okReady' } });
    expect(await uberAccountCheck.run(ctx({ cookies: { 'uev2.loc': locCookie } }))).toEqual({
      state: 'problem',
      text: { key: 'signedOut' },
      failure: { cls: 'signed-out' },
      link: 'uber',
    });
    expect(await uberAccountCheck.run(ctx({ cookies: { sid: 'x' } }))).toEqual({
      state: 'problem',
      text: { key: 'noAddress' },
      failure: { cls: 'no-address' },
      link: 'uber',
    });
  });

  it('signed out wins over no address', async () => {
    const r = await uberAccountCheck.run(ctx({ cookies: {} }));
    expect(r.text).toEqual({ key: 'signedOut' });
    expect(r.more).toBeUndefined();
  });
});

describe('uber-cart', () => {
  it('is skipped when signed out', async () => {
    const c = ctx({ cookies: { 'uev2.loc': locCookie } });
    expect(await uberCartCheck.run(c)).toEqual({ state: 'not-yet', text: { key: 'signInFirst' } });
    expect(c.draftCalls).toBe(0);
  });

  it('is ok when readable', async () => {
    expect(await uberCartCheck.run(ctx())).toEqual({ state: 'ok', text: { key: 'okReadable' } });
  });

  it('maps problems by class', async () => {
    const pe = new ParseError('x');
    pe.endpoint = 'uber getDraftOrdersByEaterUuidV1';
    expect(await uberCartCheck.run(ctx({ draftOrders: fail(pe) }))).toEqual({
      state: 'problem',
      text: { key: 'cartDataChanged' },
      failure: { cls: 'data-changed', endpoint: 'uber getDraftOrdersByEaterUuidV1' },
    });
    expect(await uberCartCheck.run(ctx({ draftOrders: fail(new HttpError('uber getDraftOrdersByEaterUuidV1', 403, 'm')) }))).toEqual({
      state: 'problem',
      text: { key: 'cartUnreachable' },
      failure: { cls: 'http', status: 403, endpoint: 'uber getDraftOrdersByEaterUuidV1' },
    });
    expect(await uberCartCheck.run(ctx({ draftOrders: fail(new TypeError('Failed to fetch')) }))).toMatchObject({
      state: 'problem',
      text: { key: 'cartUnreachable' },
    });
    expect(await uberCartCheck.run(ctx({ draftOrders: fail(new HttpError('uber getDraftOrdersByEaterUuidV1', 429, 'm')) }))).toMatchObject({
      state: 'warn',
      text: { key: 'uberBusy' },
    });
    expect(await uberCartCheck.run(ctx({ draftOrders: fail(new Error('weird')) }))).toMatchObject({
      state: 'problem',
      text: { key: 'genericFailed' },
    });
  });
});

describe('compare-*', () => {
  const at = NOW - 7 * 60_000;
  const run = (rec: HealthStatus['compare']['wolt'], check = compareWoltCheck) => check.run(ctx({ status: { compare: rec ? { [check === compareWoltCheck ? 'wolt' : 'uber']: rec } : {} } }));

  it('is not yet without a record', async () => {
    expect(await run(undefined)).toEqual({ state: 'not-yet', text: { key: 'compareNotYetWolt' } });
    expect(await run(undefined, compareUberCheck)).toEqual({ state: 'not-yet', text: { key: 'compareNotYetUber' } });
  });

  it('maps ok and no-branch outcomes', async () => {
    expect(await run({ at, outcome: 'ok', restaurant: 'Falafel Baba' })).toEqual({
      state: 'ok',
      text: { key: 'compareOk', vars: { agoMs: 7 * 60_000, name: 'Falafel Baba' } },
      facts: { ageMin: 5 },
    });
    expect(await run({ at, outcome: 'ok' })).toEqual({ state: 'ok', text: { key: 'compareOkNoName', vars: { agoMs: 7 * 60_000 } }, facts: { ageMin: 5 } });
    expect(await run({ at, outcome: 'no-branch', restaurant: 'X' })).toMatchObject({ state: 'ok', text: { key: 'compareNoBranchWolt', vars: { name: 'X' } } });
    expect(await run({ at, outcome: 'no-branch', restaurant: 'X' }, compareUberCheck)).toMatchObject({ state: 'ok', text: { key: 'compareNoBranchUber' } });
    expect(await run({ at, outcome: 'no-branch' })).toMatchObject({ state: 'ok', text: { key: 'compareOkNoName' } });
  });

  it('clamps a record from the future to zero', async () => {
    expect(await run({ at: NOW + 60_000, outcome: 'ok' })).toEqual({ state: 'ok', text: { key: 'compareOkNoName', vars: { agoMs: 0 } }, facts: { ageMin: 0 } });
  });

  it('maps each recorded error', async () => {
    const f = { cls: 'data-changed' as const, endpoint: 'uber getStoreV1' as const };
    expect(await run({ at, outcome: 'error', failure: f })).toEqual({
      state: 'problem',
      text: { key: 'compareDataChangedWolt', vars: { agoMs: 7 * 60_000 } },
      failure: f,
      facts: { ageMin: 5 },
    });
    expect(await run({ at, outcome: 'error', failure: f }, compareUberCheck)).toMatchObject({ text: { key: 'compareDataChangedUber' } });
    expect(await run({ at, outcome: 'error', failure: { cls: 'rate-limited' } })).toMatchObject({ state: 'warn', text: { key: 'compareBusy' } });
    expect(await run({ at, outcome: 'error', failure: { cls: 'reload' } })).toMatchObject({ state: 'warn', text: { key: 'compareReloaded' } });
    expect(await run({ at, outcome: 'no-uber-address' })).toEqual({ state: 'warn', text: { key: 'compareNoAddress' }, facts: { ageMin: 5 } });
    for (const cls of ['http', 'network', 'no-answer', 'unknown'] as const) {
      expect(await run({ at, outcome: 'error', failure: { cls } })).toMatchObject({ state: 'problem', text: { key: 'compareFailed' }, failure: { cls } });
    }
    expect(await run({ at, outcome: 'error' })).toMatchObject({ state: 'problem', text: { key: 'compareFailed' }, failure: { cls: 'unknown' } });
  });
});

describe('checkout-note', () => {
  const load = (checkout: HealthStatus['checkout']) => checkoutNoteCheck.run(ctx({ status: { checkout } }));

  it('is not yet without a record', async () => {
    expect(await load({})).toEqual({ state: 'not-yet', text: { key: 'checkoutNotYet' } });
  });

  it('is ok when every recorded checkout was readable', async () => {
    expect(await load({ wolt: { at: 1, cart: true, fees: true }, uber: { at: 2, cart: true, fees: false } })).toEqual({
      state: 'ok',
      text: { key: 'checkoutOk', vars: { apps: 'Wolt, Uber Eats' } },
      facts: { woltCart: true, woltFees: true, uberCart: true, uberFees: false },
    });
    expect(await load({ wolt: { at: 1, cart: true, fees: true } })).toEqual({
      state: 'ok',
      text: { key: 'checkoutOk', vars: { apps: 'Wolt' } },
      facts: { woltCart: true, woltFees: true },
    });
  });

  it('gives a heads-up per unreadable app', async () => {
    expect(await load({ wolt: { at: 1, cart: false, fees: false } })).toEqual({
      state: 'warn',
      more: [{ key: 'checkoutUnreadable', vars: { app: 'Wolt' } }],
      failure: { cls: 'data-changed', endpoint: 'wolt checkout page' },
      facts: { woltCart: false, woltFees: false },
    });
    const both = await load({ wolt: { at: 1, cart: false, fees: false }, uber: { at: 1, cart: false, fees: true } });
    expect(both.state).toBe('warn');
    expect(both.more).toEqual([
      { key: 'checkoutUnreadable', vars: { app: 'Wolt' } },
      { key: 'checkoutUnreadable', vars: { app: 'Uber Eats' } },
    ]);
    expect(both.failure).toEqual({ cls: 'data-changed', endpoint: 'wolt checkout page' });
    expect((await load({ uber: { at: 1, cart: false, fees: false } })).failure).toEqual({ cls: 'data-changed', endpoint: 'uber checkout page' });
  });
});

describe('fees', () => {
  it('counts per app, not yet with one estimate sentence per missing app', async () => {
    expect(await feesCheck.run(ctx({ fees: async () => ({ wolt: obs(3), uber: [] }) }))).toEqual({
      state: 'not-yet',
      text: { key: 'feesCounts', vars: { w: 3, u: 0 } },
      more: [{ key: 'feesEstimate', vars: { app: 'Uber Eats' } }],
      facts: { wolt: 3, uber: 0 },
    });
  });

  it('is never a problem when storage fails', async () => {
    expect(await feesCheck.run(ctx({ fees: fail(new Error('gone')) }))).toEqual({
      state: 'not-yet',
      text: { key: 'feesCounts', vars: { w: 0, u: 0 } },
      more: [
        { key: 'feesEstimate', vars: { app: 'Wolt' } },
        { key: 'feesEstimate', vars: { app: 'Uber Eats' } },
      ],
      facts: { wolt: 0, uber: 0 },
    });
  });

  it('is ok when both apps learned', async () => {
    expect(await feesCheck.run(ctx({ fees: async () => ({ wolt: obs(1), uber: obs(2) }) }))).toEqual({
      state: 'ok',
      text: { key: 'feesCounts', vars: { w: 1, u: 2 } },
      facts: { wolt: 1, uber: 2 },
    });
  });
});

describe('helpers', () => {
  it('rounds ages so they cannot pin an order time', () => {
    expect([roundAgeMin(7 * 60_000), roundAgeMin(61 * 60_000), roundAgeMin(150 * 60_000), roundAgeMin(0)]).toEqual([5, 60, 120, 0]);
  });

  it('default registry lists the core checks in order', () => {
    expect(defaultRegistry().list().map((c) => c.id)).toEqual(['wolt-menu', 'uber-account', 'uber-cart', 'compare-wolt', 'compare-uber', 'list-badges', 'checkout-note', 'fees']);
  });
});

describe('list-badges', () => {
  const ok = (at: number, badges = 5) => ({ at, outcome: 'ok' as const, badges });
  const err = (at: number, failure: Failure) => ({ at, outcome: 'error' as const, badges: 2, failure });

  it('is the list-badges check with its title', () => {
    expect([listBadgesCheck.id, listBadgesCheck.title]).toEqual(['list-badges', 'titleListBadges']);
  });

  it('off in settings is not-yet with listOff', async () => {
    const r = await listBadgesCheck.run(ctx({ settings: { ...DEFAULT_SETTINGS, badges: false }, status: { list: { wolt: ok(NOW) } } }));
    expect(r).toEqual({ state: 'not-yet', text: { key: 'listOff' } });
  });

  it('no settings in the context counts as on', async () => {
    const c = ctx({ status: { list: { wolt: ok(NOW - 5 * 60_000) } } });
    expect('settings' in c).toBe(false);
    expect((await listBadgesCheck.run(c)).state).toBe('ok');
    expect((await listBadgesCheck.run(ctx({ settings: DEFAULT_SETTINGS, status: { list: { wolt: ok(NOW) } } }))).state).toBe('ok');
  });

  it('no record is not-yet with listNotYet', async () => {
    expect(await listBadgesCheck.run(ctx())).toEqual({ state: 'not-yet', text: { key: 'listNotYet' } });
  });

  it('the newest ok record is ok with listOk and the app, facts {ageMin, badges}', async () => {
    const r = await listBadgesCheck.run(ctx({ status: { list: { wolt: ok(NOW - 60 * 60_000, 9), uber: ok(NOW - 7 * 60_000, 4) } } }));
    expect(r).toEqual({ state: 'ok', text: { key: 'listOk', vars: { agoMs: 7 * 60_000, app: 'Uber Eats' } }, facts: { ageMin: 5, badges: 4 } });
  });

  it('the newer of the two apps\' records wins', async () => {
    const r = await listBadgesCheck.run(ctx({ status: { list: { wolt: err(NOW - 1000, { cls: 'network' }), uber: ok(NOW - 60_000) } } }));
    expect(r.state).toBe('problem');
    expect(r.text).toEqual({ key: 'listFailed' });
  });

  it('rate-limited is warn with listBusy, naming the app of the endpoint', async () => {
    const r = await listBadgesCheck.run(ctx({ status: { list: { wolt: err(NOW, { cls: 'rate-limited', endpoint: 'uber getFeedV1' }) } } }));
    expect(r).toEqual({
      state: 'warn',
      text: { key: 'listBusy', vars: { app: 'Uber Eats' } },
      failure: { cls: 'rate-limited', endpoint: 'uber getFeedV1' },
      facts: { ageMin: 0, badges: 2 },
    });
    const r2 = await listBadgesCheck.run(ctx({ status: { list: { uber: err(NOW, { cls: 'rate-limited' }) } } }));
    expect(r2.text).toEqual({ key: 'listBusy', vars: { app: 'Uber Eats' } });
    const r3 = await listBadgesCheck.run(ctx({ status: { list: { uber: err(NOW, { cls: 'rate-limited', endpoint: 'wolt restaurants' }) } } }));
    expect(r3.text).toEqual({ key: 'listBusy', vars: { app: 'Wolt' } });
  });

  it('data-changed is problem with listDataChanged', async () => {
    const r = await listBadgesCheck.run(ctx({ status: { list: { wolt: err(NOW, { cls: 'data-changed', endpoint: 'wolt restaurants' }) } } }));
    expect(r).toMatchObject({ state: 'problem', text: { key: 'listDataChanged', vars: { app: 'Wolt' } }, failure: { cls: 'data-changed', endpoint: 'wolt restaurants' } });
  });

  it('other errors are problem with listFailed', async () => {
    const r = await listBadgesCheck.run(ctx({ status: { list: { uber: { at: NOW, outcome: 'error', badges: 0 } } } }));
    expect(r).toMatchObject({ state: 'problem', text: { key: 'listFailed' }, failure: { cls: 'unknown' } });
  });

  it('the check makes no requests', async () => {
    const c = ctx({
      status: { list: { wolt: ok(NOW) } },
      assortment: fail(new Error('no network in this check')),
      draftOrders: fail(new Error('no network in this check')),
    });
    await listBadgesCheck.run(c);
    expect(c.slugsAsked).toEqual([]);
    expect(c.draftCalls).toBe(0);
  });
});
