import { describe, expect, it } from 'vitest';
import {
  ARMOUR_MAX_HP,
  PICKUP_DROP_CHANCE,
  PICKUP_LIFE_TICKS,
  PICKUP_REACH,
  PICKUP_WEIGHTS,
  PLAYER_MAX_HP,
  REPAIR_HP,
  SCORE_PER_PICKUP,
  SHIELD_POINTS,
} from './config';
import { PICKUP_KINDS, dropPickup, isUseful, stepPickups } from './pickups';
import { emptySky, makePickup } from './testing';
import type { PickupKind, SimEvent, World } from './types';
import { cloneWorld } from './world';

/** A jet with hull missing, room for armour and no shield: it has a use for every kind. */
function needy(seed = 1): World {
  const world = emptySky(seed);
  world.player.hp = PLAYER_MAX_HP - 1;
  return world;
}

/** A jet with all the armour, hull and shield it can carry: it has a use for nothing. */
function sated(seed = 1): World {
  const world = emptySky(seed);
  world.player.maxHp = ARMOUR_MAX_HP;
  world.player.hp = ARMOUR_MAX_HP;
  world.player.shield = SHIELD_POINTS;
  return world;
}

/** How many pickups of each kind are afloat. */
function countKinds(world: World): Record<PickupKind, number> {
  const counts: Record<PickupKind, number> = { repair: 0, armour: 0, shield: 0 };
  for (const pickup of world.pickups) counts[pickup.kind] += 1;
  return counts;
}

describe('isUseful', () => {
  it('wants a repair only while hull is missing', () => {
    const world = emptySky();
    expect(isUseful(world, 'repair')).toBe(false);
    world.player.hp -= 1;
    expect(isUseful(world, 'repair')).toBe(true);
  });

  it('wants armour until the hull is as big as armour can make it', () => {
    const world = emptySky();
    expect(isUseful(world, 'armour')).toBe(true);
    world.player.maxHp = ARMOUR_MAX_HP;
    expect(isUseful(world, 'armour')).toBe(false);
  });

  it('wants a shield unless the shield is full', () => {
    const world = emptySky();
    expect(isUseful(world, 'shield')).toBe(true);
    world.player.shield = SHIELD_POINTS - 1;
    expect(isUseful(world, 'shield')).toBe(true);
    world.player.shield = SHIELD_POINTS;
    expect(isUseful(world, 'shield')).toBe(false);
  });

  it('knows every kind there is a weight for', () => {
    expect([...PICKUP_KINDS].sort()).toEqual(Object.keys(PICKUP_WEIGHTS).sort());
  });
});

describe('dropPickup', () => {
  it('leaves a pickup about as often as the drop chance says', () => {
    const world = needy();
    const trials = 2000;
    for (let trial = 0; trial < trials; trial++) dropPickup(world, 0, 0, false, []);

    const share = world.pickups.length / trials;
    expect(share).toBeGreaterThan(PICKUP_DROP_CHANCE - 0.05);
    expect(share).toBeLessThan(PICKUP_DROP_CHANCE + 0.05);
  });

  it('always leaves one when told it is certain', () => {
    const world = needy();
    for (let trial = 0; trial < 200; trial++) dropPickup(world, 0, 0, true, []);
    expect(world.pickups).toHaveLength(200);
  });

  it('gives the same kind, for the same rolls, whether the drop was lucky or certain', () => {
    let lucky = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const byLuck = needy(seed);
      const byRight = cloneWorld(byLuck);
      dropPickup(byLuck, 0, 0, false, []);
      dropPickup(byRight, 0, 0, true, []);

      expect(byRight.pickups).toHaveLength(1);
      if (byLuck.pickups.length === 0) continue;
      lucky += 1;
      expect(byRight).toEqual(byLuck);
    }
    // The comparison above must have had something to compare.
    expect(lucky).toBeGreaterThan(5);
  });

  it('puts the pickup where the bandit went down, with a full life and its own id', () => {
    const world = needy();
    const firstId = world.nextId;
    const events: SimEvent[] = [];
    dropPickup(world, 120, -40, true, events);
    dropPickup(world, -300, 75, true, events);

    expect(world.pickups.map(({ id, x, y, ticksLeft }) => ({ id, x, y, ticksLeft }))).toEqual([
      { id: firstId, x: 120, y: -40, ticksLeft: PICKUP_LIFE_TICKS },
      { id: firstId + 1, x: -300, y: 75, ticksLeft: PICKUP_LIFE_TICKS },
    ]);
    expect(world.nextId).toBe(firstId + 2);
    expect(events).toEqual(
      world.pickups.map(({ kind, x, y }) => ({ type: 'pickup-dropped', kind, x, y })),
    );
  });

  it('offers the kinds in proportion to their weights', () => {
    const world = needy();
    const trials = 3000;
    for (let trial = 0; trial < trials; trial++) dropPickup(world, 0, 0, true, []);

    const counts = countKinds(world);
    const totalWeight = PICKUP_KINDS.reduce((sum, kind) => sum + PICKUP_WEIGHTS[kind], 0);
    for (const kind of PICKUP_KINDS) {
      const expected = PICKUP_WEIGHTS[kind] / totalWeight;
      expect(Math.abs(counts[kind] / trials - expected), kind).toBeLessThan(0.04);
    }
  });

  it('only offers kinds the jet has a use for', () => {
    const fullHull = emptySky();
    const fullArmour = needy();
    fullArmour.player.maxHp = ARMOUR_MAX_HP;
    const fullShield = needy();
    fullShield.player.shield = SHIELD_POINTS;

    const cases: [World, PickupKind][] = [
      [fullHull, 'repair'],
      [fullArmour, 'armour'],
      [fullShield, 'shield'],
    ];
    for (const [world, unwanted] of cases) {
      for (let trial = 0; trial < 300; trial++) dropPickup(world, 0, 0, true, []);
      const counts = countKinds(world);
      for (const kind of PICKUP_KINDS) {
        if (kind === unwanted) expect(counts[kind], `${kind}, not wanted`).toBe(0);
        else expect(counts[kind], `${kind}, wanted`).toBeGreaterThan(0);
      }
    }
  });

  it('leaves nothing when the jet has a use for nothing', () => {
    const world = sated();
    const events: SimEvent[] = [];
    for (let trial = 0; trial < 50; trial++) dropPickup(world, 0, 0, true, events);
    expect(world.pickups).toEqual([]);
    expect(events).toEqual([]);
  });

  it('leaves nothing, and rolls nothing, once the player is destroyed', () => {
    const world = needy();
    world.player.hp = 0;
    const before = cloneWorld(world);
    const events: SimEvent[] = [];
    dropPickup(world, 0, 0, true, events);
    expect(world).toEqual(before);
    expect(events).toEqual([]);
  });
});

