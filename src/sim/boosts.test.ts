import { describe, expect, it } from 'vitest';
import { BOOST_KINDS, noBoosts, playerAirframe, playerGun, stepBoosts } from './boosts';
import {
  AGILE_AIRFRAME,
  BANDIT_AIRFRAME,
  BOOST_TICKS,
  PLAYER_AIRFRAME,
  PLAYER_GUN,
  TWIN_GUN,
} from './config';
import { turnRateLimit } from './flight';
import { emptySky } from './testing';

describe('noBoosts', () => {
  it('gives every boost no time at all, in an object of its own', () => {
    const boosts = noBoosts();
    expect(Object.keys(boosts).sort()).toEqual([...BOOST_KINDS].sort());
    for (const kind of BOOST_KINDS) expect(boosts[kind]).toBe(0);
    expect(noBoosts()).not.toBe(boosts);
  });
});

describe('playerAirframe and playerGun', () => {
  it('give the plain jet and the plain cannon while no boost is running', () => {
    const { player } = emptySky();
    expect(playerAirframe(player)).toBe(PLAYER_AIRFRAME);
    expect(playerGun(player)).toBe(PLAYER_GUN);
  });

  it('give the agile airframe while agility runs, down to its last tick, and not the twin cannon', () => {
    const { player } = emptySky();
    for (const left of [BOOST_TICKS.agility, 1]) {
      player.boosts.agility = left;
      expect(playerAirframe(player)).toBe(AGILE_AIRFRAME);
      expect(playerGun(player)).toBe(PLAYER_GUN);
    }
  });

  it('give the twin cannon while that boost runs, down to its last tick, and not the agile airframe', () => {
    const { player } = emptySky();
    for (const left of [BOOST_TICKS.twin, 1]) {
      player.boosts.twin = left;
      expect(playerGun(player)).toBe(TWIN_GUN);
      expect(playerAirframe(player)).toBe(PLAYER_AIRFRAME);
    }
  });
});

describe('stepBoosts', () => {
  it('runs each boost down a tick at a time, and stops at nothing', () => {
    const { player } = emptySky();
    player.boosts = { twin: 3, agility: 1 };
    const seen: (typeof player.boosts)[] = [];
    for (let tick = 0; tick < 5; tick++) {
      stepBoosts(player);
      seen.push({ ...player.boosts });
    }
    expect(seen).toEqual([
      { twin: 2, agility: 0 },
      { twin: 1, agility: 0 },
      { twin: 0, agility: 0 },
      { twin: 0, agility: 0 },
      { twin: 0, agility: 0 },
    ]);
  });
});

describe('the agile airframe', () => {
  it('differs from the plain jet only in how it turns', () => {
    const { maxTurnRate, inducedDrag, rollRate, ...rest } = AGILE_AIRFRAME;
    const {
      maxTurnRate: plainTurnRate,
      inducedDrag: plainInducedDrag,
      rollRate: plainRollRate,
      ...plainRest
    } = PLAYER_AIRFRAME;
    expect(rest).toEqual(plainRest);
    expect(maxTurnRate).toBeGreaterThan(plainTurnRate);
    expect(rollRate).toBeGreaterThan(plainRollRate);
    expect(inducedDrag).toBeLessThan(plainInducedDrag);
  });

  it('out-turns the plain jet at every speed it can fly', () => {
    const { stallSpeed, maxSpeed } = PLAYER_AIRFRAME;
    for (let speed = stallSpeed; speed <= maxSpeed; speed += 5) {
      expect(turnRateLimit(AGILE_AIRFRAME, speed)).toBeGreaterThan(
        turnRateLimit(PLAYER_AIRFRAME, speed),
      );
    }
  });
});

describe('the twin cannon', () => {
  it('is the plain cannon twice over, with a barrel each side of the nose', () => {
    const { barrels, ...rest } = TWIN_GUN;
    const { barrels: plainBarrels, ...plainRest } = PLAYER_GUN;
    expect(rest).toEqual(plainRest);
    expect(plainBarrels).toEqual([0]);

    const [left, right] = barrels;
    if (left === undefined || right === undefined) throw new Error('a twin cannon has two barrels');
    expect(barrels).toHaveLength(2);
    expect(left).toBeLessThan(0);
    expect(left + right).toBe(0);
    // Inside the jet's own outline, and close enough together for both rounds to hit one bandit.
    expect(right).toBeLessThan(PLAYER_AIRFRAME.radius);
    expect(right - left).toBeLessThan(2 * BANDIT_AIRFRAME.radius);
  });
});
