import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { coreChecks } from '../../src/health/checks';
import { runChecks } from '../../src/health/registry';
import { buildReport, chromeMajor } from '../../src/health/report';
import type { HealthStatus } from '../../src/health/status';
import type { HealthCheck, HealthContext } from '../../src/health/types';
import { countDrafts } from '../../src/ubereats/cart';
import { parseWoltAssortment } from '../../src/wolt/parse';

const fixture = (p: string) => readFileSync(resolve(process.cwd(), 'tests/fixtures', p), 'utf8');

// state column is state.padEnd(9): 'ok' + 7 spaces, 'problem' + 2, so the gap is ' +'
const GRAMMAR =
  /^(ok|warn|problem|not-yet) +[a-z][a-z0-9-]*(: [a-z-]+( \d{3})?( at [a-z]+ [A-Za-z0-9 ]+)?)?( \([a-zA-Z]+ (-?\d+|true|false)(, [a-zA-Z]+ (-?\d+|true|false))*\))?$/;

describe('buildReport', () => {
  it('formats the spec example', () => {
    expect(
      buildReport(
        [
          { id: 'wolt-menu', title: 'titleWoltMenu', result: { state: 'ok', facts: { items: 48 } } },
          { id: 'uber-cart', title: 'titleUberCart', result: { state: 'problem', failure: { cls: 'http', status: 403, endpoint: 'uber getDraftOrdersByEaterUuidV1' } } },
        ],
        { version: '0.3.0', chrome: '131', lang: 'en' },
      ),
    ).toBe('Crossbite health report\nCrossbite 0.3.0 · Chrome 131 · en\n\nok       wolt-menu (items 48)\nproblem  uber-cart: http 403 at uber getDraftOrdersByEaterUuidV1');
  });

  it('drops facts with string values, odd keys and unknown endpoints', () => {
    const out = buildReport(
      [
        {
          id: 'x',
          title: 'titleFees',
          result: {
            state: 'warn',
            text: { key: 'genericFailed', vars: { name: 'Hauptstraße 5' } },
            failure: { cls: 'http', status: 99999, endpoint: 'https://evil/Hauptstraße' as never },
            facts: { 'Schloßstraße 1': 1, slug: 'falafel-baba' as never, ok: true },
          },
        },
      ],
      { version: '0.3.0', chrome: '131', lang: 'de' },
    );
    expect(out).not.toMatch(/Haupt|Schlo|falafel|https|99999/);
    expect(out.split('\n')[3]).toBe('warn     x: http (ok true)');
    const bad = buildReport([], { version: '1.0 Hauptstr', chrome: 'x/y', lang: 'xx' as never });
    expect(bad.split('\n')[1]).toBe('Crossbite unknown · Chrome unknown · unknown');
  });

  it('replaces a bad id and an unknown class', () => {
    const out = buildReport([{ id: 'Hauptstraße 5', title: 'titleFees', result: { state: 'problem', failure: { cls: 'Schloß' as never }, facts: { n: 2.6, inf: Infinity } } }], {
      version: '0.3.0',
      chrome: '131',
      lang: 'en',
    });
    expect(out.split('\n')[3]).toBe('problem  check: unknown (n 3)');
  });

  it('never contains an address, id, name, cookie or cart item from the real checks', async () => {
    const draftJson = JSON.parse(fixture('ubereats/draft-orders.json'));
    const draftTitles: string[] = draftJson.data.draftOrders.flatMap((d: { shoppingCart: { items: { title: string }[] } }) => d.shoppingCart.items.map((i) => i.title));
    expect(draftTitles.length).toBeGreaterThan(0);
    const cookies: Record<string, string> = { sid: 'SECRET-SID-123', 'uev2.loc': encodeURIComponent(fixture('ubereats/location-cookie.json')) };
    const status: HealthStatus = {
      compare: {
        wolt: { at: 1_000, outcome: 'ok', restaurant: "McDonald's Schloßstraße", woltVenue: { slug: 'mcdonalds-berlin-schlossstr', name: "McDonald's Schloßstraße" } },
        uber: { at: 2_000, outcome: 'error', failure: { cls: 'http', status: 403, endpoint: 'uber getStoreV1' } },
      },
      checkout: { wolt: { at: 3_000, cart: false, fees: false }, uber: { at: 4_000, cart: true, fees: true } },
      list: { uber: { at: 5_000, outcome: 'error', badges: 3, failure: { cls: 'rate-limited', endpoint: 'wolt restaurants' } } },
    };
    const ctx: HealthContext = {
      getCookie: async (n) => cookies[n] ?? null,
      wolt: { assortment: async () => parseWoltAssortment(JSON.parse(fixture('wolt/assortment-schlossstr.json'))) },
      uber: { draftOrders: async () => countDrafts(draftJson)! },
      status: { load: async () => status },
      fees: { load: async () => ({ wolt: [], uber: [] }) },
      now: () => 3 * 3_600_000,
    };
    const evil: HealthCheck = {
      id: 'evil',
      title: 'titleFees',
      run: async () => ({
        state: 'problem',
        text: { key: 'genericFailed', vars: { a: 'c8b15df2-20a5-51fe-bde0-9579301185f8', b: 'https://x.example/Schloßstraße' } },
        failure: { cls: 'http', endpoint: 'https://x.example/c8b15df2' as never },
        facts: { ['c8b15df2']: 1, ['Schloßstraße 1, 12163 Berlin']: 2 },
      }),
    };
    const out = buildReport(await runChecks([...coreChecks(), evil], ctx), { version: '0.3.0', chrome: chromeMajor(navigator.userAgent), lang: 'en' });
    // not a bare 'http': compare-uber legitimately reports 'http 403 at uber getStoreV1'
    for (const s of ['Schlo', '12163', 'Berlin', 'McDonald', 'mcdonalds', 'SECRET', 'c8b15df2', '52.46', '13.32', '://', 'https', '/', '@']) {
      expect(out).not.toContain(s);
    }
    expect(out).toContain('problem  compare-uber: http 403 at uber getStoreV1');
    for (const title of draftTitles) expect(out).not.toContain(title);
    expect(out).not.toMatch(/\d{5,}/);
    const lines = out.split('\n').slice(3);
    expect(lines).toHaveLength(9);
    for (const line of lines) expect(line).toMatch(GRAMMAR);
  });
});

describe('chromeMajor', () => {
  it('reads the Chrome major version', () => {
    expect(chromeMajor('Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/131.0.6778.86 Safari/537.36')).toBe('131');
    expect(chromeMajor('Firefox')).toBe('unknown');
  });
});
