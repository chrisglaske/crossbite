import { describe, expect, it } from 'vitest';
import {
  applyBadge,
  badgeFor,
  compareVersions,
  DAY_MS,
  loadUpdate,
  parseRelease,
  refreshUpdate,
  RELEASES_URL,
  UPDATE_KEY,
  type UpdateState,
} from '../src/updates';
import type { PrefStore } from '../src/panel/prefs';

const PAGE = 'https://github.com/chrisglaske/crossbite/releases/tag/v0.3.0';
const ZIP = 'https://github.com/chrisglaske/crossbite/releases/download/v0.3.0/crossbite-v0.3.0.zip';
const R030 = { version: '0.3.0', pageUrl: PAGE, downloadUrl: ZIP };

function memStore(init: Record<string, unknown> = {}): PrefStore & { data: Record<string, unknown> } {
  const data = { ...init };
  return {
    data,
    get: async (key) => (key in data ? { [key]: data[key] } : {}),
    set: async (items) => void Object.assign(data, items),
  };
}

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const release = { tag_name: 'v0.3.0', html_url: PAGE, assets: [{ browser_download_url: ZIP }] };

describe('compareVersions', () => {
  it('compares numerically', () => {
    expect(compareVersions('v0.10.0', '0.9.0')).toBeGreaterThan(0);
    expect(compareVersions('0.3', '0.3.0')).toBe(0);
    expect(compareVersions('0.2.0', 'v0.3.0')).toBeLessThan(0);
  });
  it('ignores unparseable tags', () => {
    expect(compareVersions('v0.3.0-beta', '0.2.0')).toBeNull();
    expect(compareVersions('', '0.2.0')).toBeNull();
    expect(parseRelease({ tag_name: 'latest', html_url: 'https://github.com/chrisglaske/crossbite/releases/tag/latest', assets: [] })).toBeNull();
    expect(parseRelease(null)).toBeNull();
  });
});

describe('parseRelease', () => {
  it('picks the zip asset', () => {
    expect(parseRelease({ tag_name: 'v0.3.0', html_url: PAGE, assets: [{ browser_download_url: 'https://github.com/x/notes.txt' }, { browser_download_url: ZIP }] })).toEqual(R030);
  });
  it('falls back to the release page', () => {
    expect(parseRelease({ tag_name: 'v0.3.0', html_url: PAGE, assets: [] })?.downloadUrl).toBe(PAGE);
    expect(parseRelease({ tag_name: 'v0.3.0', html_url: PAGE })?.downloadUrl).toBe(PAGE);
  });
  it('rejects non-GitHub links', () => {
    expect(parseRelease({ tag_name: 'v0.3.0', html_url: 'https://evil.example/x', assets: [] })).toBeNull();
    expect(parseRelease({ tag_name: 'v0.3.0', html_url: PAGE, assets: [{ browser_download_url: 'https://evil.example/c.zip' }] })?.downloadUrl).toBe(PAGE);
  });
});

describe('badgeFor', () => {
  const s: UpdateState = { checkedAt: 0, latest: R030, ok: true };
  it('shows ↑ only when newer', () => {
    expect(badgeFor(s, '0.2.0')).toEqual({ text: '↑', title: 'Crossbite — v0.3.0 available', color: '#FFD23F', textColor: '#1B1D2A' });
  });
  it('clears when running caught up', () => {
    expect(badgeFor(s, '0.3.0')).toEqual({ text: '', title: 'Crossbite', color: '#FFD23F', textColor: '#1B1D2A' });
    expect(badgeFor(s, '0.4.0').text).toBe('');
    expect(badgeFor(null, '0.2.0').text).toBe('');
  });
});

describe('refreshUpdate', () => {
  it('checks at most once a day unless forced', async () => {
    const store = memStore();
    const urls: string[] = [];
    let t = 0;
    const deps = { store, fetch: (async (u: string) => (urls.push(u), ok(release))) as unknown as typeof fetch, now: () => t };
    expect((await refreshUpdate(deps))?.latest).toEqual(R030);
    expect(urls).toEqual([RELEASES_URL]);
    t = DAY_MS - 1;
    await refreshUpdate(deps);
    expect(urls).toHaveLength(1);
    await refreshUpdate(deps, { force: true });
    expect(urls).toHaveLength(2);
    t = DAY_MS - 1 + DAY_MS;
    await refreshUpdate(deps);
    expect(urls).toHaveLength(3);
    expect(store.data[UPDATE_KEY]).toEqual({ checkedAt: t, latest: R030, ok: true });
  });

  it('keeps last state on errors', async () => {
    const store = memStore({ [UPDATE_KEY]: { checkedAt: 0, latest: R030, ok: true } });
    const answers: (() => Promise<Response>)[] = [
      async () => new Response('', { status: 403 }),
      async () => { throw new Error('offline'); },
      async () => ok({ junk: true }),
    ];
    let t = 0;
    const deps = { store, fetch: (async () => answers.shift()!()) as unknown as typeof fetch, now: () => t };
    for (const at of [DAY_MS, 2 * DAY_MS, 3 * DAY_MS]) {
      t = at;
      const s = await refreshUpdate(deps);
      expect(s).toEqual({ checkedAt: at, latest: R030, ok: false });
      expect(store.data[UPDATE_KEY]).toEqual({ checkedAt: at, latest: R030, ok: false });
    }
  });
});

describe('loadUpdate', () => {
  it('rejects junk', async () => {
    expect(await loadUpdate(memStore())).toBeNull();
    expect(await loadUpdate(memStore({ [UPDATE_KEY]: 'x' }))).toBeNull();
    expect(await loadUpdate(memStore({ [UPDATE_KEY]: { checkedAt: 'a', latest: null } }))).toBeNull();
    expect(await loadUpdate(memStore({ [UPDATE_KEY]: { checkedAt: 5, latest: { version: 1 } } }))).toBeNull();
    expect(await loadUpdate(memStore({ [UPDATE_KEY]: { checkedAt: 5, latest: R030, ok: true } }))).toEqual({ checkedAt: 5, latest: R030, ok: true });
    expect(await loadUpdate(memStore({ [UPDATE_KEY]: { checkedAt: 5, latest: null, ok: false } }))).toEqual({ checkedAt: 5, latest: null, ok: false });
    expect(await loadUpdate(memStore({ [UPDATE_KEY]: { checkedAt: 5, latest: null } }))).toEqual({ checkedAt: 5, latest: null, ok: false });
  });
});

describe('applyBadge', () => {
  it('sets text, colours and title', () => {
    const calls: [string, unknown][] = [];
    const action = {
      setBadgeText: (d: unknown) => void calls.push(['text', d]),
      setBadgeBackgroundColor: (d: unknown) => void calls.push(['bg', d]),
      setBadgeTextColor: (d: unknown) => void calls.push(['fg', d]),
      setTitle: (d: unknown) => void calls.push(['title', d]),
    };
    applyBadge(action, badgeFor({ checkedAt: 0, latest: R030, ok: true }, '0.2.0'));
    expect(calls).toEqual([
      ['text', { text: '↑' }],
      ['bg', { color: '#FFD23F' }],
      ['fg', { color: '#1B1D2A' }],
      ['title', { title: 'Crossbite — v0.3.0 available' }],
    ]);
  });
});
