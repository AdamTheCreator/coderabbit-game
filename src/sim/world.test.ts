import { describe, expect, it } from 'vitest';
import {
  BANDIT_AIRFRAME,
  BANDIT_HP,
  CRUISE_THROTTLE,
  DT,
  MAX_BANDITS,
  PLAYER_AIRFRAME,
  PLAYER_MAX_HP,
  RAM_DAMAGE,
  RAM_DISTANCE,
  SCORE_PER_KILL,
  SCORE_PER_WAVE,
  ticks,
} from './config';
import { createRng, nextFloat, nextRange } from './rng';
import { HANDS_OFF, emptySky, makeBandit } from './testing';
import type { Controls, SimEvent, World } from './types';
import { cloneWorld, createWorld, elapsedSeconds, isOver, step } from './world';

/** A repeatable stream of pilot inputs, independent of the world's own RNG. */
function scriptedControls(seed: number, length: number): Controls[] {
  const rng = createRng(seed);
  const script: Controls[] = [];
  let current: Controls = HANDS_OFF;
  for (let i = 0; i < length; i++) {
    if (nextFloat(rng) < 0.05) {
      current = {
        turn: nextRange(rng, -1, 1),
        throttle: nextFloat(rng),
        fire: nextFloat(rng) < 0.6,
      };
    }
    script.push(current);
  }
  return script;
}

function run(world: World, script: readonly Controls[]): World {
  for (const controls of script) {
    step(world, controls);
  }
  return world;
}

describe('createWorld', () => {
  it('builds the same world from the same seed', () => {
    expect(createWorld(42)).toEqual(createWorld(42));
  });

  it('builds different worlds from different seeds', () => {
    expect(createWorld(1).player.heading).not.toBe(createWorld(2).player.heading);
  });

  it('starts the player in the air, inside the flight envelope, with a full hull', () => {
    for (let seed = 0; seed < 50; seed++) {
      const world = createWorld(seed);
      const { player } = world;
      expect(world.tick).toBe(0);
      expect(player.speed).toBeGreaterThanOrEqual(PLAYER_AIRFRAME.stallSpeed);
      expect(player.speed).toBeLessThanOrEqual(PLAYER_AIRFRAME.maxSpeed);
      expect(player.heading).toBeGreaterThanOrEqual(-Math.PI);
      expect(player.heading).toBeLessThanOrEqual(Math.PI);
      expect(player.throttle).toBe(CRUISE_THROTTLE);
      expect(player.hp).toBe(PLAYER_MAX_HP);
      expect(isOver(world)).toBe(false);
    }
  });

  it('starts with an empty sky and nothing on the scoreboard', () => {
    const world = createWorld(6);
    expect(world.bandits).toEqual([]);
    expect(world.bullets).toEqual([]);
    expect(world.wave).toBe(0);
    expect(world.score).toBe(0);
    expect(world.kills).toBe(0);
  });
});

