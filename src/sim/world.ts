import { stepBandits } from './ai';
import { noBoosts, playerAirframe, playerGun, stepBoosts } from './boosts';
import {
  CRUISE_THROTTLE,
  DT,
  FIRST_WAVE_TICKS,
  MISSILE_LOADOUT,
  PLAYER_AIRFRAME,
  PLAYER_MAX_HP,
  RAM_DAMAGE,
  RAM_DISTANCE,
} from './config';
import { stepFlight } from './flight';
import { distanceSquared } from './math';
import { stepLauncher, stepMissiles } from './missiles';
import { dropPickup, stepPickups } from './pickups';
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
      maxHp: PLAYER_MAX_HP,
      shield: 0,
      boosts: noBoosts(),
      missiles: MISSILE_LOADOUT,
      launchHeld: false,
    },
    bandits: [],
    bullets: [],
    missiles: [],
    pickups: [],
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

/**
 * Removes destroyed bandits. If that was the last of them, the wave is
 * complete. Each bandit may leave a pickup where it went down, and the last
 * one of a wave always does.
 */
function clearDestroyed(world: World, events: SimEvent[]): void {
  const destroyed = world.bandits.filter((bandit) => bandit.hp <= 0);
  if (destroyed.length === 0) return;
  world.bandits = world.bandits.filter((bandit) => bandit.hp > 0);
  const waveCleared = world.bandits.length === 0;

  // The wave's repair comes first, so that what is left behind suits the jet as it then is.
  if (waveCleared) {
    completeWave(world, events);
  }
  destroyed.forEach((bandit, index) => {
    const certain = waveCleared && index === destroyed.length - 1;
    dropPickup(world, bandit.x, bandit.y, certain, events);
  });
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
  // and missiles were already flying, and where every aircraft was before it moved.
  const start: TickStart = {
    rounds: world.bullets.length,
    missiles: world.missiles.length,
    player: { x: player.x, y: player.y },
    bandits: world.bandits.map(({ x, y }) => ({ x, y })),
  };

  if (player.hp > 0) {
    // A boost collected on one tick is flown with from the next, for exactly as
    // many ticks as it lasts: the timers run down after the jet has used them.
    stepFlight(player, playerAirframe(player), controls, DT);
    stepGun(world, player, 'player', playerGun(player), controls.fire === true, events);
    stepLauncher(world, controls.launch === true, events);
    stepBoosts(player);
  }
  stepBandits(world, events);
  stepBullets(world, events, start);
  stepMissiles(world, events, start);
  resolveRamming(world, events);
  stepPickups(world, events);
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
