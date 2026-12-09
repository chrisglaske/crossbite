/** Lowercase, drop ®™© and diacritics, unify counts ("9 Stück", "9er" → "9") and sizes ("0,4 l" → "0.4l"). */
export function normalizeName(name: string): string {
  return name
    .replace(/ß/g, 'ss')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[®™©'’`´]/g, '')
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/(\d+(?:\.\d+)?)\s*(ml|cl|l|g|kg)\b/g, '$1$2')
    .replace(/(\d+)\s*(?:stuck|stk\.?|pcs|pc|er)\b/g, '$1')
    .replace(/[^a-z0-9.]+/g, ' ')
    .replace(/(^|\s)\.+|\.+(\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const SIZE = /^\d+(\.\d+)?[a-z]*$/;
/** Same word, different spelling across the apps (checked on real menus; "sake" ≠ "salmon": Wolt lists both). */
const WORDS: Record<string, string> = { sosse: 'sauce', spezial: 'special', avo: 'avocado', schoko: 'choco' };

/**
 * Looser form for matching only (not for keys): volumes in ml, spellings unified, plurals dropped, words sorted.
 * Returns the size tokens and the words separately.
 */
function matchForm(name: string): { sizes: string; words: string[] } {
  const tokens = normalizeName(name)
    .replace(/(\d+(?:\.\d+)?)(l|cl)\b/g, (_, v: string, u: string) => `${Math.round(parseFloat(v) * (u === 'l' ? 1000 : 10))}ml`)
    .split(' ')
    .filter(Boolean);
  const sizes = tokens.filter((t) => SIZE.test(t)).sort().join(' ');
  const words = tokens
    .filter((t) => !SIZE.test(t))
    .map((t) => WORDS[t] ?? t.replace(/sosse$/, 'sauce'))
    .map((t) => (t.length > 4 && t.endsWith('s') ? t.slice(0, -1) : t));
  return { sizes, words };
}

function bigrams(s: string): Map<string, number> {
  const out = new Map<string, number>();
  for (let i = 0; i < s.length - 1; i++) {
    const g = s.slice(i, i + 2);
    out.set(g, (out.get(g) ?? 0) + 1);
  }
  return out;
}

function dice(a: string, b: string): number {
  const ga = bigrams(a);
  const gb = bigrams(b);
  let total = 0;
  let shared = 0;
  for (const c of ga.values()) total += c;
  for (const [g, c] of gb) {
    total += c;
    shared += Math.min(c, ga.get(g) ?? 0);
  }
  return total === 0 ? 0 : (2 * shared) / total;
}

/**
 * Sørensen–Dice on character bigrams of the matching forms, in written and in sorted word order (best of both).
 * 0 when both names state a size/count and they differ; a size on one side only doesn't count against a match.
 */
export function similarity(a: string, b: string): number {
  const fa = matchForm(a);
  const fb = matchForm(b);
  if (fa.sizes && fb.sizes && fa.sizes !== fb.sizes) return 0;
  const wa = fa.words.join(' ');
  const wb = fb.words.join(' ');
  if (wa === wb) return 1;
  const sorted = (w: string[]) => [...w].sort().join(' ');
  return Math.max(dice(wa, wb), dice(sorted(fa.words), sorted(fb.words)));
}
