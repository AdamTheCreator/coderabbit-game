import { describe, expect, it } from 'vitest';
import {
  BANDIT_AIRFRAME,
  BANDIT_GUN,
  BANDIT_HP,
  DT,
  PLAYER_GUN,
  PLAYER_MAX_HP,
  SCORE_PER_KILL,
  gunRange,
} from './config';
import { HANDS_OFF, emptySky, makeBandit } from './testing';
import type { SimEvent, World } from './types';
import { step } from './world';
import { damageBandit, damagePlayer, fireGun, stepBullets, stepGun } from './weapons';

/** Fires one player round by hand and returns it. */
function firePlayerRound(world: World) {
  fireGun(world, world.player, 'player', PLAYER_GUN, []);
  const round = world.bullets.at(-1);
  if (!round) throw new Error('no round was fired');
  return round;
}

describe('stepGun', () => {
  it('fires 12 rounds a second while the trigger is held', () => {
    const world = emptySky();
    const events: SimEvent[] = [];
    for (let tick = 0; tick < 60; tick++) {
      stepGun(world, world.player, 'player', PLAYER_GUN, true, events);
    }
    expect(events.filter((event) => event.type === 'shot')).toHaveLength(12);
    expect(world.bullets).toHaveLength(12);
  });

  it('does not fire while the trigger is released', () => {
    const world = emptySky();
    for (let tick = 0; tick < 60; tick++) {
      expect(stepGun(world, world.player, 'player', PLAYER_GUN, false, [])).toBe(false);
    }
    expect(world.bullets).toHaveLength(0);
  });

  it('fires at once when the trigger is pulled after a rest', () => {
    const world = emptySky();
    expect(stepGun(world, world.player, 'player', PLAYER_GUN, true, [])).toBe(true);
    expect(stepGun(world, world.player, 'player', PLAYER_GUN, true, [])).toBe(false);
  });
});

describe('fireGun', () => {
  it('starts the round at the nose, flying along the heading', () => {
    const world = emptySky();
    world.player.heading = 0.5;
    const round = firePlayerRound(world);

    expect(round.x).toBeCloseTo(Math.cos(0.5) * PLAYER_GUN.muzzleOffset, 9);
    expect(round.y).toBeCloseTo(Math.sin(0.5) * PLAYER_GUN.muzzleOffset, 9);
    expect(Math.hypot(round.vx, round.vy)).toBeCloseTo(PLAYER_GUN.speed, 9);
    const direction = Math.atan2(round.vy, round.vx);
    expect(Math.abs(direction - 0.5)).toBeLessThanOrEqual(PLAYER_GUN.spread + 1e-9);
    expect(round.team).toBe('player');
  });

  it('scatters rounds a little, but never beyond the spread', () => {
    const world = emptySky();
    const directions = new Set<number>();
    for (let i = 0; i < 200; i++) {
      const round = firePlayerRound(world);
      const direction = Math.atan2(round.vy, round.vx);
      expect(Math.abs(direction)).toBeLessThanOrEqual(PLAYER_GUN.spread + 1e-9);
      directions.add(direction);
    }
    expect(directions.size).toBeGreaterThan(150);
  });

  it('reports the shot', () => {
    const world = emptySky();
    const events: SimEvent[] = [];
    fireGun(world, world.player, 'player', PLAYER_GUN, events);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: 'shot', team: 'player' });
  });
});