describe('step', () => {
  it('is deterministic: same seed and same inputs give the same world', () => {
    const script = scriptedControls(7, 3000);
    const a = run(createWorld(123), script);
    const b = run(createWorld(123), script);
    expect(a).toEqual(b);
  });

  it('reports the same events for the same seed and inputs', () => {
    const script = scriptedControls(7, 1500);
    const collect = (): SimEvent[] => {
      const world = createWorld(55);
      return script.flatMap((controls) => step(world, controls));
    };
    const events = collect();
    expect(events.length).toBeGreaterThan(0);
    expect(collect()).toEqual(events);
  });

  it('diverges when the inputs differ', () => {
    const a = run(createWorld(123), scriptedControls(7, 600));
    const b = run(createWorld(123), scriptedControls(8, 600));
    expect(a.player).not.toEqual(b.player);
  });

  it('counts one tick per step', () => {
    const world = createWorld(5);
    run(world, scriptedControls(1, 90));
    expect(world.tick).toBe(90);
    expect(elapsedSeconds(world)).toBeCloseTo(90 * DT, 12);
  });

  it('continues identically from a serialised copy taken in the middle of a fight', () => {
    const script = scriptedControls(9, 1200);
    const original = run(createWorld(77), script.slice(0, 400));
    // The copy has to carry bandits, rounds in flight and the generator's state.
    expect(original.bandits.length).toBeGreaterThan(0);
    const restored = JSON.parse(JSON.stringify(original)) as World;

    run(original, script.slice(400));
    run(restored, script.slice(400));
    expect(JSON.stringify(restored)).toBe(JSON.stringify(original));
  });

  it('holds only plain, finite data', () => {
    const world = run(createWorld(31), scriptedControls(2, 600));
    const walk = (value: unknown): void => {
      if (typeof value === 'number') {
        expect(Number.isFinite(value)).toBe(true);
      } else if (Array.isArray(value)) {
        value.forEach(walk);
      } else if (typeof value === 'object' && value !== null) {
        expect(Object.getPrototypeOf(value)).toBe(Object.prototype);
        Object.values(value).forEach(walk);
      } else {
        expect(['string', 'boolean']).toContain(typeof value);
      }
    };
    walk(world);
  });

  it('keeps its books straight through long, chaotic flights', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const world = createWorld(seed);
      let kills = 0;
      let wavesCleared = 0;
      let wavesStarted = 0;
      let playerDestroyed = 0;

      for (const controls of scriptedControls(seed + 100, ticks(90))) {
        for (const event of step(world, controls)) {
          if (event.type === 'destroyed' && event.team === 'bandit') kills += 1;
          if (event.type === 'destroyed' && event.team === 'player') playerDestroyed += 1;
          if (event.type === 'wave-cleared') wavesCleared += 1;
          if (event.type === 'wave-started') {
            wavesStarted += 1;
            expect(event.wave).toBe(wavesStarted);
          }
        }

        expect(world.player.hp).toBeGreaterThanOrEqual(0);
        expect(world.player.hp).toBeLessThanOrEqual(PLAYER_MAX_HP);
        expect(world.bandits.length).toBeLessThanOrEqual(MAX_BANDITS);
        for (const bandit of world.bandits) {
          // Destroyed bandits are gone by the end of the step.
          expect(bandit.hp).toBeGreaterThan(0);
          expect(bandit.hp).toBeLessThanOrEqual(BANDIT_HP);
        }
        for (const bullet of world.bullets) {
          expect(bullet.ticksLeft).toBeGreaterThan(0);
        }
        expect(new Set(world.bandits.map((bandit) => bandit.id)).size).toBe(world.bandits.length);
        expect(world.kills).toBe(kills);
        expect(world.wave).toBe(wavesStarted);
        expect(world.score).toBe(kills * SCORE_PER_KILL + wavesCleared * SCORE_PER_WAVE);
        expect(playerDestroyed).toBe(isOver(world) ? 1 : 0);
      }
    }
  });

  it('a bandit that touches the player is destroyed and costs the player hull', () => {
    const world = emptySky();
    // Flying in formation, wingtip to wingtip.
    world.bandits.push(
      makeBandit({ id: 1, x: 10, y: 0, mode: 'extend', modeTicks: 500 }),
      // A second bandit, far away, so the wave is not over.
      makeBandit({ id: 2, x: 0, y: 1200, mode: 'extend', modeTicks: 500 }),
    );

    const events = step(world, HANDS_OFF);
    expect(world.bandits.map((bandit) => bandit.id)).toEqual([2]);
    expect(world.player.hp).toBe(PLAYER_MAX_HP - RAM_DAMAGE);
    expect(world.kills).toBe(1);
    expect(events.map((event) => event.type)).toEqual(['hit', 'destroyed', 'hit']);
  });

  it('aircraft that pass wingtip to wingtip do not collide', () => {
    const world = emptySky();
    const gap = RAM_DISTANCE + 4;
    // Close enough for the two hit circles to overlap, but not the fuselages.
    expect(gap).toBeLessThan(PLAYER_AIRFRAME.radius + BANDIT_AIRFRAME.radius);
    world.bandits.push(
      makeBandit({ x: 0, y: gap, speed: world.player.speed, mode: 'extend', modeTicks: 500 }),
    );

    const events = step(world, HANDS_OFF);
    expect(events).toEqual([]);
    expect(world.player.hp).toBe(PLAYER_MAX_HP);
    expect(world.bandits).toHaveLength(1);
  });

  it('a collision can destroy both aircraft', () => {
    const world = emptySky();
    world.player.hp = RAM_DAMAGE;
    world.bandits.push(makeBandit({ x: 10, y: 0, mode: 'extend', modeTicks: 500 }));

    const events = step(world, HANDS_OFF);
    expect(isOver(world)).toBe(true);
    expect(world.bandits).toHaveLength(0);
    expect(events.filter((event) => event.type === 'destroyed')).toHaveLength(2);
    // The dead do not get repaired for clearing the wave.
    expect(world.player.hp).toBe(0);
  });
});

