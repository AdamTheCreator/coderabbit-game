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
