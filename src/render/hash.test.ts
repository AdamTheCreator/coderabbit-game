import { describe, expect, it } from 'vitest';
import { hash2 } from './hash';

describe('hash2', () => {
  it('returns the same value for the same inputs', () => {
    expect(hash2(3, -7, 11)).toBe(hash2(3, -7, 11));
  });

  it('stays in [0, 1)', () => {
    for (let x = -40; x <= 40; x++) {
      for (let y = -40; y <= 40; y++) {
        const value = hash2(x, y, 5);
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThan(1);
      }
    }
  });

  it('changes with each coordinate and with the salt', () => {
    const base = hash2(10, 20, 1);
    expect(hash2(11, 20, 1)).not.toBe(base);
    expect(hash2(10, 21, 1)).not.toBe(base);
    expect(hash2(10, 20, 2)).not.toBe(base);
  });

  it('spreads neighbouring cells evenly enough for scenery', () => {
    let below = 0;
    let total = 0;
    for (let x = -50; x < 50; x++) {
      for (let y = -50; y < 50; y++) {
        total += 1;
        if (hash2(x, y, 9) < 0.3) below += 1;
      }
    }
    // 30% of cells should fall under 0.3. Allow a few points either way.
    expect(below / total).toBeGreaterThan(0.27);
    expect(below / total).toBeLessThan(0.33);
  });
});
