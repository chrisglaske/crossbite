import { describe, expect, it } from 'vitest';
import { createBackoff } from '../../src/list/backoff';

describe('createBackoff', () => {
  it('is free until the first 429', () => {
    expect(createBackoff({ now: () => 0 }).blockedFor()).toBe(0);
  });

  it('blocks 60 s after the first 429, 120 s after the second, never above 10 min', () => {
    let t = 0;
    const b = createBackoff({ now: () => t });
    b.fail429();
    expect(b.blockedFor()).toBe(60_000);
    t = 30_000;
    expect(b.blockedFor()).toBe(30_000);
    t = 60_000;
    expect(b.blockedFor()).toBe(0);
    b.fail429();
    expect(b.blockedFor()).toBe(120_000);
    for (let i = 0; i < 10; i++) b.fail429();
    expect(b.blockedFor()).toBe(600_000);
  });

  it('ok() resets', () => {
    let t = 0;
    const b = createBackoff({ now: () => t });
    b.fail429();
    b.fail429();
    b.ok();
    expect(b.blockedFor()).toBe(0);
    b.fail429();
    expect(b.blockedFor()).toBe(60_000);
  });

  it('honours custom base and cap', () => {
    const b = createBackoff({ now: () => 0, baseMs: 1_000, maxMs: 3_000 });
    b.fail429();
    b.fail429();
    b.fail429();
    expect(b.blockedFor()).toBe(3_000);
  });
});
