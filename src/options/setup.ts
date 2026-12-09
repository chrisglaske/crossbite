// Setup checks and links for the welcome / settings page.
import type { Lang } from '../panel/strings';
import { uberLocFromCookie, type GetCookie } from '../ubereats/client';

export const UBER_URL = 'https://www.ubereats.com/';

/** Uber Eats sets this httpOnly cookie only while signed in. */
export const SIGNED_IN_COOKIE = 'sid';

/** Cookies whose changes can flip a checklist row. */
export const SETUP_COOKIES = ['uev2.loc', SIGNED_IN_COOKIE];

export interface SetupStatus {
  address: boolean;
  /** null: no reliable signal, so the row is not shown */
  signedIn: boolean | null;
}

export async function checkSetup(getCookie: GetCookie): Promise<SetupStatus> {
  const [loc, sid] = await Promise.all([getCookie('uev2.loc'), getCookie(SIGNED_IN_COOKIE)]);
  return { address: uberLocFromCookie(loc) !== null, signedIn: sid !== null };
}

/** Wolt search for a chain that is on both apps almost everywhere. */
export function tryUrl(lang: Lang): string {
  return `https://wolt.com/${lang}/search?q=McDonald%27s`;
}
