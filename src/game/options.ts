import { seedFromText } from '../sim/rng';

/** Highest allowed `?timescale=` value. */
export const MAX_TIME_SCALE = 16;

export interface GameOptions {
  /** Seed for the simulation's random numbers. */
  seed: number;
  /** True when the seed came from the URL, so every flight replays the same world. */
  seedFromUrl: boolean;
  /** Let the built-in pilot fly, and skip the title screen. For demos and automated tests. */
  autopilot: boolean;
  /** Simulation steps run per normal step. 1 is real time; higher fast-forwards. */
  timeScale: number;
}

function readFlag(params: URLSearchParams, name: string): boolean {
  const value = params.get(name);
  if (value === null) return false;
  return !['0', 'false', 'off', 'no'].includes(value.trim().toLowerCase());
}

function readTimeScale(params: URLSearchParams): number {
  const value = Number(params.get('timescale') ?? '1');
  if (!Number.isFinite(value)) return 1;
  return Math.min(Math.max(Math.round(value), 1), MAX_TIME_SCALE);
}

/**
 * Reads game options from a URL query string such as `?seed=42&autopilot=1`.
 *
 * - `seed`      any text; plain numbers are used as they are, other text is hashed
 * - `autopilot` the built-in pilot flies and the title screen is skipped
 * - `timescale` whole number from 1 to 16; fast-forwards the simulation
 */
export function parseOptions(search: string, fallbackSeed: number): GameOptions {
  const params = new URLSearchParams(search);
  const seedText = params.get('seed')?.trim() ?? '';
  const seedFromUrl = seedText !== '';
  return {
    seed: seedFromUrl ? seedFromText(seedText) : fallbackSeed >>> 0,
    seedFromUrl,
    autopilot: readFlag(params, 'autopilot'),
    timeScale: readTimeScale(params),
  };
}
