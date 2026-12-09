import { ParseError } from './model';

export type Obj = Record<string, unknown>;

export const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Shape guards that throw ParseError("<source>: expected … at <path>"). */
export function guards(source: string) {
  const fail = (kind: string, what: string): never => {
    throw new ParseError(`${source}: expected ${kind} at ${what}`);
  };
  return {
    obj: (v: unknown, what: string): Obj => (isObj(v) ? v : fail('object', what)),
    arr: (v: unknown, what: string): unknown[] => (Array.isArray(v) ? v : fail('array', what)),
    str: (v: unknown, what: string): string => (typeof v === 'string' ? v : fail('string', what)),
    int: (v: unknown, what: string): number =>
      typeof v === 'number' && Number.isInteger(v) ? v : fail('integer', what),
    num: (v: unknown, what: string): number =>
      typeof v === 'number' && Number.isFinite(v) ? v : fail('number', what),
  };
}

/** "€1.29" / "1,29 €" / "0 € Liefergebühr" → cents of the first amount; null if none. */
export function priceTextToCents(text: string): number | null {
  const m = text.match(/(\d+)(?:[.,](\d{1,2}))?/);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? '0').padEnd(2, '0'));
}
