import { describe, expect, it } from 'vitest';
import {
  BANDIT_AIRFRAME,
  BANDIT_GUN,
  BANDIT_HP,
  DT,
  PLAYER_AIRFRAME,
  PLAYER_GUN,
  PLAYER_MAX_HP,
  RAM_DAMAGE,
  SCORE_PER_KILL,
  SHIELD_POINTS,
  TWIN_GUN,
  gunRange,
} from './config';
import { HANDS_OFF, emptySky, makeBandit } from './testing';
import type { SimEvent, World } from './types';
import { cloneWorld, step } from './world';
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

  it('cannot fire again until the cannon has cycled', () => {
    const world = emptySky();
    const fired: boolean[] = [];
    for (let tick = 0; tick <= PLAYER_GUN.intervalTicks; tick++) {
      fired.push(stepGun(world, world.player, 'player', PLAYER_GUN, true, []));
    }
    // One round, then nothing until exactly one interval later.
    expect(fired.indexOf(true)).toBe(0);
    expect(fired.lastIndexOf(true)).toBe(PLAYER_GUN.intervalTicks);
    expect(fired.filter(Boolean)).toHaveLength(2);
  });

  it('cycles while the trigger is released, so the next pull fires at once', () => {
    const world = emptySky();
    expect(stepGun(world, world.player, 'player', PLAYER_GUN, true, [])).toBe(true);
    for (let tick = 0; tick < PLAYER_GUN.intervalTicks; tick++) {
      expect(stepGun(world, world.player, 'player', PLAYER_GUN, false, [])).toBe(false);
    }
    expect(stepGun(world, world.player, 'player', PLAYER_GUN, true, [])).toBe(true);
  });

  it('a twin cannon fires two rounds where the plain cannon fires one, and no more often', () => {
    const world = emptySky();
    const roundsPerTick: number[] = [];
    for (let tick = 0; tick < 60; tick++) {
      const before = world.bullets.length;
      stepGun(world, world.player, 'player', TWIN_GUN, true, []);
      roundsPerTick.push(world.bullets.length - before);
    }
    // Rounds leave in pairs, on the ticks the plain cannon would have fired.
    expect(roundsPerTick.filter((rounds) => rounds !== 0)).toEqual(new Array(12).fill(2));
    expect(roundsPerTick.indexOf(2)).toBe(0);
    expect(roundsPerTick.indexOf(2, 1)).toBe(TWIN_GUN.intervalTicks);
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

  it('a twin cannon sends a round from each side of the nose', () => {
    const world = emptySky();
    const { player } = world;
    player.x = 40;
    player.y = -25;
    player.heading = 0.5;
    const events: SimEvent[] = [];
    fireGun(world, player, 'player', TWIN_GUN, events);

    expect(world.bullets).toHaveLength(2);
    const cos = Math.cos(player.heading);
    const sin = Math.sin(player.heading);
    world.bullets.forEach((round, index) => {
      // Seen from the jet: how far ahead of its centre the round starts, and how far right of its nose.
      const dx = round.x - player.x;
      const dy = round.y - player.y;
      expect(dx * cos + dy * sin).toBeCloseTo(TWIN_GUN.muzzleOffset, 9);
      expect(-dx * sin + dy * cos).toBeCloseTo(TWIN_GUN.barrels[index] ?? Number.NaN, 9);

      expect(Math.hypot(round.vx, round.vy)).toBeCloseTo(TWIN_GUN.speed, 9);
      const direction = Math.atan2(round.vy, round.vx);
      expect(Math.abs(direction - player.heading)).toBeLessThanOrEqual(TWIN_GUN.spread + 1e-9);
      expect(round.team).toBe('player');
      expect(round.ticksLeft).toBe(TWIN_GUN.lifeTicks);
      // Each round is reported where it left its barrel.
      expect(events[index]).toMatchObject({ type: 'shot', team: 'player', x: round.x, y: round.y });
    });
    expect(events).toHaveLength(2);
    expect(player.gunCooldown).toBe(TWIN_GUN.intervalTicks);
  });

  it('aims each barrel of a twin cannon by itself', () => {
    const world = emptySky();
    for (let shot = 0; shot < 100; shot++) {
      world.bullets = [];
      fireGun(world, world.player, 'player', TWIN_GUN, []);
      const [left, right] = world.bullets;
      if (!left || !right) throw new Error('a twin shot is two rounds');
      expect(Math.atan2(left.vy, left.vx)).not.toBe(Math.atan2(right.vy, right.vx));
    }
  });

  it('draws one random number for each barrel, so the plain cannon still draws one a shot', () => {
    const plain = emptySky(9);
    const twin = cloneWorld(plain);
    const twice = cloneWorld(plain);
    fireGun(plain, plain.player, 'player', PLAYER_GUN, []);
    fireGun(twin, twin.player, 'player', TWIN_GUN, []);
    fireGun(twice, twice.player, 'player', PLAYER_GUN, []);
    fireGun(twice, twice.player, 'player', PLAYER_GUN, []);

    expect(twin.rng).not.toEqual(plain.rng);
    expect(twin.rng).toEqual(twice.rng);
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

  it('both rounds of a twin shot hit a bandit that is dead ahead', () => {
    const world = emptySky();
    const bandit = makeBandit({ x: 300, y: 0 });
    world.bandits.push(bandit);
    fireGun(world, world.player, 'player', TWIN_GUN, []);

    for (let tick = 0; tick < 30 && world.bullets.length > 0; tick++) {
      stepBullets(world, []);
    }
    expect(bandit.hp).toBe(BANDIT_HP - 2);
    expect(world.bullets).toHaveLength(0);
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

  it('hits the first bandit on its path, whatever order the bandits are in', () => {
    for (const nearFirst of [true, false]) {
      const world = emptySky();
      // Both are within reach of one tick of flight from the origin.
      const near = makeBandit({ id: 1, x: 17, y: 0 });
      const far = makeBandit({ id: 2, x: 30, y: 0 });
      world.bandits.push(...(nearFirst ? [near, far] : [far, near]));
      world.bullets.push({
        x: 0,
        y: 0,
        vx: PLAYER_GUN.speed,
        vy: 0,
        ticksLeft: 10,
        team: 'player',
      });

      stepBullets(world, []);
      expect(near.hp, `near bandit, listed ${nearFirst ? 'first' : 'second'}`).toBe(BANDIT_HP - 1);
      expect(far.hp, `far bandit, listed ${nearFirst ? 'second' : 'first'}`).toBe(BANDIT_HP);
    }
  });

  it('lets a player round pass through the player', () => {
    const world = emptySky();
    // Fired from behind the player, straight through it.
    const round = {
      x: -40,
      y: 0,
      vx: PLAYER_GUN.speed,
      vy: 0,
      ticksLeft: 10,
      team: 'player',
    } as const;
    world.bullets.push({ ...round });

    for (let tick = 0; tick < 5; tick++) stepBullets(world, []);
    // The round really did cross the player: it is in flight on the far side.
    expect(world.bullets).toHaveLength(1);
    expect(world.bullets[0]?.x).toBeGreaterThan(PLAYER_AIRFRAME.radius);
    expect(world.player.hp).toBe(PLAYER_MAX_HP);
  });

  it('lets a bandit round pass through another bandit', () => {
    const world = emptySky();
    const bandit = makeBandit({ x: 300, y: 0 });
    world.bandits.push(bandit);
    world.bullets.push({
      x: 100,
      y: 0,
      vx: BANDIT_GUN.speed,
      vy: 0,
      ticksLeft: 54,
      team: 'bandit',
    });

    for (let tick = 0; tick < 40; tick++) stepBullets(world, []);
    expect(world.bullets).toHaveLength(1);
    expect(world.bullets[0]?.x).toBeGreaterThan(bandit.x + BANDIT_AIRFRAME.radius);
    expect(bandit.hp).toBe(BANDIT_HP);
  });

  it('counts a target that flew across the round during the tick', () => {
    // A bandit round flying east while the player flies south across its path.
    // The round ends the tick more than a radius from where the player ends
    // up, but on the way the two were closer than that.
    const scene = (): World => {
      const world = emptySky();
      world.player.x = 0;
      world.player.y = 18;
      world.bullets.push({
        x: -12,
        y: 0,
        vx: BANDIT_GUN.speed,
        vy: 0,
        ticksLeft: 10,
        team: 'bandit',
      });
      return world;
    };

    const moved = scene();
    stepBullets(moved, [], { rounds: 1, missiles: 0, player: { x: 0, y: 11 }, bandits: [] });
    expect(moved.player.hp).toBe(PLAYER_MAX_HP - 1);
    expect(moved.bullets).toHaveLength(0);

    // The same ending with a player that stood still all tick is a miss.
    const still = scene();
    stepBullets(still, []);
    expect(still.player.hp).toBe(PLAYER_MAX_HP);
    expect(still.bullets).toHaveLength(1);
  });

  it('does not count a target that only arrives where the round used to be', () => {
    // A bandit flying north ends the tick within a radius of where a player
    // round started it. By then the round is long gone.
    const scene = (): World => {
      const world = emptySky();
      world.bandits.push(makeBandit({ x: 0, y: 15, heading: -Math.PI / 2 }));
      world.bullets.push({
        x: 0,
        y: 0,
        vx: PLAYER_GUN.speed,
        vy: 0,
        ticksLeft: 10,
        team: 'player',
      });
      return world;
    };

    const moved = scene();
    stepBullets(moved, [], {
      rounds: 1,
      missiles: 0,
      player: moved.player,
      bandits: [{ x: 0, y: 21.4 }],
    });
    expect(moved.bandits[0]?.hp).toBe(BANDIT_HP);
    expect(moved.bullets).toHaveLength(1);

    // A bandit that was there all along is hit.
    const still = scene();
    stepBullets(still, []);
    expect(still.bandits[0]?.hp).toBe(BANDIT_HP - 1);
  });

  it('leaves alone a round that was fired during the tick', () => {
    const world = emptySky();
    world.bandits.push(makeBandit({ x: 40, y: 0 }));
    world.bullets.push({ x: 30, y: 0, vx: PLAYER_GUN.speed, vy: 0, ticksLeft: 10, team: 'player' });

    // No round was in the air when the tick began, so this one has not flown yet.
    stepBullets(world, [], {
      rounds: 0,
      missiles: 0,
      player: world.player,
      bandits: world.bandits,
    });
    expect(world.bullets).toEqual([
      { x: 30, y: 0, vx: PLAYER_GUN.speed, vy: 0, ticksLeft: 10, team: 'player' },
    ]);
    expect(world.bandits[0]?.hp).toBe(BANDIT_HP);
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

  it('a shield takes the blow in place of the hull', () => {
    const world = emptySky();
    world.player.shield = SHIELD_POINTS;
    const events: SimEvent[] = [];
    damagePlayer(world, 1, events);

    expect(world.player.shield).toBe(SHIELD_POINTS - 1);
    expect(world.player.hp).toBe(PLAYER_MAX_HP);
    // The hull was not touched, so there is no hull hit to report.
    expect(events).toEqual([{ type: 'shield-hit', x: 0, y: 0 }]);
  });

  it('a blow bigger than the shield goes through to the hull', () => {
    const world = emptySky();
    world.player.shield = 1;
    const events: SimEvent[] = [];
    damagePlayer(world, RAM_DAMAGE, events);

    expect(world.player.shield).toBe(0);
    expect(world.player.hp).toBe(PLAYER_MAX_HP - (RAM_DAMAGE - 1));
    expect(events.map((event) => event.type)).toEqual(['shield-hit', 'hit']);
  });

  it('a shield can save a jet that is down to its last hull point', () => {
    const world = emptySky();
    world.player.hp = 1;
    world.player.shield = SHIELD_POINTS;
    for (let hit = 0; hit < SHIELD_POINTS; hit++) damagePlayer(world, 1, []);
    expect(world.player.hp).toBe(1);
    expect(world.player.shield).toBe(0);

    const events: SimEvent[] = [];
    damagePlayer(world, 1, events);
    expect(world.player.hp).toBe(0);
    expect(events.map((event) => event.type)).toEqual(['hit', 'destroyed']);
  });

  it('a jet keeps its boosts while it is only damaged, and loses them when it is destroyed', () => {
    const world = emptySky();
    world.player.boosts = { twin: 300, agility: 40 };
    for (let hit = 0; hit < PLAYER_MAX_HP - 1; hit++) damagePlayer(world, 1, []);
    expect(world.player.hp).toBe(1);
    expect(world.player.boosts).toEqual({ twin: 300, agility: 40 });

    damagePlayer(world, 1, []);
    expect(world.player.hp).toBe(0);
    expect(world.player.boosts).toEqual({ twin: 0, agility: 0 });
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

  it('a round leaves the muzzle at the end of a tick and flies from the next one', () => {
    const world = emptySky();
    const { player } = world;
    step(world, { ...HANDS_OFF, fire: true });

    const round = world.bullets[0];
    if (!round) throw new Error('no round was fired');
    expect(round.x).toBeCloseTo(player.x + PLAYER_GUN.muzzleOffset, 9);
    expect(round.y).toBeCloseTo(player.y, 9);
    expect(round.ticksLeft).toBe(PLAYER_GUN.lifeTicks);

    const { x, y } = round;
    step(world, HANDS_OFF);
    expect(Math.hypot(round.x - x, round.y - y)).toBeCloseTo(PLAYER_GUN.speed * DT, 9);
    expect(round.ticksLeft).toBe(PLAYER_GUN.lifeTicks - 1);
  });

  it('judges a hit on where the jet was during the tick, not only where it ends up', () => {
    const world = emptySky();
    const { player } = world;
    const flatOut = { ...HANDS_OFF, throttle: 1 };
    // Flying south (+y) at top speed, so it covers a known 7 u this tick.
    player.heading = Math.PI / 2;
    player.speed = PLAYER_AIRFRAME.maxSpeed;
    player.throttle = 1;
    const after = cloneWorld(world);
    step(after, flatOut);
    const flown = after.player.y - player.y;
    expect(flown).toBeCloseTo(PLAYER_AIRFRAME.maxSpeed * DT, 9);

    // A bandit round flying east that crosses just behind the jet.
    const stride = BANDIT_GUN.speed * DT;
    world.bullets.push({
      x: -14,
      y: -9,
      vx: BANDIT_GUN.speed,
      vy: 0,
      ticksLeft: 10,
      team: 'bandit',
    });
    // Measured from where the jet ends the tick, the round never comes within reach...
    expect(Math.hypot(-14 + stride, -9 - flown)).toBeGreaterThan(PLAYER_AIRFRAME.radius);

    // ...but they were closer than that on the way, and step() sees it.
    const events = step(world, flatOut);
    expect(player.hp).toBe(PLAYER_MAX_HP - 1);
    expect(events).toContainEqual({ type: 'hit', team: 'player', x: player.x, y: player.y });
  });

  it('ignores a trigger value that is not exactly true', () => {
    const world = emptySky();
    const sloppy = { ...HANDS_OFF, fire: 1 as unknown as boolean };
    for (let tick = 0; tick < 30; tick++) step(world, sloppy);
    expect(world.bullets).toHaveLength(0);
  });
});
