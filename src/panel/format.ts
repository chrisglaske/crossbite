import type { FeeRange } from '../fees';
import { money, type Lang } from './strings';

/** A fee range: one price when min = max, else "0–1,29 €" (de) / "€0–1.29" (en). */
export function rangeText(r: FeeRange, lang: Lang): string {
  if (r.minCents === r.maxCents) return money(r.minCents, lang);
  const bare = (cents: number) => (cents === 0 ? '0' : money(cents, lang).replace(/\s?€\s?/, ''));
  return lang === 'de' ? `${bare(r.minCents)}–${money(r.maxCents, lang)}` : `€${bare(r.minCents)}–${bare(r.maxCents)}`;
}
