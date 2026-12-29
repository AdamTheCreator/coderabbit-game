import { describe, expect, it } from 'vitest';
import {
  TAU,
  angleDiff,
  approach,
  clamp,
  distanceSquared,
  lerp,
  segmentHitsCircle,
  wrapAngle,
} from './math';

describe('clamp', () => {
  it('limits a value to the range', () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-1, 0, 10)).toBe(0);
    expect(clamp(11, 0, 10)).toBe(10);
  });
});

describe('lerp', () => {
  it('blends between two values', () => {
    expect(lerp(10, 20, 0)).toBe(10);
    expect(lerp(10, 20, 1)).toBe(20);
    expect(lerp(10, 20, 0.25)).toBe(12.5);
  });
});

describe('wrapAngle', () => {
  it('leaves angles inside (-PI, PI] alone', () => {
    expect(wrapAngle(0)).toBe(0);
    expect(wrapAngle(1)).toBe(1);
    expect(wrapAngle(-1)).toBe(-1);
    expect(wrapAngle(Math.PI)).toBe(Math.PI);
  });

  it('wraps angles outside the range', () => {
    expect(wrapAngle(Math.PI + 0.5)).toBeCloseTo(-Math.PI + 0.5, 12);
    expect(wrapAngle(-Math.PI - 0.5)).toBeCloseTo(Math.PI - 0.5, 12);
    expect(wrapAngle(5 * TAU + 0.25)).toBeCloseTo(0.25, 9);
    expect(wrapAngle(-5 * TAU - 0.25)).toBeCloseTo(-0.25, 9);
  });

  it('always lands in (-PI, PI]', () => {
    for (let angle = -40; angle <= 40; angle += 0.37) {
      const wrapped = wrapAngle(angle);
      expect(wrapped).toBeGreaterThan(-Math.PI);
      expect(wrapped).toBeLessThanOrEqual(Math.PI);
      // Wrapping never changes the direction the angle points in.
      expect(Math.cos(wrapped)).toBeCloseTo(Math.cos(angle), 9);
      expect(Math.sin(wrapped)).toBeCloseTo(Math.sin(angle), 9);
    }
  });
});

describe('angleDiff', () => {
  it('takes the short way round', () => {
    expect(angleDiff(0, 1)).toBeCloseTo(1, 12);
    expect(angleDiff(1, 0)).toBeCloseTo(-1, 12);
    // From just short of PI to just past -PI is a small step clockwise.
    expect(angleDiff(Math.PI - 0.1, -Math.PI + 0.1)).toBeCloseTo(0.2, 12);
    expect(angleDiff(-Math.PI + 0.1, Math.PI - 0.1)).toBeCloseTo(-0.2, 12);
  });
});

describe('approach', () => {
  it('moves towards the target without overshooting', () => {
    expect(approach(0, 10, 3)).toBe(3);
    expect(approach(9, 10, 3)).toBe(10);
    expect(approach(0, -10, 3)).toBe(-3);
    expect(approach(-9, -10, 3)).toBe(-10);
    expect(approach(4, 4, 3)).toBe(4);
  });
});

describe('distanceSquared', () => {
  it('measures the squared distance between two points', () => {
    expect(distanceSquared(0, 0, 3, 4)).toBe(25);
    expect(distanceSquared(-1, -1, -1, -1)).toBe(0);
  });
});

describe('segmentHitsCircle', () => {
  it('hits when the segment passes through the circle', () => {
    expect(segmentHitsCircle(-10, 0, 10, 0, 0, 0, 1)).toBe(true);
  });

  it('hits when the segment starts or ends inside the circle', () => {
    expect(segmentHitsCircle(0, 0, 10, 0, 0.5, 0, 1)).toBe(true);
    expect(segmentHitsCircle(-10, 0, -0.5, 0, 0, 0, 1)).toBe(true);
  });

  it('misses when the closest approach is outside the radius', () => {
    expect(segmentHitsCircle(-10, 2, 10, 2, 0, 0, 1)).toBe(false);
  });

  it('misses when the circle is beyond the end of the segment', () => {
    expect(segmentHitsCircle(-10, 0, -5, 0, 0, 0, 1)).toBe(false);
    expect(segmentHitsCircle(5, 0, 10, 0, 0, 0, 1)).toBe(false);
  });

  it('treats a zero-length segment as a point', () => {
    expect(segmentHitsCircle(0.5, 0.5, 0.5, 0.5, 0, 0, 1)).toBe(true);
    expect(segmentHitsCircle(2, 2, 2, 2, 0, 0, 1)).toBe(false);
  });

  it('catches a fast projectile that would jump over the target in one step', () => {
    // A 950 u/s round moves about 15.8 u per tick; this target is 4 u wide
    // and sits between the start and end points.
    expect(segmentHitsCircle(0, 0, 15.8, 0, 8, 1, 2)).toBe(true);
  });
});
