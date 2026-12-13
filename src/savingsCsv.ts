// The savings CSV, built in the page: page language, `;` and decimal comma for German, BOM + CRLF so spreadsheet apps
// open it right, and a guard so a restaurant name can never run as a formula.
import { APP_NAME } from './health/strings';
import { O } from './options/strings';
import type { Lang } from './panel/strings';
import type { SavedOrder } from './savings';

const pad = (n: number) => String(n).padStart(2, '0');
const localDate = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Text cell: a leading = + - @ or tab gets a ' so it stays text; quoted when it holds the separator, a quote or a line break. */
function text(v: string, sep: string): string {
  const safe = /^[=+\-@\t]/.test(v) ? `'${v}` : v;
  return safe.includes(sep) || /["\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Cents as a plain number with 2 decimals and an ASCII minus; `,` as decimal mark for German. */
function amount(cents: number, lang: Lang): string {
  const s = `${cents < 0 ? '-' : ''}${(Math.abs(cents) / 100).toFixed(2)}`;
  return lang === 'de' ? s.replace('.', ',') : s;
}

export function savingsCsv(orders: SavedOrder[], lang: Lang): string {
  const o = O[lang];
  const sep = lang === 'de' ? ';' : ',';
  const lines = [o.csvHead.map((h) => text(h, sep)).join(sep)];
  for (const r of [...orders].sort((a, b) => a.at - b.at)) {
    lines.push(
      [
        localDate(r.at),
        text(APP_NAME[r.app], sep),
        text(r.restaurant, sep),
        amount(r.paidCents, lang),
        amount(r.otherCents, lang),
        amount(r.savingCents, lang),
        text(r.basis === 'items' ? o.csvItems : o.csvWhole, sep),
        text(r.approx || !r.exact ? o.csvYes : o.csvNo, sep),
      ].join(sep),
    );
  }
  return `﻿${lines.join('\r\n')}\r\n`;
}

/** crossbite-savings-YYYY-MM-DD.csv, by local date. */
export const csvFileName = (now: number): string => `crossbite-savings-${localDate(now)}.csv`;
