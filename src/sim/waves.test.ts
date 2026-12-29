import { describe, expect, it } from 'vitest';
import {
  BANDIT_HP,
  FIRST_WAVE_TICKS,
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
} from './config';
import { angleDiff } from './math';
import { HANDS_OFF, emptySky, makeBandit } from './testing';
import type { Bandit, SimEvent, World } from './types';
import { banditsInWave, completeWave, spawnWave, stepWaves } from './waves';
import { damageBandit } from './weapons';
import { createWorld, step } from './world';

function distanceToPlayer(world: World, bandit: Bandit): number {
  return Math.hypot(bandit.x - world.player.x, bandit.y - world.player.y);
}

describe('banditsInWave', () => {
  it('starts with a single bandit and adds one each wave', () => {
    expect(banditsInWave(1)).toBe(1);
    expect(banditsInWave(2)).toBe(2);
    expect(banditsInWave(3)).toBe(3);
  });

  it('never shrinks and never exceeds the limit', () => {
    for (let wave = 1; wave < 60; wave++) {
      expect(banditsInWave(wave + 1)).toBeGreaterThanOrEqual(banditsInWave(wave));
      expect(banditsInWave(wave)).toBeLessThanOrEqual(MAX_BANDITS);
    }
    expect(banditsInWave(1000)).toBe(MAX_BANDITS);
  });

  it('always sends at least one', () => {
    expect(banditsInWave(0)).toBe(1);
    expect(banditsInWave(-3)).toBe(1);
  });
});

describe('spawnWave', () => {
  it('sends the right number of bandits and reports the wave', () => {
    const world = emptySky(8);
    for (let wave = 1; wave <= 4; wave++) {
      world.bandits = [];
      const events: SimEvent[] = [];
      spawnWave(world, events);

      expect(world.wave).toBe(wave);
      expect(world.bandits).toHaveLength(banditsInWave(wave));
      expect(events).toEqual([{ type: 'wave-started', wave, bandits: banditsInWave(wave) }]);
    }
  });

  it('brings bandits in off screen, healthy and pointed at the player', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const world = createWorld(seed);
      world.player.x = 5000;
      world.player.y = -3000;
      world.wave = 5;
      spawnWave(world, []);

      for (const bandit of world.bandits) {
        const distance = distanceToPlayer(world, bandit);
        expect(distance).toBeGreaterThanOrEqual(SPAWN_DISTANCE_MIN - 1e-6);
        expect(distance).toBeLessThanOrEqual(SPAWN_DISTANCE_MAX + 1e-6);

        const towardsPlayer = Math.atan2(world.player.y - bandit.y, world.player.x - bandit.x);
        expect(Math.abs(angleDiff(bandit.heading, towardsPlayer))).toBeLessThanOrEqual(0.25 + 1e-9);

        expect(bandit.hp).toBe(BANDIT_HP);
        expect(bandit.mode).toBe('attack');
        // No bandit opens fire the moment it arrives.
        expect(bandit.burstPause).toBeGreaterThan(0);
      }
    }
  });

  it('brings the first bandit of a wave in from behind the player', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const world = createWorld(seed);
      world.wave = seed % 6;
      spawnWave(world, []);

      const [first] = world.bandits;
      if (!first) throw new Error('expected a bandit');
      const bearing = Math.atan2(first.y - world.player.y, first.x - world.player.x);
      const offTail = Math.abs(angleDiff(world.player.heading + Math.PI, bearing));
      expect(offTail).toBeLessThanOrEqual(WAVE_REAR_ARC + SPAWN_BEARING_JITTER + 1e-9);
    }
  });

  it('gives every bandit its own id, across waves too', () => {
    const world = emptySky(3);
    const ids: number[] = [];
    for (let wave = 0; wave < 6; wave++) {
      world.bandits = [];
      spawnWave(world, []);
      ids.push(...world.bandits.map((bandit) => bandit.id));
    }
    expect(new Set(ids).size).toBe(ids.length);
    expect(world.nextId).toBeGreaterThan(Math.max(...ids));
  });
});

