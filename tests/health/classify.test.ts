import { describe, expect, it } from 'vitest';
import { classifyError, failureForCode, HealthTimeout } from '../../src/health/classify';
import { HttpError, ParseError } from '../../src/model';
import { WoltBusy } from '../../src/wolt/client';

describe('classifyError', () => {
  it('classifies parser, rate-limit, http, network, timeout, reload and unknown errors', () => {
    const pe = new ParseError('Wolt: expected array at assortment.items');
    pe.endpoint = 'wolt venue';
    expect(classifyError(pe)).toEqual({ cls: 'data-changed', endpoint: 'wolt venue' });
    expect(classifyError(new ParseError('x'))).toEqual({ cls: 'data-changed' });
    expect(classifyError(new WoltBusy())).toEqual({ cls: 'rate-limited', endpoint: 'wolt restaurants', status: 429 });
    expect(classifyError(new HttpError('uber getStoreV1', 403, 'x'))).toEqual({ cls: 'http', endpoint: 'uber getStoreV1', status: 403 });
    expect(classifyError(new HttpError('uber getStoreV1', 429, 'x'))).toEqual({ cls: 'rate-limited', endpoint: 'uber getStoreV1', status: 429 });
    expect(classifyError(new TypeError('Failed to fetch'))).toEqual({ cls: 'network' });
    expect(classifyError(new TypeError('NetworkError when attempting to fetch resource.'))).toEqual({ cls: 'network' });
    expect(classifyError(new TypeError('Load failed'))).toEqual({ cls: 'network' });
    expect(classifyError(new TypeError("Cannot read properties of undefined (reading 'x')"))).toEqual({ cls: 'unknown' });
    expect(classifyError(new SyntaxError('Unexpected token < in JSON'))).toEqual({ cls: 'data-changed' });
    expect(classifyError(new HealthTimeout())).toEqual({ cls: 'timeout' });
    expect(classifyError(new Error('Extension context invalidated.'))).toEqual({ cls: 'reload' });
    expect(classifyError(new Error('Something else'))).toEqual({ cls: 'unknown' });
    expect(classifyError('boom')).toEqual({ cls: 'unknown' });
    expect(classifyError(null)).toEqual({ cls: 'unknown' });
  });

  it('drops an endpoint that is not in the list and a status that is not an HTTP status', () => {
    expect(classifyError(new HttpError('wolt https://x/Hauptstr' as never, 500, 'x'))).toEqual({ cls: 'http', status: 500 });
    expect(classifyError(new HttpError('uber getStoreV1', 42.5, 'x'))).toEqual({ cls: 'http', endpoint: 'uber getStoreV1' });
    const pe = new ParseError('x');
    pe.endpoint = 'Falafel Baba' as never;
    expect(classifyError(pe)).toEqual({ cls: 'data-changed' });
  });
});

describe('failureForCode', () => {
  it('maps content-side codes', () => {
    expect(['update', 'busy', 'reload', 'no-answer', undefined].map((c) => failureForCode(c as never).cls)).toEqual([
      'data-changed',
      'rate-limited',
      'reload',
      'no-answer',
      'unknown',
    ]);
  });
});
