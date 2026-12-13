// Order tracking pages, recognised from the URL alone (route patterns from each app's own route table).
// The page itself is never read: only the order id in its path, to count an order once.

const WOLT_TRACKING =
  /^(?:\/[^/]+)?\/[a-z]{2}(?:-[a-z]{2,4})?\/me\/(?:order-tracking|order-tracking-v2|unified-order-tracking)\/([A-Za-z0-9_-]{6,64})\/?$/i;
const UBER_TRACKING =
  /^(?:\/[^/]+)?\/orders\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i;

function trackingId(url: string, host: string, pattern: RegExp): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' || parsed.hostname !== host) return null;
  return pattern.exec(parsed.pathname)?.[1] ?? null;
}

/** Wolt's order tracking page → its order id, else null. */
export function woltOrderId(url: string): string | null {
  return trackingId(url, 'wolt.com', WOLT_TRACKING);
}

/** Uber Eats' order tracking page → its order uuid (lower case), else null. */
export function uberOrderId(url: string): string | null {
  return trackingId(url, 'www.ubereats.com', UBER_TRACKING)?.toLowerCase() ?? null;
}
