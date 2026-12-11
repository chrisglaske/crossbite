// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountHeadsUpNote } from '../../src/panel/headsUpNote';
import { TOKENS } from '../../src/panel/theme';

const view = { savingsCents: 340, exact: true, basis: 'all-in' as const, uberUrl: 'https://www.ubereats.com/store/x/abc' };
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
    expect(text('.basis')).toBe('Items & delivery compared');
    const a = root.querySelector('a')!;
    expect(a.href).toBe(view.uberUrl);
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noopener');
    expect(a.getAttribute('aria-label')).toBe('Open on Uber Eats');
    expect(a.textContent).toBe('Open ↗');
    const btn = root.querySelector('button')!;
    expect(btn.getAttribute('type')).toBe('button');
    expect(btn.getAttribute('aria-label')).toBe('Dismiss');
    expect(btn.textContent).toBe('✕');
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
    expect(text('.basis')).toBe('Artikel & Lieferung verglichen');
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
});
