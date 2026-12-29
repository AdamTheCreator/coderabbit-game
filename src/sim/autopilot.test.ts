import { describe, expect, it } from 'vitest';
import { autopilot } from './autopilot';
import { CRUISE_THROTTLE, PLAYER_AIRFRAME, ticks } from './config';
import { emptySky, makeBandit } from './testing';
import { cloneWorld, createWorld, isOver, step } from './world';

/** Lets the autopilot fly one world until it is shot down or `seconds` pass. */
function flyOut(seed: number, seconds: number) {
  const world = createWorld(seed);
  for (let tick = 0; tick < ticks(seconds) && !isOver(world); tick++) {
    step(world, autopilot(world));
  }
  return world;
}

describe('autopilot', () => {
  it('only ever gives controls a pilot could give', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const world = createWorld(seed);
      for (let tick = 0; tick < ticks(60) && !isOver(world); tick++) {
        const controls = autopilot(world);
        expect(Math.abs(controls.turn)).toBeLessThanOrEqual(1);
        expect(controls.throttle).toBeGreaterThanOrEqual(0);
        expect(controls.throttle).toBeLessThanOrEqual(1);
        expect(typeof controls.fire).toBe('boolean');
        step(world, controls);
      }
      expect(world.player.speed).toBeGreaterThanOrEqual(PLAYER_AIRFRAME.stallSpeed);
    }
  });

  it('is a pure function of the world', () => {
    // Just after the first wave arrives, too far away for anyone to have scored.
    const world = flyOut(4, 2.2);
    expect(world.bandits.length).toBeGreaterThan(0);
    const before = cloneWorld(world);

    expect(autopilot(world)).toEqual(autopilot(world));
    expect(world).toEqual(before);
  });

  it('weaves gently and holds its fire while the sky is empty', () => {
    const world = emptySky();
    const turns = new Set<number>();
    for (let tick = 0; tick < ticks(20); tick++) {
      const controls = autopilot(world);
      expect(controls.fire).toBe(false);
      expect(controls.throttle).toBe(CRUISE_THROTTLE);
      expect(Math.abs(controls.turn)).toBeLessThan(0.6);
      turns.add(Math.sign(controls.turn));
      step(world, controls);
    }
    // It turns both ways.
    expect(turns.has(1)).toBe(true);
    expect(turns.has(-1)).toBe(true);
  });

  it('turns towards a bandit and fires once it is lined up', () => {
    const world = emptySky();
    const bandit = makeBandit({ x: 0, y: 400, heading: 0, speed: world.player.speed });
    world.bandits.push(bandit);
    // The bandit is off the right wing: turn right, no shot yet.
    expect(autopilot(world).turn).toBeGreaterThan(0);
    expect(autopilot(world).fire).toBe(false);

    // Dead ahead, flying the same way: shoot.
    bandit.x = 400;
    bandit.y = 0;
    expect(autopilot(world).fire).toBe(true);
  });

  it('turns away instead of flying into a bandit', () => {
    const world = emptySky();
    const bandit = makeBandit({ x: 120, y: 15, heading: Math.PI });
    world.bandits.push(bandit);
    // The bandit is close, dead ahead and slightly right: break left, hold fire.
    expect(autopilot(world)).toEqual({ turn: -1, throttle: 1, fire: false });

    bandit.y = -15;
    expect(autopilot(world)).toEqual({ turn: 1, throttle: 1, fire: false });
  });

  it('dodges away from where the bandit will be, not from where it is now', () => {
    const world = emptySky();
    // On the left now, but crossing fast to the right.
    const bandit = makeBandit({ x: 150, y: -40, heading: 2.3, speed: 300 });
    world.bandits.push(bandit);

    // Turning right, away from where the bandit is, would meet it.
    expect(autopilot(world)).toEqual({ turn: -1, throttle: 1, fire: false });
  });

  it('keeps chasing a bandit that will pass well clear', () => {
    const world = emptySky();
    // Opposite course, 200 u off to the right: no danger, so turn in on it.
    world.bandits.push(makeBandit({ x: 300, y: 200, heading: Math.PI }));
    expect(autopilot(world).turn).toBeGreaterThan(0);
  });

  it('ignores bandits that are already destroyed', () => {
    const world = emptySky();
    world.bandits.push(makeBandit({ x: 120, y: 15, hp: 0 }));
    expect(autopilot(world).fire).toBe(false);
    expect(autopilot(world).throttle).toBe(CRUISE_THROTTLE);
  });

  it('wins some fights: it shoots bandits down on nearly every seed', () => {
    let flightsWithKills = 0;
    let kills = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const world = flyOut(seed, 120);
      kills += world.kills;
      if (world.kills > 0) flightsWithKills += 1;
    }
    expect(flightsWithKills).toBeGreaterThanOrEqual(8);
    expect(kills).toBeGreaterThanOrEqual(20);
  });
});
