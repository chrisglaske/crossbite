import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

describe('toolbar panel wiring', () => {
  it('opens popup.html from the toolbar icon', () => expect(JSON.parse(read('manifest.json')).action.default_popup).toBe('popup.html'));
  it('adds no permissions', () => expect(JSON.parse(read('manifest.json')).permissions).toEqual(['storage', 'cookies']));
  it('builds and copies the popup', () => {
    const b = read('build.mjs');
    expect(b).toContain('src/popup/main.ts');
    expect(b).toContain("'popup.html'");
  });
  it('popup.html loads popup.js and supports both themes', () => {
    const p = read('popup.html');
    expect(p).toContain('src="popup.js"');
    expect(p).toContain('content="light dark"');
  });
  it('the worker no longer opens settings on an icon click', () => expect(read('src/background.ts')).not.toContain('action.onClicked'));
});
