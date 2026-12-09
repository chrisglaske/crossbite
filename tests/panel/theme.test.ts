// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { TOKENS, themeOf } from '../../src/panel/theme';

beforeEach(() => {
  document.body.removeAttribute('style');
});

describe('themeOf', () => {
  it('is dark for a dark body background', () => {
    document.body.style.backgroundColor = 'rgb(10, 12, 23)';
    expect(themeOf(document)).toBe('dark');
  });
  it('is light for white, transparent or unset', () => {
    document.body.style.backgroundColor = 'rgb(255, 255, 255)';
    expect(themeOf(document)).toBe('light');
    document.body.style.backgroundColor = 'transparent';
    expect(themeOf(document)).toBe('light');
    document.body.removeAttribute('style');
    expect(themeOf(document)).toBe('light');
  });
});

describe('TOKENS', () => {
  it('defines every custom property for both themes', () => {
    for (const t of ['dark', 'light'] as const) {
      for (const v of ['ink', 'muted', 'rule', 'page', 'raised', 'faint', 'uber', 'uber-ink', 'uber-soft', 'wolt', 'wolt-ink', 'wolt-soft']) {
        expect(TOKENS[t]).toContain(`--wuc-${v}:`);
      }
      for (const v of ['paper', 'cheaper', 'pricier', 'accent']) expect(TOKENS[t]).not.toContain(`--wuc-${v}:`);
    }
  });
  it('has the order-widget tokens in both themes', () => {
    expect(TOKENS.dark).toContain('--wuc-uber: #1fc46d');
    expect(TOKENS.dark).toContain('--wuc-wolt-ink: #8fd3f5');
    expect(TOKENS.light).toContain('--wuc-uber: #0a9a50');
    expect(TOKENS.light).toContain('--wuc-wolt: #0a8fd1');
  });
  const hex = (css: string, name: string) => css.match(new RegExp(`--wuc-${name}:\\s*(#[0-9a-f]{6})`, 'i'))![1];
  const lum = (h: string) => {
    const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const ratio = (a: string, b: string) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  it('keeps tag text colours at 4.5:1 on raised in both themes', () => {
    for (const t of ['dark', 'light'] as const) {
      const raised = hex(TOKENS[t], 'raised');
      for (const v of ['uber-ink', 'wolt-ink', 'ink', 'muted']) {
        expect(ratio(hex(TOKENS[t], v), raised), `${t} ${v}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
