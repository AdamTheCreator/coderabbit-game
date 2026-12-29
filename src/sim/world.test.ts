import { describe, expect, it } from 'vitest';
import { autopilot } from './autopilot';
import { DT, PLAYER_AIRFRAME } from './config';
import { createRng, nextFloat, nextRange } from './rng';
import type { Controls, World } from './types';
import { cloneWorld, createWorld, elapsedSeconds, step } from './world';

/** A repeatable stream of pilot inputs, independent of the world's own RNG. */
function scriptedControls(seed: number, ticks: number): Controls[] {
  const rng = createRng(seed);
  const script: Controls[] = [];
  let current: Controls = { turn: 0, throttle: 0.7 };
  for (let i = 0; i < ticks; i++) {
    if (nextFloat(rng) < 0.05) {
      current = { turn: nextRange(rng, -1, 1), throttle: nextFloat(rng) };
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

  it('starts the player in the air, inside the flight envelope', () => {
    for (let seed = 0; seed < 50; seed++) {
      const { player, tick } = createWorld(seed);
      expect(tick).toBe(0);
      expect(player.speed).toBeGreaterThanOrEqual(PLAYER_AIRFRAME.stallSpeed);
      expect(player.speed).toBeLessThanOrEqual(PLAYER_AIRFRAME.maxSpeed);
      expect(player.heading).toBeGreaterThanOrEqual(-Math.PI);
      expect(player.heading).toBeLessThanOrEqual(Math.PI);
    }
  });
});

describe('step', () => {
  it('is deterministic: same seed and same inputs give the same world', () => {
    const script = scriptedControls(7, 3000);
    const a = run(createWorld(123), script);
    const b = run(createWorld(123), script);
    expect(a).toEqual(b);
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

  it('continues identically from a serialised copy', () => {
    const script = scriptedControls(9, 1200);
    const original = run(createWorld(77), script.slice(0, 600));
    const restored = JSON.parse(JSON.stringify(original)) as World;

    run(original, script.slice(600));
    run(restored, script.slice(600));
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
});

describe('cloneWorld', () => {
  it('makes an independent copy', () => {
    const world = createWorld(3);
    const copy = cloneWorld(world);
    step(world, { turn: 1, throttle: 1 });
    expect(copy.tick).toBe(0);
    expect(copy.player.turnRate).toBe(0);
  });
});

describe('autopilot', () => {
  it('flies for five minutes without leaving the flight envelope', () => {
    const world = createWorld(2026);
    for (let tick = 0; tick < 5 * 60 * 60; tick++) {
      const controls = autopilot(world);
      expect(Math.abs(controls.turn)).toBeLessThanOrEqual(1);
      expect(controls.throttle).toBeGreaterThanOrEqual(0);
      expect(controls.throttle).toBeLessThanOrEqual(1);
      step(world, controls);
    }
    expect(world.player.speed).toBeGreaterThan(PLAYER_AIRFRAME.stallSpeed);
  });

  it('is a pure function of the world', () => {
    const world = run(createWorld(4), scriptedControls(3, 200));
    const before = cloneWorld(world);
    expect(autopilot(world)).toEqual(autopilot(world));
    expect(JSON.stringify(world)).toBe(JSON.stringify(before));
  });
});
