import type { CheckoutFees } from './feeMemory';

export type FeeLine = 'subtotal' | 'smallOrder' | 'service' | 'delivery' | 'other';

/**
 * What a checkout summary line is, from its label (English or German). Tips and discounts are checked first:
 * "Lieferpartner-Trinkgeld" is not a delivery fee, and "Rabatt auf Servicegebühr" is a promo, not the fee.
 */
export function classifyLine(label: string): FeeLine {
  const l = label.replace(/\s+/g, ' ').trim().toLowerCase();
  if (/\btip\b|trinkgeld/.test(l)) return 'other';
  if (/discount|rabatt|promo|gutschein|voucher|coupon|ermäßigung|nachlass/.test(l)) return 'other';
  if (/subtotal|zwischensumme/.test(l)) return 'subtotal';
  if (/small.?order|kleinbestell|mindestbestell/.test(l)) return 'smallOrder';
  if (/service|servicegeb/.test(l)) return 'service';
  if (/delivery|liefer/.test(l)) return 'delivery';
  return 'other';
}

const MONEY = /([-−]?)\s*(?:€\s*)?(\d+)(?:[.,](\d{1,2}))?(?:\s*€)?/g;

/** The last money amount in `text` in cents, sign kept ("€1.49" → 149, "-0,36 €" → −36); null without one. */
export function moneyCents(text: string): number | null {
  let last: RegExpExecArray | null = null;
  for (const m of text.matchAll(MONEY)) last = m;
  if (!last) return null;
  const fraction = last[3] ?? '';
  const cents = Number(last[2]) * 100 + (fraction.length === 1 ? Number(fraction) * 10 : Number(fraction || 0));
  return last[1] ? -cents : cents;
}

/**
 * The checkout's fees, or null unless the summary passes the self-check: exactly one positive subtotal line,
 * a service line, a delivery line (€0.00 counts; pickup has none), no positive unknown line (a tip, a new fee),
 * no negative service or small-order line (a promo on the fee would teach a fee that isn't the usual one)
 * and every line adding up to the total. Learning nothing is safer than learning a wrong rule.
 */
export function sumFees(lines: { kind: FeeLine; cents: number }[], totalCents: number, member: boolean | null): CheckoutFees | null {
  const of = (kind: FeeLine) => lines.filter((l) => l.kind === kind);
  const sum = (kind: FeeLine) => of(kind).reduce((n, l) => n + l.cents, 0);
  const subtotals = of('subtotal');
  if (subtotals.length !== 1 || subtotals[0]!.cents <= 0) return null;
  if (!of('service').length || !of('delivery').length) return null;
  if (lines.some((l) => (l.kind === 'service' || l.kind === 'smallOrder') && l.cents < 0)) return null;
  const fees: CheckoutFees = {
    subtotalCents: subtotals[0]!.cents,
    serviceCents: sum('service'),
    smallOrderCents: sum('smallOrder'),
    deliveryCents: sum('delivery'),
    otherCents: sum('other'),
    totalCents,
    member,
  };
  if (fees.otherCents > 0) return null;
  const added = fees.subtotalCents + fees.serviceCents + fees.smallOrderCents + fees.deliveryCents + fees.otherCents;
  return added === totalCents ? fees : null;
}
