// How the panel words a starred restaurant's last-seen deals and when they were seen.
import { moneyShort, type Lang } from '../panel/strings';
import type { SideDeal } from '../stars';
import { P } from './strings';

const DAY_MS = 86_400_000;

/** A percent number in the language's style (12.5 / 12,5). */
const percent = (p: number, lang: Lang) => (lang === 'de' ? String(p).replace('.', ',') : String(p));

function cartText(cart: NonNullable<SideDeal['cart']>, lang: Lang): string | null {
  const t = P[lang];
  const min = cart.minTotalCents > 0 ? moneyShort(cart.minTotalCents, lang) : null;
  if (cart.percent != null) {
    const p = percent(cart.percent, lang);
    return min ? t.percentFrom(p, min) : t.percentOrder(p);
  }
  if (cart.amountOffCents != null) {
    const amount = moneyShort(cart.amountOffCents, lang);
    return min ? t.amountFrom(amount, min) : t.amountOrder(amount);
  }
  return null;
}

/** One side's deal line: the cart deal (plus item deals), else item deals, else free delivery, else "No deals". */
export function dealText(d: SideDeal, lang: Lang): { text: string; any: boolean } {
  const t = P[lang];
  const cart = d.cart ? cartText(d.cart, lang) : null;
  if (cart) return { text: d.itemDeals > 0 ? `${cart} + ${t.itemDeals(d.itemDeals)}` : cart, any: true };
  if (d.itemDeals > 0) return { text: t.itemDeals(d.itemDeals), any: true };
  if (d.freeDelivery) return { text: t.freeDelivery, any: true };
  return { text: t.noDeals, any: false };
}

/** Whole 24-hour periods since the deals were seen; a time in the future counts as today. */
export function seenText(agoMs: number, lang: Lang): string {
  const t = P[lang];
  const days = Math.max(0, Math.floor(agoMs / DAY_MS));
  return days === 0 ? t.seenToday : days === 1 ? t.seenYesterday : t.seenDays(days);
}
