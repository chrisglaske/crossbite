import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checkSetup, tryUrl, UBER_URL } from '../../src/options/setup';
import { uberLocFromCookie } from '../../src/ubereats/client';

const locCookie = encodeURIComponent(readFileSync(resolve(process.cwd(), 'tests/fixtures/ubereats/location-cookie.json'), 'utf8'));
const jar = (cookies: Record<string, string>) => async (name: string) => cookies[name] ?? null;

describe('uberLocFromCookie', () => {
  it('reads a location from the encoded cookie and null on anything else', () => {
    expect(uberLocFromCookie(locCookie)).toEqual({ lat: 52.4635, lon: 13.3265, address: 'Schloßstraße 1, 12163 Berlin, Deutschland' });
    expect(uberLocFromCookie(null)).toBeNull();
    expect(uberLocFromCookie('%7Bbad')).toBeNull();
    expect(uberLocFromCookie(encodeURIComponent('{"address":{}}'))).toBeNull();
  });
});

describe('checkSetup', () => {
  it('has no address without the cookie', async () => {
    expect((await checkSetup(jar({}))).address).toBe(false);
  });

  it('has no address for a broken cookie', async () => {
    expect((await checkSetup(jar({ 'uev2.loc': '%7Bbad' }))).address).toBe(false);
  });

  it('has an address for a valid uev2.loc cookie', async () => {
    expect((await checkSetup(jar({ 'uev2.loc': locCookie }))).address).toBe(true);
  });

  it('has no address when the cookie has no coordinates', async () => {
    expect((await checkSetup(jar({ 'uev2.loc': encodeURIComponent('{"address":{"title":"x"}}') }))).address).toBe(false);
  });

  it('is signed in only with the sid cookie', async () => {
    expect((await checkSetup(jar({}))).signedIn).toBe(false);
    expect((await checkSetup(jar({ sid: 'abc' }))).signedIn).toBe(true);
  });
});

describe('links', () => {
  it('searches Wolt in the given language', () => {
    expect(tryUrl('de')).toBe('https://wolt.com/de/search?q=McDonald%27s');
    expect(tryUrl('en')).toBe('https://wolt.com/en/search?q=McDonald%27s');
  });

  it('opens the Uber Eats home page', () => {
    expect(UBER_URL).toBe('https://www.ubereats.com/');
  });
});
