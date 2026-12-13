// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountChip } from '../../src/list/chip';

const host = () => document.querySelector('[data-wuc="list-chip"]');
const button = () => host()!.shadowRoot!.querySelector('button')!;

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('mountChip', () => {
  it('renders the text, toggles aria-pressed on click, Enter and Space, and calls onToggle', () => {
    const onToggle = vi.fn();
    const chip = mountChip(document, { onToggle });
    chip.render('Better on Uber Eats (3)', "Fade restaurants that aren't better on Uber Eats", false, 'light');
    expect(button().textContent).toContain('Better on Uber Eats (3)');
    expect(button().title).toBe("Fade restaurants that aren't better on Uber Eats");
    expect(button().getAttribute('aria-pressed')).toBe('false');

    button().click();
    expect(onToggle).toHaveBeenLastCalledWith(true);
    expect(button().getAttribute('aria-pressed')).toBe('true');

    button().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(onToggle).toHaveBeenLastCalledWith(false);
    expect(button().getAttribute('aria-pressed')).toBe('false');

    button().dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(onToggle).toHaveBeenLastCalledWith(true);
    expect(onToggle).toHaveBeenCalledTimes(3);
  });

  it('render follows the caller state and theme, and one host is kept', () => {
    const chip = mountChip(document, { onToggle: () => {} });
    chip.render('Better on Wolt (1)', 't', true, 'dark');
    chip.render('Better on Wolt (2)', 't', true, 'dark');
    expect(document.querySelectorAll('[data-wuc="list-chip"]')).toHaveLength(1);
    expect(button().getAttribute('aria-pressed')).toBe('true');
    expect(button().textContent).toContain('Better on Wolt (2)');
    expect(host()!.getAttribute('data-theme')).toBe('dark');
  });

  it('sits first in the page (reachable without tabbing past every card) and announces its text politely', () => {
    document.body.innerHTML = '<main><a href="#">card</a></main>';
    const chip = mountChip(document, { onToggle: () => {} });
    chip.render('Better on Wolt (1)', 't', false, 'light');
    expect(document.body.firstElementChild).toBe(host());
    const status = host()!.shadowRoot!.querySelector('[role="status"]')!;
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Better on Wolt (1)');
    chip.render('Better on Wolt (2)', 't', false, 'light');
    expect(status.textContent).toBe('Better on Wolt (2)');
  });

  it('setScrolling hides the chip without moving it and lets clicks through, then shows it again', () => {
    const chip = mountChip(document, { onToggle: () => {} });
    chip.render('Better on Wolt (1)', 't', false, 'light');
    chip.setScrolling(true);
    expect(host()!.hasAttribute('data-scrolling')).toBe(true);
    expect((host() as HTMLElement).style.opacity).toBe('0');
    expect((host() as HTMLElement).style.pointerEvents).toBe('none');
    chip.setScrolling(false);
    expect(host()!.hasAttribute('data-scrolling')).toBe(false);
    expect((host() as HTMLElement).style.opacity).toBe('');
    expect((host() as HTMLElement).style.pointerEvents).toBe('');
  });

  it('the fade is a 150 ms opacity transition only when motion is welcome', () => {
    const chip = mountChip(document, { onToggle: () => {} });
    chip.render('x', 't', false, 'light');
    const css = host()!.shadowRoot!.querySelector('style')!.textContent!;
    expect(css).toMatch(/@media \(prefers-reduced-motion: no-preference\) \{[^@]*:host \{ transition: opacity \.15s/);
    // outside that media rule no opacity transition is set
    const outside = css.replace(/@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\}\s*\}/g, '');
    expect(outside).not.toContain('opacity .15s');
  });

  it('destroy removes the host', () => {
    const chip = mountChip(document, { onToggle: () => {} });
    chip.render('x', 'y', false, 'light');
    chip.destroy();
    expect(host()).toBeNull();
  });
});