describe('once the player is destroyed', () => {
  function wreckedWorld(): World {
    const world = run(createWorld(19), scriptedControls(4, 300));
    world.player.hp = 0;
    return world;
  }

  it('the flight is over and the wreck neither flies nor fires', () => {
    const world = wreckedWorld();
    const wreck = { ...world.player };
    const playerRounds = world.bullets.filter((bullet) => bullet.team === 'player').length;
    expect(isOver(world)).toBe(true);

    for (let tick = 0; tick < 120; tick++) {
      const events = step(world, { turn: 1, throttle: 1, fire: true });
      expect(events.filter((event) => event.type === 'shot' && event.team === 'player')).toEqual(
        [],
      );
      expect(events.filter((event) => event.type === 'hit' && event.team === 'player')).toEqual([]);
    }
    expect(world.player).toEqual(wreck);
    expect(world.bullets.filter((bullet) => bullet.team === 'player').length).toBeLessThanOrEqual(
      playerRounds,
    );
  });

  it('the world keeps running, so the scene can play out', () => {
    const world = wreckedWorld();
    const tick = world.tick;
    const before = world.bandits.map((bandit) => ({ x: bandit.x, y: bandit.y }));
    expect(before.length).toBeGreaterThan(0);

    run(world, scriptedControls(5, 60));
    expect(world.tick).toBe(tick + 60);
    world.bandits.forEach((bandit, index) => {
      expect({ x: bandit.x, y: bandit.y }).not.toEqual(before[index]);
    });
  });
});

describe('cloneWorld', () => {
  it('makes an independent copy', () => {
    const world = run(createWorld(3), scriptedControls(6, 300));
    // The copy is only put to the test if there is something in every part of the world.
    expect(world.bandits.length).toBeGreaterThan(0);
    expect(world.bullets.length).toBeGreaterThan(0);

    const copy = cloneWorld(world);
    expect(copy).toEqual(world);

    // Step the original. Nothing in the copy may move with it, however deep.
    const before = JSON.stringify(copy);
    step(world, { turn: 1, throttle: 1, fire: true });
    expect(JSON.stringify(copy)).toBe(before);
    expect(copy).not.toEqual(world);
  });
});

describe('balance', () => {
  it('flying straight and level is not a way to survive', () => {
    // The same flight the browser test relies on to reach the "shot down" screen.
    for (let seed = 1; seed <= 12; seed++) {
      const world = createWorld(seed);
      for (let tick = 0; tick < ticks(120) && !isOver(world); tick++) {
        step(world, HANDS_OFF);
      }
      expect(isOver(world), `seed ${seed} survived two minutes flying straight`).toBe(true);
    }
  });
});
