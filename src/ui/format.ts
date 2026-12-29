import { TICK_RATE } from '../sim/config';

/**
 * Compass heading as three digits: "000" is north (up the screen), "090" is
 * east (right), "180" is south, "270" is west.
 *
 * The simulation measures heading in radians from east, clockwise on screen.
 */
export function compassHeading(headingRadians: number): string {
  const degrees = Math.round((headingRadians * 180) / Math.PI + 90);
  return String(((degrees % 360) + 360) % 360).padStart(3, '0');
}

/**
 * Whole seconds left of something that has `ticksLeft` simulation ticks to
 * run, rounded up, so it reads "1" until the moment it ends and never "0".
 */
export function secondsLeft(ticksLeft: number): string {
  return String(Math.max(Math.ceil(ticksLeft / TICK_RATE), 0));
}
