import { CRUISE_THROTTLE, DT, PLAYER_AIRFRAME } from './config';
import { stepFlight } from './flight';
import { createRng, nextRange } from './rng';
import type { Controls, World } from './types';

/** Builds a fresh world. The same seed always builds the same world. */
export function createWorld(seed: number): World {
  const rng = createRng(seed);
  const heading = nextRange(rng, -Math.PI, Math.PI);
  return {
    tick: 0,
    rng,
    player: {
      x: 0,
      y: 0,
      heading,
      speed: PLAYER_AIRFRAME.cornerSpeed,
      turnRate: 0,
      throttle: CRUISE_THROTTLE,
    },
  };
}

/**
 * Advances the world by exactly one fixed step (DT seconds). Mutates `world`.
 *
 * Deterministic: the result depends only on the world passed in and the
 * controls. No clocks, no Math.random, no browser APIs.
 */
export function step(world: World, controls: Controls): void {
  stepFlight(world.player, PLAYER_AIRFRAME, controls, DT);
  world.tick += 1;
}

/** Simulated time since the world was created, in seconds. */
export function elapsedSeconds(world: World): number {
  return world.tick * DT;
}

/** An independent deep copy. Works because a world is plain data. */
export function cloneWorld(world: World): World {
  return JSON.parse(JSON.stringify(world)) as World;
}
