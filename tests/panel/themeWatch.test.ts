// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { watchTheme } from '../../src/panel/themeWatch';

/** A matchMedia stand-in whose dark-mode query can be flipped by the test. */
function fakeMedia() {
  const listeners = new Set<() => void>();
  const mql = {
    matches: false,
    addEventListener: (_t: string, cb: () => void) => void listeners.add(cb),
    removeEventListener: (_t: string, cb: () => void) => void listeners.delete(cb),
  };
  return {
    win: { matchMedia: () => mql as unknown as MediaQueryList },
    flip() {
      mql.matches = !mql.matches;
      for (const cb of [...listeners]) cb();
    },
    listeners,
  };
}

/** MutationObserver callbacks run as microtasks; let them land before advancing the debounce. */
const settle = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

describe('watchTheme', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.documentElement.removeAttribute('class');
    document.body.removeAttribute('class');
  });
  afterEach(() => vi.useRealTimers());

  it('fires once after html class change (debounced)', async () => {
    const m = fakeMedia();
    const cb = vi.fn();
    const stop = watchTheme(document, m.win, cb, 150);
    document.documentElement.className = 'dark';
    await settle();
    document.documentElement.className = 'dark x';
    await settle();
    vi.advanceTimersByTime(149);
    expect(cb).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(cb).toHaveBeenCalledTimes(1);
    stop();
  });

  it('fires on body data-theme and style changes', async () => {
    const m = fakeMedia();
    const cb = vi.fn();
    const stop = watchTheme(document, m.win, cb, 150);
    document.body.setAttribute('data-theme', 'dark');
    await settle();
    vi.advanceTimersByTime(150);
    document.body.style.background = 'black';
    await settle();
    vi.advanceTimersByTime(150);
    expect(cb).toHaveBeenCalledTimes(2);
    stop();
  });

  it('fires on media change', () => {
    const m = fakeMedia();
    const cb = vi.fn();
    const stop = watchTheme(document, m.win, cb, 150);
    m.flip();
    vi.advanceTimersByTime(150);
    expect(cb).toHaveBeenCalledTimes(1);
    stop();
  });

  it('ignores attributes outside the filter', async () => {
    const m = fakeMedia();
    const cb = vi.fn();
    const stop = watchTheme(document, m.win, cb, 150);
    document.documentElement.setAttribute('lang', 'en');
    document.body.setAttribute('aria-busy', 'true');
    const child = document.createElement('div');
    document.body.append(child);
    child.className = 'dark';
    await settle();
    vi.advanceTimersByTime(500);
    expect(cb).not.toHaveBeenCalled();
    child.remove();
    document.body.removeAttribute('aria-busy');
    stop();
  });

  it('stop() disconnects', async () => {
    const m = fakeMedia();
    const cb = vi.fn();
    const stop = watchTheme(document, m.win, cb, 150);
    document.documentElement.className = 'dark';
    await settle();
    stop();
    vi.advanceTimersByTime(500);
    m.flip();
    document.body.className = 'dark';
    await settle();
    vi.advanceTimersByTime(500);
    expect(cb).not.toHaveBeenCalled();
    expect(m.listeners.size).toBe(0);
  });

  it('works without matchMedia', async () => {
    const cb = vi.fn();
    const stop = watchTheme(document, {} as Pick<Window, 'matchMedia'>, cb, 150);
    document.documentElement.className = 'dark';
    await settle();
    vi.advanceTimersByTime(150);
    expect(cb).toHaveBeenCalledTimes(1);
    stop();
  });
});
