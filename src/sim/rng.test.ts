import { describe, expect, it } from 'vitest';
import { createRng, nextFloat, nextInt, nextRange, seedFromText } from './rng';

describe('rng', () => {
  it('gives the same sequence for the same seed', () => {
    const a = createRng(1234);
    const b = createRng(1234);
    for (let i = 0; i < 1000; i++) {
      expect(nextFloat(a)).toBe(nextFloat(b));
    }
    expect(a).toEqual(b);
  });

  it('gives different sequences for different seeds', () => {
    const a = createRng(1);
    const b = createRng(2);
    const sameCount = Array.from({ length: 100 }, () => nextFloat(a) === nextFloat(b)).filter(
      Boolean,
    ).length;
    expect(sameCount).toBe(0);
  });

  it('stays in [0, 1) and covers the range evenly', () => {
    const rng = createRng(99);
    const buckets = new Array<number>(10).fill(0);
    const samples = 20000;
    for (let i = 0; i < samples; i++) {
      const value = nextFloat(rng);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
      const bucket = Math.floor(value * 10);
      buckets[bucket] = (buckets[bucket] ?? 0) + 1;
    }
    for (const count of buckets) {
      // Each bucket expects 2000. Allow a generous 10% either way.
      expect(count).toBeGreaterThan(1800);
      expect(count).toBeLessThan(2200);
    }
  });

  it('keeps its state as an unsigned 32-bit integer', () => {
    const rng = createRng(-5);
    for (let i = 0; i < 1000; i++) {
      nextFloat(rng);
      expect(Number.isInteger(rng.state)).toBe(true);
      expect(rng.state).toBeGreaterThanOrEqual(0);
      expect(rng.state).toBeLessThanOrEqual(0xffffffff);
    }
  });

  it('resumes exactly from a copied state', () => {
    const original = createRng(7);
    for (let i = 0; i < 50; i++) nextFloat(original);
    const copy = { ...original };
    expect(nextFloat(copy)).toBe(nextFloat(original));
  });

  it('nextRange stays inside [min, max)', () => {
    const rng = createRng(3);
    for (let i = 0; i < 2000; i++) {
      const value = nextRange(rng, -5, 12.5);
      expect(value).toBeGreaterThanOrEqual(-5);
      expect(value).toBeLessThan(12.5);
    }
  });

  it('nextInt returns every integer in [min, max) and nothing else', () => {
    const rng = createRng(11);
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const value = nextInt(rng, 3, 8);
      expect(Number.isInteger(value)).toBe(true);
      seen.add(value);
    }
    expect([...seen].sort((a, b) => a - b)).toEqual([3, 4, 5, 6, 7]);
  });
});

describe('seedFromText', () => {
  it('maps plain numbers to themselves', () => {
    expect(seedFromText('0')).toBe(0);
    expect(seedFromText('42')).toBe(42);
    expect(seedFromText('4294967295')).toBe(4294967295);
  });

  it('wraps numbers that do not fit in 32 bits', () => {
    expect(seedFromText('4294967296')).toBe(0);
  });

  it('hashes other text to a stable unsigned 32-bit integer', () => {
    const seed = seedFromText('tally-ho');
    expect(seed).toBe(seedFromText('tally-ho'));
    expect(seed).not.toBe(seedFromText('tally-hp'));
    expect(Number.isInteger(seed)).toBe(true);
    expect(seed).toBeGreaterThanOrEqual(0);
    expect(seed).toBeLessThanOrEqual(0xffffffff);
  });

  it('accepts empty text', () => {
    expect(seedFromText('')).toBe(0x811c9dc5);
  });
});
