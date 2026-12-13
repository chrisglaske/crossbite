import { describe, expect, it, vi } from 'vitest';
import { appForUrl, askTab } from '../../src/popup/tab';

describe('appForUrl', () => {
  it('knows the two sites', () => {
    expect(appForUrl('https://wolt.com/de/deu/berlin')).toBe('wolt');
    expect(appForUrl('https://www.ubereats.com/de/store/x/abc')).toBe('uber');
    expect(appForUrl('https://example.com/')).toBeNull();
    expect(appForUrl('https://wolt.com.evil.example/')).toBeNull();
    expect(appForUrl('http://wolt.com/')).toBeNull();
    expect(appForUrl('chrome://extensions')).toBeNull();
    expect(appForUrl('not a url')).toBeNull();
    expect(appForUrl(undefined)).toBeNull();
  });
});

describe('askTab', () => {
  const wolt = async () => ({ id: 1, url: 'https://wolt.com/de/deu/berlin' });

  it('elsewhere without sending', async () => {
    const send = vi.fn();
    expect(await askTab('en', { activeTab: async () => ({ id: 1, url: 'https://example.com' }), send })).toEqual({ kind: 'elsewhere' });
    expect(send).not.toHaveBeenCalled();
  });

  it('passes the answer through and sends the language', async () => {
    const send = vi.fn(async () => ({ kind: 'browse', app: 'wolt' }));
    expect(await askTab('de', { activeTab: wolt, send })).toEqual({ kind: 'browse', app: 'wolt' });
    expect(send).toHaveBeenCalledWith(1, { type: 'panel-tab', lang: 'de' });
  });

  it('a rejected or empty answer means reload', async () => {
    const reload = { kind: 'reload', app: 'wolt' };
    expect(await askTab('en', { activeTab: wolt, send: async () => Promise.reject(new Error('no receiver')) })).toEqual(reload);
    expect(await askTab('en', { activeTab: wolt, send: async () => undefined })).toEqual(reload);
    expect(await askTab('en', { activeTab: wolt, send: async () => ({ kind: 'nonsense' }) })).toEqual(reload);
    expect(await askTab('en', { activeTab: wolt, send: () => { throw new Error('orphaned'); } })).toEqual(reload);
  });

  it('a site tab without an id means reload', async () => {
    const send = vi.fn();
    expect(await askTab('en', { activeTab: async () => ({ url: 'https://www.ubereats.com/de' }), send })).toEqual({ kind: 'reload', app: 'uber' });
    expect(send).not.toHaveBeenCalled();
  });

  it('no active tab is elsewhere', async () => {
    expect(await askTab('en', { activeTab: async () => undefined, send: vi.fn() })).toEqual({ kind: 'elsewhere' });
    expect(await askTab('en', { activeTab: async () => Promise.reject(new Error('x')), send: vi.fn() })).toEqual({ kind: 'elsewhere' });
  });
});
