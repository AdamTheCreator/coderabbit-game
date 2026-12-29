import { describe, expect, it } from 'vitest';
import { MAX_TIME_SCALE, parseOptions } from './options';

describe('parseOptions', () => {
  it('uses the fallback seed when the URL has none', () => {
    const options = parseOptions('', 987);
    expect(options).toEqual({ seed: 987, seedFromUrl: false, autopilot: false, timeScale: 1 });
  });

  it('treats an empty seed as no seed', () => {
    expect(parseOptions('?seed=', 5)).toMatchObject({ seed: 5, seedFromUrl: false });
    expect(parseOptions('?seed=%20', 5)).toMatchObject({ seed: 5, seedFromUrl: false });
  });

  it('reads a numeric seed as it is', () => {
    expect(parseOptions('?seed=42', 1)).toMatchObject({ seed: 42, seedFromUrl: true });
  });

  it('hashes a text seed to the same number every time', () => {
    const a = parseOptions('?seed=bandit', 1);
    const b = parseOptions('?seed=bandit', 2);
    expect(a.seedFromUrl).toBe(true);
    expect(a.seed).toBe(b.seed);
    expect(Number.isInteger(a.seed)).toBe(true);
  });

  it('keeps the fallback seed inside 32 bits', () => {
    expect(parseOptions('', -1).seed).toBe(0xffffffff);
  });

  it('reads the autopilot flag', () => {
    expect(parseOptions('?autopilot=1', 0).autopilot).toBe(true);
    expect(parseOptions('?autopilot', 0).autopilot).toBe(true);
    expect(parseOptions('?autopilot=true', 0).autopilot).toBe(true);
    expect(parseOptions('?autopilot=0', 0).autopilot).toBe(false);
    expect(parseOptions('?autopilot=false', 0).autopilot).toBe(false);
    expect(parseOptions('?seed=1', 0).autopilot).toBe(false);
  });

  it('clamps the time scale to a whole number in range', () => {
    expect(parseOptions('?timescale=4', 0).timeScale).toBe(4);
    expect(parseOptions('?timescale=2.6', 0).timeScale).toBe(3);
    expect(parseOptions('?timescale=0', 0).timeScale).toBe(1);
    expect(parseOptions('?timescale=-3', 0).timeScale).toBe(1);
    expect(parseOptions('?timescale=999', 0).timeScale).toBe(MAX_TIME_SCALE);
    expect(parseOptions('?timescale=fast', 0).timeScale).toBe(1);
  });

  it('reads several options together', () => {
    expect(parseOptions('?seed=7&autopilot=1&timescale=8', 0)).toEqual({
      seed: 7,
      seedFromUrl: true,
      autopilot: true,
      timeScale: 8,
    });
  });
});
