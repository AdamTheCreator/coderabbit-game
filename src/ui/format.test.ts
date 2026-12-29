import { describe, expect, it } from 'vitest';
import { compassHeading } from './format';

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
