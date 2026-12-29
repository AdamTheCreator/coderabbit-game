import {
  BANDIT_AI,
  BANDIT_AIRFRAME,
  BANDIT_HP,
  CRUISE_THROTTLE,
  MISSILE,
  PICKUP_LIFE_TICKS,
} from './config';
import type { Bandit, Controls, Missile, Pickup, World } from './types';
import { createWorld } from './world';

/*
 * Helpers for the simulation's tests. Kept beside the code so tests in every
 * file build worlds the same way.
 */

/** Hands off the stick, cruise power, trigger released. */
export const HANDS_OFF: Controls = { turn: 0, throttle: CRUISE_THROTTLE, fire: false };

/**
 * A world where no wave arrives by itself, so a test decides who is in the
 * sky. The player sits at the origin heading east (+x).
 */
export function emptySky(seed = 1): World {
  const world = createWorld(seed);
  world.waveTicks = Number.MAX_SAFE_INTEGER;
  world.player.heading = 0;
  return world;
}

/** A healthy bandit at the origin heading east, ready to attack and to fire. */
export function makeBandit(overrides: Partial<Bandit> = {}): Bandit {
  return {
    id: 1,
    x: 0,
    y: 0,
    heading: 0,
    speed: BANDIT_AIRFRAME.cornerSpeed,
    turnRate: 0,
    throttle: 1,
    hp: BANDIT_HP,
    gunCooldown: 0,
    mode: 'attack',
    modeTicks: 0,
    burstRounds: BANDIT_AI.burstRounds,
    burstPause: 0,
    ...overrides,
  };
}

/** A fresh repair pickup at the origin. */
export function makePickup(overrides: Partial<Pickup> = {}): Pickup {
  return { id: 100, x: 0, y: 0, kind: 'repair', ticksLeft: PICKUP_LIFE_TICKS, ...overrides };
}

/** A missile at the origin heading east, at top speed, with a full motor and nothing to chase. */
export function makeMissile(overrides: Partial<Missile> = {}): Missile {
  return {
    id: 200,
    x: 0,
    y: 0,
    heading: 0,
    speed: MISSILE.maxSpeed,
    ticksLeft: MISSILE.lifeTicks,
    targetId: 0,
    ...overrides,
  };
}