describe('stepBullets', () => {
  it('flies a round out to the gun range, then expires it', () => {
    const world = emptySky();
    const round = firePlayerRound(world);
    const startX = round.x;
    const startY = round.y;

    let ticks = 0;
    while (world.bullets.length > 0) {
      stepBullets(world, []);
      ticks += 1;
      expect(ticks).toBeLessThanOrEqual(PLAYER_GUN.lifeTicks);
    }
    expect(ticks).toBe(PLAYER_GUN.lifeTicks);
    expect(Math.hypot(round.x - startX, round.y - startY)).toBeCloseTo(gunRange(PLAYER_GUN), 6);
  });

  it('a round that hits a bandit damages it and is used up', () => {
    const world = emptySky();
    const bandit = makeBandit({ x: 200, y: 0 });
    world.bandits.push(bandit);
    firePlayerRound(world);

    const events: SimEvent[] = [];
    for (let tick = 0; tick < 30 && world.bullets.length > 0; tick++) {
      stepBullets(world, events);
    }
    expect(bandit.hp).toBe(BANDIT_HP - 1);
    expect(world.bullets).toHaveLength(0);
    expect(events).toEqual([{ type: 'hit', team: 'bandit', x: 200, y: 0 }]);
  });

  it('does not let a fast round jump over a target between two ticks', () => {
    const world = emptySky();
    const stride = PLAYER_GUN.speed * DT;
    // Put the bandit so the round is short of it on one tick and past it on the next.
    const bandit = makeBandit({ x: PLAYER_GUN.muzzleOffset + stride * 2.5, y: 0 });
    world.bandits.push(bandit);
    world.bullets.push({
      x: PLAYER_GUN.muzzleOffset,
      y: BANDIT_AIRFRAME.radius - 1,
      vx: PLAYER_GUN.speed,
      vy: 0,
      ticksLeft: PLAYER_GUN.lifeTicks,
      team: 'player',
    });

    for (let tick = 0; tick < 5; tick++) stepBullets(world, []);
    expect(bandit.hp).toBe(BANDIT_HP - 1);
  });

  it('lets rounds pass through aircraft of their own side', () => {
    const world = emptySky();
    const bandit = makeBandit({ x: 300, y: 0 });
    world.bandits.push(bandit);
    // A bandit round that crosses another bandit on its way.
    world.bullets.push({ x: 100, y: 0, vx: 620, vy: 0, ticksLeft: 54, team: 'bandit' });
    // A player round fired from behind the player, through the player.
    world.bullets.push({ x: -100, y: 0, vx: 950, vy: 0, ticksLeft: 5, team: 'player' });

    for (let tick = 0; tick < 5; tick++) stepBullets(world, []);
    expect(world.player.hp).toBe(PLAYER_MAX_HP);
    for (let tick = 0; tick < 40; tick++) stepBullets(world, []);
    expect(bandit.hp).toBe(BANDIT_HP);
  });

  it('a bandit round that hits the player costs one hull point', () => {
    const world = emptySky();
    world.bullets.push({
      x: 300,
      y: 0,
      vx: -BANDIT_GUN.speed,
      vy: 0,
      ticksLeft: 54,
      team: 'bandit',
    });
    const events: SimEvent[] = [];
    for (let tick = 0; tick < 54 && world.bullets.length > 0; tick++) stepBullets(world, events);

    expect(world.player.hp).toBe(PLAYER_MAX_HP - 1);
    expect(events).toEqual([{ type: 'hit', team: 'player', x: 0, y: 0 }]);
  });
});

describe('damage', () => {
  it('destroys a bandit after enough hits and scores the kill once', () => {
    const world = emptySky();
    const bandit = makeBandit({ x: 50, y: 60, heading: 1 });
    world.bandits.push(bandit);
    const events: SimEvent[] = [];

    for (let hit = 0; hit < BANDIT_HP + 2; hit++) damageBandit(world, bandit, 1, events);

    expect(bandit.hp).toBe(0);
    expect(world.kills).toBe(1);
    expect(world.score).toBe(SCORE_PER_KILL);
    expect(events.filter((event) => event.type === 'hit')).toHaveLength(BANDIT_HP);
    expect(events.filter((event) => event.type === 'destroyed')).toEqual([
      { type: 'destroyed', team: 'bandit', x: 50, y: 60, heading: 1 },
    ]);
  });

  it('destroys the player at zero hull and never goes below zero', () => {
    const world = emptySky();
    const events: SimEvent[] = [];
    for (let hit = 0; hit < PLAYER_MAX_HP + 3; hit++) damagePlayer(world, 1, events);

    expect(world.player.hp).toBe(0);
    expect(events.filter((event) => event.type === 'hit')).toHaveLength(PLAYER_MAX_HP);
    expect(events.filter((event) => event.type === 'destroyed')).toHaveLength(1);
  });

  it('a single heavy blow cannot push hull below zero', () => {
    const world = emptySky();
    damagePlayer(world, 99, []);
    expect(world.player.hp).toBe(0);
  });
});

describe('the cannon in a running world', () => {
  it('lets the player shoot down a bandit flying straight ahead of it', () => {
    const world = emptySky();
    // A bandit dead ahead that is extending: it flies straight away from the player.
    world.bandits.push(
      makeBandit({ x: 250, y: 0, speed: world.player.speed, mode: 'extend', modeTicks: 10_000 }),
    );

    let destroyed = false;
    for (let tick = 0; tick < 240 && !destroyed; tick++) {
      const events = step(world, { ...HANDS_OFF, fire: true });
      destroyed = events.some((event) => event.type === 'destroyed' && event.team === 'bandit');
    }
    expect(destroyed).toBe(true);
    expect(world.kills).toBe(1);
    expect(world.bandits).toHaveLength(0);
  });

  it('ignores a trigger value that is not exactly true', () => {
    const world = emptySky();
    const sloppy = { ...HANDS_OFF, fire: 1 as unknown as boolean };
    for (let tick = 0; tick < 30; tick++) step(world, sloppy);
    expect(world.bullets).toHaveLength(0);
  });
});
