import { stepBandits } from './ai';
import {
  CRUISE_THROTTLE,
  DT,
  FIRST_WAVE_TICKS,
  PLAYER_AIRFRAME,
  PLAYER_GUN,
  PLAYER_MAX_HP,
  RAM_DAMAGE,
  RAM_DISTANCE,
} from './config';
import { stepFlight } from './flight';
import { distanceSquared } from './math';
import { createRng, nextRange } from './rng';
import type { Controls, SimEvent, World } from './types';
import { completeWave, stepWaves } from './waves';
import type { TickStart } from './weapons';
import { damageBandit, damagePlayer, stepBullets, stepGun } from './weapons';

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
      hp: PLAYER_MAX_HP,
      gunCooldown: 0,
    },
    bandits: [],
    bullets: [],
    nextId: 1,
    wave: 0,
    waveTicks: FIRST_WAVE_TICKS,
    score: 0,
    kills: 0,
  };
}

/** True once the player's jet has been destroyed. The world keeps running; the flight is over. */
export function isOver(world: World): boolean {
  return world.player.hp <= 0;
}

/** A bandit that touches the player is destroyed, and costs the player hull. */
function resolveRamming(world: World, events: SimEvent[]): void {
  const { player } = world;
  for (const bandit of world.bandits) {
    if (player.hp <= 0) return;
    if (bandit.hp <= 0) continue;
    if (distanceSquared(player.x, player.y, bandit.x, bandit.y) > RAM_DISTANCE ** 2) continue;
    damageBandit(world, bandit, bandit.hp, events);
    damagePlayer(world, RAM_DAMAGE, events);
  }
}

/** Removes destroyed bandits, and completes the wave if that was the last of them. */
function clearDestroyed(world: World, events: SimEvent[]): void {
  if (!world.bandits.some((bandit) => bandit.hp <= 0)) return;
  world.bandits = world.bandits.filter((bandit) => bandit.hp > 0);
  if (world.bandits.length === 0) {
    completeWave(world, events);
  }
}

/**
 * Advances the world by exactly one fixed step (DT seconds). Mutates `world`
 * and returns what happened, for the renderer and HUD.
 *
 * Deterministic: the result depends only on the world passed in and the
 * controls. No clocks, no Math.random, no browser APIs.
 *
 * The order below is part of the game's behaviour. Changing it, or the number
 * of random numbers drawn, changes every seeded replay.
 */
export function step(world: World, controls: Controls): SimEvent[] {
  const events: SimEvent[] = [];
  const { player } = world;

  // Hits are judged over the whole tick, so note how it began: which rounds
  // were already flying, and where every aircraft was before it moved.
  const start: TickStart = {
    rounds: world.bullets.length,
    player: { x: player.x, y: player.y },
    bandits: world.bandits.map(({ x, y }) => ({ x, y })),
  };

  if (player.hp > 0) {
    stepFlight(player, PLAYER_AIRFRAME, controls, DT);
    stepGun(world, player, 'player', PLAYER_GUN, controls.fire === true, events);
  }
  stepBandits(world, events);
  stepBullets(world, events, start);
  resolveRamming(world, events);
  clearDestroyed(world, events);
  stepWaves(world, events);

  world.tick += 1;
  return events;
}

/** Simulated time since the world was created, in seconds. */
export function elapsedSeconds(world: World): number {
  return world.tick * DT;
}

/** An independent deep copy. Works because a world is plain data. */
export function cloneWorld(world: World): World {
  return JSON.parse(JSON.stringify(world)) as World;
}
