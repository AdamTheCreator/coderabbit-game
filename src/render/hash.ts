/**
 * A stateless hash of two integer coordinates and a salt, as a float in [0, 1).
 *
 * The renderer uses it to scatter scenery (islands, clouds) that looks random
 * but is the same every frame. It is for looks only: gameplay randomness
 * always comes from the seeded generator in src/sim/rng.ts.
 */
export function hash2(ix: number, iy: number, salt: number): number {
  let h =
    Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iy | 0, 0x165667b1) ^ Math.imul(salt | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
