export type Theme = 'dark' | 'light';

/** Dark vs light, from the page's own background (Wolt switches with the OS). */
export function themeOf(doc: Document): Theme {
  const bg = doc.defaultView?.getComputedStyle(doc.body).backgroundColor ?? '';
  const m = bg.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?/);
  if (!m) return 'light';
  if (m[4] !== undefined && Number(m[4]) === 0) return 'light';
  const [r, g, b] = [m[1], m[2], m[3]].map(Number);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128 ? 'dark' : 'light';
}

export const TOKENS: Record<Theme, string> = {
  dark: `--wuc-ink: #eef0f6;
--wuc-muted: #959cb1;
--wuc-rule: #2a2f3f;
--wuc-page: #0e1018;
--wuc-raised: #1e2230;
--wuc-faint: #5f6579;
--wuc-uber: #1fc46d;
--wuc-uber-ink: #1fc46d;
--wuc-uber-soft: rgba(31,196,109,.14);
--wuc-wolt: #22a6e8;
--wuc-wolt-ink: #8fd3f5;
--wuc-wolt-soft: rgba(34,166,232,.14);`,
  light: `--wuc-ink: #1c1f26;
--wuc-muted: #646b7c;
--wuc-rule: #e3e5ea;
--wuc-page: #f6f7f9;
--wuc-raised: #ffffff;
--wuc-faint: #9aa0ae;
--wuc-uber: #0a9a50;
--wuc-uber-ink: #0a7a3d;
--wuc-uber-soft: rgba(10,154,80,.10);
--wuc-wolt: #0a8fd1;
--wuc-wolt-ink: #0b6fa0;
--wuc-wolt-soft: rgba(10,143,209,.10);`,
};