describe('stepPickups', () => {
  it('hands over a pickup the jet has come within reach of, and no sooner', () => {
    const world = needy();
    world.pickups.push(makePickup({ x: PICKUP_REACH + 0.5, y: 0 }));
    const events: SimEvent[] = [];
    stepPickups(world, events);
    expect(world.pickups).toHaveLength(1);
    expect(events).toEqual([]);

    world.player.x = 0.5;
    stepPickups(world, events);
    expect(world.pickups).toEqual([]);
    expect(events).toEqual([{ type: 'pickup-taken', kind: 'repair', x: PICKUP_REACH + 0.5, y: 0 }]);
  });

  it('a repair gives hull back, but never more than the jet can hold', () => {
    const world = emptySky();
    world.player.hp = 1;
    world.pickups.push(makePickup({ kind: 'repair' }));
    stepPickups(world, []);
    expect(world.player.hp).toBe(1 + REPAIR_HP);

    world.player.hp = PLAYER_MAX_HP - 1;
    world.pickups.push(makePickup({ kind: 'repair' }));
    stepPickups(world, []);
    expect(world.player.hp).toBe(PLAYER_MAX_HP);
    expect(world.player.maxHp).toBe(PLAYER_MAX_HP);
  });

  it('armour adds a hull point and fills it, up to a limit', () => {
    const world = emptySky();
    world.player.hp = 3;
    world.pickups.push(makePickup({ kind: 'armour' }));
    stepPickups(world, []);
    expect(world.player.maxHp).toBe(PLAYER_MAX_HP + 1);
    expect(world.player.hp).toBe(4);

    world.player.maxHp = ARMOUR_MAX_HP;
    world.pickups.push(makePickup({ kind: 'armour' }));
    stepPickups(world, []);
    expect(world.player.maxHp).toBe(ARMOUR_MAX_HP);
    expect(world.player.hp).toBe(4);
    // It is still collected.
    expect(world.pickups).toEqual([]);
  });

  it('a shield fills the shield and never overfills it', () => {
    const world = emptySky();
    for (const shield of [0, 1, SHIELD_POINTS]) {
      world.player.shield = shield;
      world.pickups.push(makePickup({ kind: 'shield' }));
      stepPickups(world, []);
      expect(world.player.shield).toBe(SHIELD_POINTS);
    }
    expect(world.player.hp).toBe(PLAYER_MAX_HP);
  });

  it('scores every pickup, and collects all that are in reach at once', () => {
    const world = needy();
    world.pickups.push(
      makePickup({ id: 7, kind: 'shield', x: 10, y: 0 }),
      makePickup({ id: 8, kind: 'repair', x: 0, y: -10 }),
      makePickup({ id: 9, kind: 'armour', x: 900, y: 0 }),
    );
    const events: SimEvent[] = [];
    stepPickups(world, events);

    expect(world.score).toBe(2 * SCORE_PER_PICKUP);
    expect(world.pickups.map((pickup) => pickup.id)).toEqual([9]);
    expect(events.map((event) => event.type)).toEqual(['pickup-taken', 'pickup-taken']);
    expect(world.player.shield).toBe(SHIELD_POINTS);
    expect(world.player.hp).toBe(PLAYER_MAX_HP);
  });

  it('a pickup floats for exactly its life, then sinks without a trace', () => {
    const world = needy();
    world.pickups.push(makePickup({ x: 5000, y: 0 }));
    const events: SimEvent[] = [];
    for (let tick = 1; tick < PICKUP_LIFE_TICKS; tick++) stepPickups(world, events);
    expect(world.pickups.map((pickup) => pickup.ticksLeft)).toEqual([1]);

    stepPickups(world, events);
    expect(world.pickups).toEqual([]);
    expect(events).toEqual([]);
    expect(world.score).toBe(0);
  });

  it('a wreck collects nothing', () => {
    const world = needy();
    world.player.hp = 0;
    world.pickups.push(makePickup());
    const events: SimEvent[] = [];
    stepPickups(world, events);

    expect(events).toEqual([]);
    expect(world.score).toBe(0);
    expect(world.player.hp).toBe(0);
    expect(world.pickups.map((pickup) => pickup.ticksLeft)).toEqual([PICKUP_LIFE_TICKS - 1]);
  });
});