describe('completeWave', () => {
  it('pays the wave bonus, repairs some hull and schedules the next wave', () => {
    const world = emptySky();
    world.wave = 2;
    world.player.hp = 2;
    const events: SimEvent[] = [];
    completeWave(world, events);

    expect(world.score).toBe(SCORE_PER_WAVE);
    expect(world.player.hp).toBe(2 + WAVE_REPAIR);
    expect(world.waveTicks).toBe(WAVE_GAP_TICKS);
    expect(events).toEqual([{ type: 'wave-cleared', wave: 2 }]);
  });

  it('never repairs beyond a full hull', () => {
    const world = emptySky();
    completeWave(world, []);
    expect(world.player.hp).toBe(PLAYER_MAX_HP);
  });

  it('repairs up to the hull the jet can hold, armour included', () => {
    const world = emptySky();
    world.player.maxHp = PLAYER_MAX_HP + 2;
    completeWave(world, []);
    expect(world.player.hp).toBe(PLAYER_MAX_HP + WAVE_REPAIR);
  });

  it('does not bring a destroyed player back', () => {
    const world = emptySky();
    world.player.hp = 0;
    completeWave(world, []);
    expect(world.player.hp).toBe(0);
  });
});

describe('stepWaves', () => {
  it('counts down only while the sky is clear', () => {
    const world = emptySky();
    world.waveTicks = 10;
    world.bandits.push(makeBandit({ x: 400 }));
    stepWaves(world, []);
    expect(world.waveTicks).toBe(10);

    world.bandits = [];
    stepWaves(world, []);
    expect(world.waveTicks).toBe(9);
  });

  it('brings a bandit that was left behind back in ahead of the player', () => {
    const world = emptySky(21);
    world.player.heading = 1;
    const straggler = makeBandit({
      id: 7,
      x: -(LEASH_DISTANCE + 100),
      y: 0,
      hp: 2,
      mode: 'extend',
    });
    const nearby = makeBandit({ id: 8, x: -(LEASH_DISTANCE - 100), y: 0 });
    world.bandits.push(straggler, nearby);

    stepWaves(world, []);

    const distance = distanceToPlayer(world, straggler);
    expect(distance).toBeGreaterThanOrEqual(SPAWN_DISTANCE_MIN - 1e-6);
    expect(distance).toBeLessThanOrEqual(SPAWN_DISTANCE_MAX + 1e-6);
    const bearing = Math.atan2(straggler.y - world.player.y, straggler.x - world.player.x);
    expect(Math.abs(angleDiff(world.player.heading, bearing))).toBeLessThanOrEqual(0.7 + 1e-9);
    // It is the same bandit, damage and all, starting a fresh attack.
    expect(straggler.id).toBe(7);
    expect(straggler.hp).toBe(2);
    expect(straggler.mode).toBe('attack');

    expect(nearby).toEqual(makeBandit({ id: 8, x: -(LEASH_DISTANCE - 100), y: 0 }));
    expect(world.bandits).toHaveLength(2);
  });

  it('sends no more waves once the player is destroyed', () => {
    const world = createWorld(4);
    world.player.hp = 0;
    for (let tick = 0; tick < FIRST_WAVE_TICKS * 3; tick++) {
      step(world, HANDS_OFF);
    }
    expect(world.wave).toBe(0);
    expect(world.bandits).toHaveLength(0);
  });
});

describe('waves in a running world', () => {
  it('sends the first wave two seconds into the flight', () => {
    const world = createWorld(12);
    for (let tick = 0; tick < FIRST_WAVE_TICKS; tick++) {
      expect(step(world, HANDS_OFF)).toEqual([]);
    }
    expect(world.bandits).toHaveLength(0);

    const events = step(world, HANDS_OFF);
    expect(events).toEqual([{ type: 'wave-started', wave: 1, bandits: 1 }]);
    expect(world.bandits).toHaveLength(1);
  });

  it('sends a bigger wave a few seconds after the last bandit goes down', () => {
    const world = createWorld(12);
    while (world.bandits.length === 0) step(world, HANDS_OFF);

    const [bandit] = world.bandits;
    if (!bandit) throw new Error('expected a bandit');
    damageBandit(world, bandit, BANDIT_HP, []);
    const events = step(world, HANDS_OFF);
    expect(events).toContainEqual({ type: 'wave-cleared', wave: 1 });
    expect(world.bandits).toHaveLength(0);

    // The countdown starts in the same step that cleared the wave.
    let steps = 0;
    while (world.bandits.length === 0 && steps <= WAVE_GAP_TICKS) {
      step(world, HANDS_OFF);
      steps += 1;
    }
    expect(steps).toBe(WAVE_GAP_TICKS);
    expect(world.wave).toBe(2);
    expect(world.bandits).toHaveLength(banditsInWave(2));
  });
});
