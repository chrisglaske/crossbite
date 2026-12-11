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

  it('shows the text, an Uber Eats link and a dismiss button in a shadow root', () => {
    mountHeadsUpNote(document, view, 'en', 'light', () => {});
    const root = host()!.shadowRoot!;
    expect(root.textContent).toContain('€3.40 cheaper on Uber Eats');
    const a = root.querySelector('a')!;
    expect(a.href).toBe(view.uberUrl);
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noopener');
    const btn = root.querySelector('button')!;
    expect(btn.getAttribute('type')).toBe('button');
    expect(btn.getAttribute('aria-label')).toBe('Dismiss');
    expect(btn.textContent).toBe('✕');
  });

  it('says "At least" when the saving is not exact, in German too', () => {
    mountHeadsUpNote(document, { ...view, exact: false }, 'de', 'light', () => {});
    expect(host()!.shadowRoot!.textContent).toContain('Mindestens 3,40 € günstiger bei Uber Eats');
  });

  it('uses the widget wording for an items-only saving, in both languages', () => {
    mountHeadsUpNote(document, { ...view, basis: 'items' }, 'en', 'light', () => {});
    expect(host()!.shadowRoot!.textContent).toContain('Items €3.40 cheaper on Uber Eats');
    document.body.innerHTML = '';
    mountHeadsUpNote(document, { ...view, basis: 'items' }, 'de', 'light', () => {});
    expect(host()!.shadowRoot!.textContent).toContain('Artikel 3,40 € günstiger bei Uber Eats');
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

  it.each(['light', 'dark'] as const)('applies the %s theme tokens', (theme) => {
    mountHeadsUpNote(document, view, 'en', theme, () => {});
    expect(host()!.shadowRoot!.querySelector('style')!.textContent).toContain(TOKENS[theme]);
  });
});
