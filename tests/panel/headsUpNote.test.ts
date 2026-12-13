// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountHeadsUpNote } from '../../src/panel/headsUpNote';
import { TOKENS } from '../../src/panel/theme';

const view = { verdict: 'uber' as const, savingsCents: 340, exact: true, basis: 'all-in' as const, home: 'wolt' as const, awayUrl: 'https://www.ubereats.com/store/x/abc', approx: false };
const host = () => document.querySelector<HTMLElement>('[data-wuc="heads-up"]');

describe('mountHeadsUpNote', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  const text = (sel: string) => host()!.shadowRoot!.querySelector(sel)!.textContent;

  it('shows the title, the amount, the basis line, an Open link and a dismiss button in a shadow root', () => {
    mountHeadsUpNote(document, view, 'en', 'light', () => {});
    const root = host()!.shadowRoot!;
    expect(text('.title')).toBe('Uber Eats');
    expect(text('.amount')).toBe('€3.40 cheaper');
    expect(text('.basis')).toBe('Items, delivery & fees compared');
    const a = root.querySelector('a')!;
    expect(a.href).toBe(view.awayUrl);
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noopener');
    expect(a.getAttribute('aria-label')).toBe('Open on Uber Eats');
    expect(a.textContent).toBe('Open ↗');
    const btn = root.querySelector('button')!;
    expect(btn.getAttribute('type')).toBe('button');
    expect(btn.getAttribute('aria-label')).toBe('Dismiss');
    expect(btn.textContent).toBe('✕');
  });

  it('says "about" for an estimated saving, in German too', () => {
    mountHeadsUpNote(document, { ...view, savingsCents: 210, exact: false, approx: true }, 'en', 'light', () => {});
    expect(text('.amount')).toBe('about €2.10 cheaper');
    document.body.innerHTML = '';
    mountHeadsUpNote(document, { ...view, savingsCents: 210, exact: false, approx: true }, 'de', 'light', () => {});
    expect(text('.amount')).toBe('ca. 2,10 € günstiger');
    document.body.innerHTML = '';
    mountHeadsUpNote(document, { ...view, verdict: 'wolt', home: 'uber', savingsCents: 210, exact: false, approx: true }, 'en', 'light', () => {});
    expect(text('.amount')).toBe('about €2.10 cheaper');
  });

  it('names fees in the compared line', () => {
    mountHeadsUpNote(document, view, 'en', 'light', () => {});
    expect(text('.basis')).toBe('Items, delivery & fees compared');
  });

  it('says "About the same" for an estimated tie, in German too', () => {
    mountHeadsUpNote(document, { ...view, verdict: 'same', savingsCents: 0, exact: false, approx: true }, 'en', 'light', () => {});
    expect(text('.amount')).toBe('About the same');
    document.body.innerHTML = '';
    mountHeadsUpNote(document, { ...view, verdict: 'same', savingsCents: 0, exact: false, approx: true }, 'de', 'light', () => {});
    expect(text('.amount')).toBe('Etwa gleich');
  });

  it('says "at least" when the saving is not exact, in German too', () => {
    mountHeadsUpNote(document, { ...view, exact: false }, 'en', 'light', () => {});
    expect(text('.amount')).toBe('at least €3.40 cheaper');
    document.body.innerHTML = '';
    mountHeadsUpNote(document, { ...view, exact: false }, 'de', 'light', () => {});
    expect(text('.amount')).toBe('mindestens 3,40 € günstiger');
  });

  it('names the items-only basis, in both languages', () => {
    mountHeadsUpNote(document, { ...view, basis: 'items' }, 'en', 'light', () => {});
    expect(text('.basis')).toBe('Items only compared');
    document.body.innerHTML = '';
    mountHeadsUpNote(document, { ...view, basis: 'items' }, 'de', 'light', () => {});
    expect(text('.basis')).toBe('Nur Artikel verglichen');
  });

  it('is fully German in German', () => {
    mountHeadsUpNote(document, view, 'de', 'light', () => {});
    expect(text('.title')).toBe('Uber Eats');
    expect(text('.amount')).toBe('3,40 € günstiger');
    expect(text('.basis')).toBe('Artikel, Lieferung & Gebühren verglichen');
    const a = host()!.shadowRoot!.querySelector('a')!;
    expect(a.textContent).toBe('Öffnen ↗');
    expect(a.getAttribute('aria-label')).toBe('Bei Uber Eats öffnen');
  });

  it('uses the soft green strip inline, without border or shadow', () => {
    document.body.innerHTML = '<div id="pay"></div>';
    mountHeadsUpNote(document, view, 'en', 'light', () => {}, document.querySelector('#pay'));
    const css = host()!.shadowRoot!.querySelector('style')!.textContent!;
    expect(css).toContain('var(--wuc-uber-soft)');
    expect(css).not.toContain('box-shadow');
    expect(css).not.toContain('position: fixed');
  });

  it('the fixed fallback gets an opaque card background and a shadow', () => {
    mountHeadsUpNote(document, view, 'en', 'light', () => {});
    const css = host()!.shadowRoot!.querySelector('style')!.textContent!;
    expect(css).toContain('position: fixed');
    expect(css).toContain('top: 80px');
    expect(css).toContain('box-shadow');
    expect(css).toContain('var(--wuc-raised)');
  });

  it('is a polite live region for screen readers', () => {
    mountHeadsUpNote(document, view, 'en', 'light', () => {});
    const note = host()!.shadowRoot!.querySelector('.note')!;
    expect(note.getAttribute('role')).toBe('status');
    expect(note.getAttribute('aria-live')).toBe('polite');
  });

  it('dismiss calls back and removes the host', () => {
    const onDismiss = vi.fn();
    mountHeadsUpNote(document, view, 'en', 'light', onDismiss);
    host()!.shadowRoot!.querySelector('button')!.click();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(host()).toBeNull();
  });

  it('destroy removes the host', () => {
    const note = mountHeadsUpNote(document, view, 'en', 'light', () => {});
    note.destroy();
    expect(host()).toBeNull();
  });

  it('sits 80px from the top, just below Wolt\'s header bar', () => {
    mountHeadsUpNote(document, view, 'en', 'light', () => {});
    expect(host()!.shadowRoot!.querySelector('style')!.textContent).toContain('top: 80px');
  });

  it('with an anchor, sits inline right before it with no fixed positioning', () => {
    document.body.innerHTML = '<div id="card"><p>total</p><div id="pay"></div></div>';
    const anchor = document.querySelector('#pay')!;
    mountHeadsUpNote(document, view, 'en', 'light', () => {}, anchor);
    expect(anchor.previousElementSibling).toBe(host());
    const css = host()!.shadowRoot!.querySelector('style')!.textContent!;
    expect(css).not.toContain('position: fixed');
    expect(css).not.toContain('top: 80px');
    expect(css).not.toContain('translateX');
    expect(css).toContain('.note { margin: 16px 0 4px; }');
    expect(css).not.toMatch(/:host \{[^}]*margin/);
    expect(css).toContain('width: 100%');
  });

  it('without an anchor, falls back to the fixed position in the body', () => {
    mountHeadsUpNote(document, view, 'en', 'light', () => {}, null);
    expect(host()!.parentElement).toBe(document.body);
    expect(host()!.shadowRoot!.querySelector('style')!.textContent).toContain('position: fixed');
  });

  it.each(['light', 'dark'] as const)('applies the %s theme tokens', (theme) => {
    mountHeadsUpNote(document, view, 'en', theme, () => {});
    expect(host()!.shadowRoot!.querySelector('style')!.textContent).toContain(TOKENS[theme]);
  });

  describe('same and wolt variants', () => {
    const same = { ...view, verdict: 'same' as const, savingsCents: 0 };
    const wolt = { ...view, verdict: 'wolt' as const, savingsCents: 150 };

    it('same: texts in English for both bases', () => {
      mountHeadsUpNote(document, same, 'en', 'light', () => {});
      expect(text('.title')).toBe('Uber Eats');
      expect(text('.amount')).toBe('Same price');
      expect(text('.basis')).toBe('Good to order here · items, delivery & fees compared');
      document.body.innerHTML = '';
      mountHeadsUpNote(document, { ...same, basis: 'items' }, 'en', 'light', () => {});
      expect(text('.basis')).toBe('Good to order here · items only compared');
    });

    it('same: texts in German for both bases', () => {
      mountHeadsUpNote(document, same, 'de', 'light', () => {});
      expect(text('.title')).toBe('Uber Eats');
      expect(text('.amount')).toBe('Gleicher Preis');
      expect(text('.basis')).toBe('Hier gut bestellen · Artikel, Lieferung & Gebühren verglichen');
      document.body.innerHTML = '';
      mountHeadsUpNote(document, { ...same, basis: 'items' }, 'de', 'light', () => {});
      expect(text('.basis')).toBe('Hier gut bestellen · nur Artikel verglichen');
    });

    it('wolt: exact and "at least" amounts, never negative', () => {
      mountHeadsUpNote(document, wolt, 'en', 'light', () => {});
      expect(text('.title')).toBe('Wolt');
      expect(text('.amount')).toBe('€1.50 cheaper');
      expect(text('.basis')).toBe('Than Uber Eats · good to order here');
      document.body.innerHTML = '';
      mountHeadsUpNote(document, { ...wolt, exact: false }, 'en', 'light', () => {});
      expect(text('.amount')).toBe('at least €1.50 cheaper');
    });

    it('wolt: German', () => {
      mountHeadsUpNote(document, wolt, 'de', 'light', () => {});
      expect(text('.title')).toBe('Wolt');
      expect(text('.amount')).toBe('1,50 € günstiger');
      expect(text('.basis')).toBe('Als bei Uber Eats · hier gut bestellen');
      document.body.innerHTML = '';
      mountHeadsUpNote(document, { ...wolt, exact: false }, 'de', 'light', () => {});
      expect(text('.amount')).toBe('mindestens 1,50 € günstiger');
    });

    it.each([['same', same], ['wolt', wolt]] as const)('%s: no link, dismiss works, blue tokens', (_n, v) => {
      const onDismiss = vi.fn();
      mountHeadsUpNote(document, v, 'en', 'light', onDismiss);
      const root = host()!.shadowRoot!;
      expect(root.querySelector('a')).toBeNull();
      const css = root.querySelector('style')!.textContent!;
      expect(css).toContain('var(--wuc-wolt-soft)');
      expect(css).toContain('var(--wuc-wolt-ink)');
      root.querySelector('button')!.click();
      expect(onDismiss).toHaveBeenCalledTimes(1);
      expect(host()).toBeNull();
    });

    it('uber variant still uses the green tokens and has the link', () => {
      mountHeadsUpNote(document, view, 'en', 'light', () => {});
      const root = host()!.shadowRoot!;
      expect(root.querySelector('a')).not.toBeNull();
      expect(root.querySelector('style')!.textContent).not.toContain('var(--wuc-wolt-soft)');
    });

    it('keeps the inline spacing on .note for the blue variants', () => {
      document.body.innerHTML = '<div id="pay"></div>';
      mountHeadsUpNote(document, same, 'en', 'dark', () => {}, document.querySelector('#pay'));
      expect(host()!.shadowRoot!.querySelector('style')!.textContent).toContain('.note { margin: 16px 0 4px; }');
    });
  });
  describe('Uber Eats home', () => {
    const WOLT_URL = 'https://wolt.com/de/deu/berlin/restaurant/mcd';
    const base = { ...view, home: 'uber' as const, awayUrl: WOLT_URL };
    const woltCheaper = { ...base, verdict: 'wolt' as const, savingsCents: 240 };
    const uberCheaper = { ...base, verdict: 'uber' as const, savingsCents: 60 };
    const same = { ...base, verdict: 'same' as const, savingsCents: 0 };
    const css = () => host()!.shadowRoot!.querySelector('style')!.textContent!;

    it('Uber home, Wolt cheaper: blue strip with Open on Wolt', () => {
      const onDismiss = vi.fn();
      mountHeadsUpNote(document, woltCheaper, 'en', 'light', onDismiss);
      const root = host()!.shadowRoot!;
      expect(text('.title')).toBe('Wolt');
      expect(text('.amount')).toBe('€2.40 cheaper');
      expect(text('.basis')).toBe('Items, delivery & fees compared');
      const a = root.querySelector('a')!;
      expect(a.href).toBe(WOLT_URL);
      expect(a.textContent).toBe('Open on Wolt ↗');
      expect(a.getAttribute('target')).toBe('_blank');
      expect(a.getAttribute('rel')).toBe('noopener');
      expect(css()).toContain('var(--wuc-wolt-soft)');
      expect(css()).toContain('a { color: var(--wuc-wolt-ink)');
      root.querySelector('button')!.click();
      expect(onDismiss).toHaveBeenCalledTimes(1);
    });

    it('Uber home, Wolt cheaper: German, items-only and "at least"', () => {
      mountHeadsUpNote(document, { ...woltCheaper, exact: false, basis: 'items' }, 'de', 'light', () => {});
      expect(text('.amount')).toBe('mindestens 2,40 € günstiger');
      expect(text('.basis')).toBe('Nur Artikel verglichen');
      expect(text('a')).toBe('Bei Wolt öffnen ↗');
    });

    it('Uber home, Uber cheaper: green reassurance, no link', () => {
      mountHeadsUpNote(document, uberCheaper, 'en', 'light', () => {});
      expect(text('.title')).toBe('Uber Eats');
      expect(text('.amount')).toBe('€0.60 cheaper');
      expect(text('.basis')).toBe('Than Wolt · good to order here');
      expect(host()!.shadowRoot!.querySelector('a')).toBeNull();
      expect(css()).not.toContain('var(--wuc-wolt-soft)');
      expect(css()).toContain('var(--wuc-uber-soft)');
      document.body.innerHTML = '';
      mountHeadsUpNote(document, uberCheaper, 'de', 'light', () => {});
      expect(text('.amount')).toBe('0,60 € günstiger');
      expect(text('.basis')).toBe('Als bei Wolt · hier gut bestellen');
    });

    it('Uber home, same price: green, names Wolt, no link', () => {
      mountHeadsUpNote(document, same, 'de', 'light', () => {});
      expect(text('.title')).toBe('Wolt');
      expect(text('.amount')).toBe('Gleicher Preis');
      expect(text('.basis')).toBe('Hier gut bestellen · Artikel, Lieferung & Gebühren verglichen');
      expect(host()!.shadowRoot!.querySelector('a')).toBeNull();
      expect(css()).not.toContain('var(--wuc-wolt-soft)');
    });

    it('can sit right after its anchor', () => {
      document.body.innerHTML = '<div id="col"><button id="pay"></button></div>';
      const anchor = document.querySelector('#pay')!;
      mountHeadsUpNote(document, uberCheaper, 'en', 'light', () => {}, anchor, 'after');
      expect(anchor.nextElementSibling).toBe(host());
      expect(css()).not.toContain('position: fixed');
    });
  });
});
