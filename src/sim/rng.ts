/**
 * Seeded pseudo-random numbers for the simulation (mulberry32).
 *
 * The generator's whole state is one unsigned 32-bit integer stored on the
 * world, so a world can be copied, serialised and replayed exactly. Nothing
 * under src/sim may call Math.random.
 */
export interface Rng {
  state: number;
}

export function createRng(seed: number): Rng {
  return { state: seed >>> 0 };
}

/** Next float in [0, 1). Advances the generator. */
export function nextFloat(rng: Rng): number {
  rng.state = (rng.state + 0x6d2b79f5) >>> 0;
  let t = rng.state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Next float in [min, max). */
export function nextRange(rng: Rng, min: number, max: number): number {
  return min + (max - min) * nextFloat(rng);
}

/** Next integer in [minInclusive, maxExclusive). */
export function nextInt(rng: Rng, minInclusive: number, maxExclusive: number): number {
  return minInclusive + Math.floor(nextFloat(rng) * (maxExclusive - minInclusive));
}

/**
 * Turns any text (for example a `?seed=` URL parameter) into a 32-bit seed
 * using FNV-1a. Plain numbers given as text map to themselves.
 */
export function seedFromText(text: string): number {
  if (/^\d{1,10}$/.test(text)) {
    return Number(text) >>> 0;
  }
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}
