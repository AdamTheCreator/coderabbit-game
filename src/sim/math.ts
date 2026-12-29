export const TAU = Math.PI * 2;

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Wraps an angle in radians into (-PI, PI]. */
export function wrapAngle(angle: number): number {
  let a = angle % TAU;
  if (a > Math.PI) a -= TAU;
  else if (a <= -Math.PI) a += TAU;
  return a;
}

/** Shortest signed rotation that takes `from` to `to`, in (-PI, PI]. */
export function angleDiff(from: number, to: number): number {
  return wrapAngle(to - from);
}

/** Moves `current` towards `target` by at most `maxDelta`, without overshooting. */
export function approach(current: number, target: number, maxDelta: number): number {
  if (current < target) return Math.min(current + maxDelta, target);
  return Math.max(current - maxDelta, target);
}

export function distanceSquared(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  return dx * dx + dy * dy;
}

/**
 * True when the segment (x0,y0)-(x1,y1) passes within `radius` of (cx,cy).
 * Used for fast projectiles so they cannot tunnel through a target in one tick.
 */
export function segmentHitsCircle(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  cx: number,
  cy: number,
  radius: number,
): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const lengthSquared = dx * dx + dy * dy;
  let t = 0;
  if (lengthSquared > 0) {
    t = clamp(((cx - x0) * dx + (cy - y0) * dy) / lengthSquared, 0, 1);
  }
  const px = x0 + dx * t;
  const py = y0 + dy * t;
  return distanceSquared(px, py, cx, cy) <= radius * radius;
}

/** Where and when two things moving in straight lines pass closest to each other. */
export interface ClosestApproach {
  /** Seconds until they are closest. 0 if they are already moving apart. */
  seconds: number;
  /** Where the other one is at that moment, relative to you. */
  x: number;
  y: number;
}

/**
 * Closest point of approach, assuming both keep flying straight.
 *
 * @param rx,ry where the other one is now, relative to you
 * @param vx,vy its velocity relative to yours
 */
export function closestApproach(rx: number, ry: number, vx: number, vy: number): ClosestApproach {
  const speedSquared = vx * vx + vy * vy;
  const seconds = speedSquared > 0 ? Math.max(-(rx * vx + ry * vy) / speedSquared, 0) : 0;
  return { seconds, x: rx + vx * seconds, y: ry + vy * seconds };
}

/**
 * Which side of your nose a relative position is on: positive is to the right
 * of someone flying on `heading`, negative to the left. The size is how far
 * off to that side it is.
 */
export function sideOf(heading: number, x: number, y: number): number {
  return y * Math.cos(heading) - x * Math.sin(heading);
}
