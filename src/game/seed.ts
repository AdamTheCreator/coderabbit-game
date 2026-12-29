/**
 * A fresh 32-bit seed for a new flight. This is the one place randomness
 * enters the game from outside; the simulation itself only ever uses the
 * seeded generator in src/sim/rng.ts.
 */
export function randomSeed(): number {
  const buffer = new Uint32Array(1);
  crypto.getRandomValues(buffer);
  return buffer[0] ?? 0;
}
