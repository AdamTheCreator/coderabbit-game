import { describe, expect, it } from 'vitest';
import { TICK_RATE } from '../sim/config';
import { compassHeading, secondsLeft } from './format';

describe('compassHeading', () => {
  it('maps the four compass points', () => {
    expect(compassHeading(-Math.PI / 2)).toBe('000'); // up the screen
    expect(compassHeading(0)).toBe('090'); // right
    expect(compassHeading(Math.PI / 2)).toBe('180'); // down
    expect(compassHeading(Math.PI)).toBe('270'); // left
  });

  it('pads to three digits', () => {
    expect(compassHeading(-Math.PI / 2 + (5 * Math.PI) / 180)).toBe('005');
    expect(compassHeading(-Math.PI / 2 + (45 * Math.PI) / 180)).toBe('045');
  });

  it('wraps instead of showing 360 or negative numbers', () => {
    expect(compassHeading(-Math.PI / 2 - 0.001)).toBe('000');
    expect(compassHeading(-Math.PI / 2 - (1 * Math.PI) / 180)).toBe('359');
    expect(compassHeading(-Math.PI)).toBe('270');
    expect(compassHeading(7 * Math.PI)).toBe('270');
  });

  it('always returns three digits from 000 to 359', () => {
    for (let heading = -10; heading <= 10; heading += 0.013) {
      const text = compassHeading(heading);
      expect(text).toMatch(/^\d{3}$/);
      expect(Number(text)).toBeLessThan(360);
    }
  });
});

describe('secondsLeft', () => {
  it('counts whole seconds, rounded up', () => {
    expect(secondsLeft(12 * TICK_RATE)).toBe('12');
    expect(secondsLeft(11 * TICK_RATE + 1)).toBe('12');
    expect(secondsLeft(11 * TICK_RATE)).toBe('11');
    expect(secondsLeft(TICK_RATE)).toBe('1');
  });

  it('reads 1 down to the last tick, and 0 only when nothing is left', () => {
    expect(secondsLeft(1)).toBe('1');
    expect(secondsLeft(0)).toBe('0');
    expect(secondsLeft(-5)).toBe('0');
  });
});
