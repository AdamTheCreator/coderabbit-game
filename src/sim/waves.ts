import {
  BANDIT_AI,
  BANDIT_AIRFRAME,
  BANDIT_HP,
  LEASH_DISTANCE,
  MAX_BANDITS,
  PLAYER_MAX_HP,
  SCORE_PER_WAVE,
  SPAWN_BEARING_JITTER,
  SPAWN_DISTANCE_MAX,
  SPAWN_DISTANCE_MIN,
  WAVE_GAP_TICKS,
  WAVE_REAR_ARC,
  WAVE_REPAIR,
  ticks,
} from './config';
import { TAU, wrapAngle } from './math';
import { nextInt, nextRange } from './rng';
import type { Bandit, SimEvent, World } from './types';

/** How many bandits arrive in wave number `wave` (1 is the first). */
export function banditsInWave(wave: number): number {
  return Math.min(Math.max(wave, 1), MAX_BANDITS);
}

/** Puts a bandit `distance` away from the player on `bearing`, pointed roughly at the player. */
function placeBandit(world: World, bandit: Bandit, bearing: number, distance: number): void {
  const { player } = world;
  bandit.x = player.x + Math.cos(bearing) * distance;
  bandit.y = player.y + Math.sin(bearing) * distance;
  bandit.heading = wrapAngle(bearing + Math.PI + nextRange(world.rng, -0.25, 0.25));
  bandit.speed = BANDIT_AIRFRAME.cornerSpeed;
  bandit.turnRate = 0;
  bandit.mode = 'attack';
  bandit.modeTicks = 0;
}

/**
 * Starts the next wave. Bandits arrive off screen, each pointed roughly at the
 * player: the first from somewhere behind, the rest spread evenly round from
 * there.
 */
export function spawnWave(world: World, events: SimEvent[]): void {
  world.wave += 1;
  const count = banditsInWave(world.wave);
  const astern = world.player.heading + Math.PI;
  const firstBearing = astern + nextRange(world.rng, -WAVE_REAR_ARC, WAVE_REAR_ARC);

  for (let i = 0; i < count; i++) {
    const bearing =
      firstBearing +
      (i * TAU) / count +
      nextRange(world.rng, -SPAWN_BEARING_JITTER, SPAWN_BEARING_JITTER);
    const distance = nextRange(world.rng, SPAWN_DISTANCE_MIN, SPAWN_DISTANCE_MAX);
    const bandit: Bandit = {
      id: world.nextId,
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
      // Stagger the first bursts so a wave does not open fire as one.
      burstPause: nextInt(world.rng, ticks(0.5), ticks(1.5)),
    };
    placeBandit(world, bandit, bearing, distance);
    world.bandits.push(bandit);
    world.nextId += 1;
  }
  events.push({ type: 'wave-started', wave: world.wave, bandits: count });
}

/** Rewards the player for destroying the last bandit of a wave and schedules the next. */
export function completeWave(world: World, events: SimEvent[]): void {
  world.score += SCORE_PER_WAVE;
  if (world.player.hp > 0) {
    world.player.hp = Math.min(world.player.hp + WAVE_REPAIR, PLAYER_MAX_HP);
  }
  world.waveTicks = WAVE_GAP_TICKS;
  events.push({ type: 'wave-cleared', wave: world.wave });
}

/**
 * Brings back bandits the player has outrun. Each one re-enters ahead of the
 * player, off screen, so running away never ends the fight.
 */
function recallStragglers(world: World): void {
  const { player } = world;
  for (const bandit of world.bandits) {
    const distance = Math.hypot(bandit.x - player.x, bandit.y - player.y);
    if (distance <= LEASH_DISTANCE) continue;
    const bearing = player.heading + nextRange(world.rng, -0.7, 0.7);
    placeBandit(
      world,
      bandit,
      bearing,
      nextRange(world.rng, SPAWN_DISTANCE_MIN, SPAWN_DISTANCE_MAX),
    );
  }
}

/**
 * Looks after the flow of the fight: recalls bandits that were left behind,
 * counts down to the next wave while the sky is clear, and starts it when the
 * time comes.
 */
export function stepWaves(world: World, events: SimEvent[]): void {
  if (world.player.hp <= 0) return;
  if (world.bandits.length > 0) {
    recallStragglers(world);
    return;
  }
  if (world.waveTicks > 0) {
    world.waveTicks -= 1;
    return;
  }
  spawnWave(world, events);
}
