import { describe, expect, it } from 'vitest';
import { BOOST_KINDS } from './boosts';
import {
  ARMOUR_MAX_HP,
  BANDIT_AIRFRAME,
  BANDIT_HP,
  BOOST_TICKS,
  CRUISE_THROTTLE,
  DT,
  MAX_BANDITS,
  MISSILE,
  MISSILE_CAPACITY,
  MISSILE_LOADOUT,
  PICKUP_DROP_CHANCE,
  PLAYER_AIRFRAME,
  PLAYER_GUN,
  PLAYER_MAX_HP,
  RAM_DAMAGE,
  RAM_DISTANCE,
  REPAIR_HP,
  SCORE_PER_KILL,
  SCORE_PER_PICKUP,
  SCORE_PER_WAVE,
  SHIELD_POINTS,
  ticks,
} from './config';
import { turnRateLimit } from './flight';
import { createRng, nextFloat, nextRange } from './rng';
import { HANDS_OFF, emptySky, makeBandit, makePickup } from './testing';
import type { Aircraft, Controls, SimEvent, World } from './types';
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
        launch: nextFloat(rng) < 0.5,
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
      expect(player.maxHp).toBe(PLAYER_MAX_HP);
      expect(player.shield).toBe(0);
      expect(player.boosts).toEqual({ twin: 0, agility: 0 });
      expect(player.missiles).toBe(MISSILE_LOADOUT);
      expect(player.launchHeld).toBe(false);
      expect(isOver(world)).toBe(false);
    }
  });

  it('starts with an empty sky and nothing on the scoreboard', () => {
    const world = createWorld(6);
    expect(world.bandits).toEqual([]);
    expect(world.bullets).toEqual([]);
    expect(world.missiles).toEqual([]);
    expect(world.pickups).toEqual([]);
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
    // The copy has to carry bandits, rounds and a missile in flight, a pickup
    // afloat and the generator's state.
    expect(original.bandits.length).toBeGreaterThan(0);
    expect(original.bullets.length).toBeGreaterThan(0);
    expect(original.missiles.length).toBeGreaterThan(0);
    expect(original.pickups.length).toBeGreaterThan(0);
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
      let pickupsDropped = 0;
      let pickupsTaken = 0;
      let missilesLaunched = 0;
      let missilesSpent = 0;

      for (const controls of scriptedControls(seed + 100, ticks(90))) {
        const carried = world.player.missiles;
        const events = step(world, controls);
        const launchedNow = events.filter((event) => event.type === 'missile-launched').length;
        // At most one missile leaves in a step, and it comes off the jet's rails.
        expect(launchedNow).toBeLessThanOrEqual(1);
        const collectedNow = events.some(
          (event) => event.type === 'pickup-taken' && event.kind === 'missiles',
        );
        if (!collectedNow) expect(world.player.missiles).toBe(carried - launchedNow);

        for (const event of events) {
          if (event.type === 'missile-launched') missilesLaunched += 1;
          if (event.type === 'missile-spent') missilesSpent += 1;
          if (event.type === 'destroyed' && event.team === 'bandit') kills += 1;
          if (event.type === 'destroyed' && event.team === 'player') playerDestroyed += 1;
          if (event.type === 'wave-cleared') wavesCleared += 1;
          if (event.type === 'pickup-dropped') pickupsDropped += 1;
          if (event.type === 'pickup-taken') pickupsTaken += 1;
          if (event.type === 'wave-started') {
            wavesStarted += 1;
            expect(event.wave).toBe(wavesStarted);
          }
        }

        const { player } = world;
        expect(player.hp).toBeGreaterThanOrEqual(0);
        expect(player.hp).toBeLessThanOrEqual(player.maxHp);
        expect(player.maxHp).toBeGreaterThanOrEqual(PLAYER_MAX_HP);
        expect(player.maxHp).toBeLessThanOrEqual(ARMOUR_MAX_HP);
        expect(player.shield).toBeGreaterThanOrEqual(0);
        expect(player.shield).toBeLessThanOrEqual(SHIELD_POINTS);
        for (const kind of BOOST_KINDS) {
          expect(player.boosts[kind]).toBeGreaterThanOrEqual(0);
          expect(player.boosts[kind]).toBeLessThanOrEqual(BOOST_TICKS[kind]);
        }
        expect(player.missiles).toBeGreaterThanOrEqual(0);
        expect(player.missiles).toBeLessThanOrEqual(MISSILE_CAPACITY);
        expect(world.bandits.length).toBeLessThanOrEqual(MAX_BANDITS);
        for (const bandit of world.bandits) {
          // Destroyed bandits are gone by the end of the step.
          expect(bandit.hp).toBeGreaterThan(0);
          expect(bandit.hp).toBeLessThanOrEqual(BANDIT_HP);
        }
        for (const bullet of world.bullets) {
          expect(bullet.ticksLeft).toBeGreaterThan(0);
        }
        for (const pickup of world.pickups) {
          expect(pickup.ticksLeft).toBeGreaterThan(0);
        }
        for (const missile of world.missiles) {
          expect(missile.ticksLeft).toBeGreaterThan(0);
          expect(missile.speed).toBeLessThanOrEqual(MISSILE.maxSpeed);
          // It chases a bandit that is in the sky, or nothing.
          if (missile.targetId !== 0) {
            expect(world.bandits.map((bandit) => bandit.id)).toContain(missile.targetId);
          }
        }
        // No missile is in the air that did not leave the jet, and none flies on from a wreck.
        expect(world.missiles.length).toBeLessThanOrEqual(missilesLaunched - missilesSpent);
        // Bandits, pickups and missiles share one run of ids.
        const ids = [...world.bandits, ...world.pickups, ...world.missiles].map(
          (thing) => thing.id,
        );
        expect(new Set(ids).size).toBe(ids.length);
        // No pickup is collected that was not dropped, and at most one is dropped per kill.
        expect(pickupsTaken + world.pickups.length).toBeLessThanOrEqual(pickupsDropped);
        expect(pickupsDropped).toBeLessThanOrEqual(kills);
        expect(world.kills).toBe(kills);
        expect(world.wave).toBe(wavesStarted);
        expect(world.score).toBe(
          kills * SCORE_PER_KILL + wavesCleared * SCORE_PER_WAVE + pickupsTaken * SCORE_PER_PICKUP,
        );
        expect(playerDestroyed).toBe(isOver(world) ? 1 : 0);
      }
      // The flight put the missiles to the test.
      expect(missilesLaunched, `seed ${seed}`).toBeGreaterThan(0);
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
    // The bandit may also leave a pickup, which is not what this test is about.
    const types = events.map((event) => event.type).filter((type) => type !== 'pickup-dropped');
    expect(types).toEqual(['hit', 'destroyed', 'hit']);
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
    // The dead do not get repaired for clearing the wave, and are left nothing to collect.
    expect(world.player.hp).toBe(0);
    expect(world.pickups).toEqual([]);
  });

  it('the last bandit of a wave always leaves a pickup where it went down', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const world = emptySky(seed);
      world.bandits.push(makeBandit({ x: 10, y: 0, mode: 'extend', modeTicks: 500 }));

      const events = step(world, HANDS_OFF);
      const wreck = events.find((event) => event.type === 'destroyed');
      if (wreck?.type !== 'destroyed') throw new Error('no bandit was destroyed');
      expect(world.pickups).toHaveLength(1);
      expect(world.pickups[0]).toMatchObject({ x: wreck.x, y: wreck.y });
      // The wave is paid for first, so the pickup is chosen for the jet as it then is.
      expect(events.map((event) => event.type)).toEqual([
        'hit',
        'destroyed',
        'hit',
        'wave-cleared',
        'pickup-dropped',
      ]);
    }
  });

  it('a bandit that is not the last of its wave leaves a pickup only some of the time', () => {
    const flights = 200;
    let left = 0;
    for (let seed = 1; seed <= flights; seed++) {
      const world = emptySky(seed);
      world.bandits.push(
        makeBandit({ id: 1, x: 10, y: 0, mode: 'extend', modeTicks: 500 }),
        makeBandit({ id: 2, x: 0, y: 1200, mode: 'extend', modeTicks: 500 }),
      );
      step(world, HANDS_OFF);
      expect(world.bandits.map((bandit) => bandit.id)).toEqual([2]);
      left += world.pickups.length;
    }
    expect(left / flights).toBeGreaterThan(PICKUP_DROP_CHANCE - 0.1);
    expect(left / flights).toBeLessThan(PICKUP_DROP_CHANCE + 0.1);
  });

  it('hands the jet a pickup it flies through', () => {
    const world = emptySky();
    world.player.hp = 2;
    world.pickups.push(makePickup({ kind: 'repair', x: 150, y: 0 }));

    const taken: SimEvent[] = [];
    for (let tick = 0; tick < ticks(1) && taken.length === 0; tick++) {
      taken.push(...step(world, HANDS_OFF).filter((event) => event.type === 'pickup-taken'));
    }
    expect(taken).toEqual([{ type: 'pickup-taken', kind: 'repair', x: 150, y: 0 }]);
    expect(world.player.hp).toBe(2 + REPAIR_HP);
    expect(world.pickups).toEqual([]);
    expect(world.score).toBe(SCORE_PER_PICKUP);
  });
});

describe('boosts', () => {
  const FIRING: Controls = { ...HANDS_OFF, fire: true };
  const HARD_RIGHT: Controls = { turn: 1, throttle: 1, fire: false };

  /** How many rounds the player's cannon sent off in one step. */
  function roundsFired(events: readonly SimEvent[]): number {
    return events.filter((event) => event.type === 'shot' && event.team === 'player').length;
  }

  it('a twin cannon fires in pairs from the tick after it is collected, for exactly as long as it lasts', () => {
    const world = emptySky();
    world.pickups.push(makePickup({ kind: 'twin', x: 0, y: 0 }));

    // The jet fires before it reaches the pickup: this shot is still a single round.
    expect(roundsFired(step(world, FIRING))).toBe(1);
    expect(world.pickups).toEqual([]);
    expect(world.player.boosts.twin).toBe(BOOST_TICKS.twin);

    let pairs = 0;
    for (let tick = 0; tick < BOOST_TICKS.twin; tick++) {
      const rounds = roundsFired(step(world, FIRING));
      expect([0, 2]).toContain(rounds);
      if (rounds === 2) pairs += 1;
    }
    expect(pairs).toBe(Math.floor(BOOST_TICKS.twin / PLAYER_GUN.intervalTicks));
    expect(world.player.boosts.twin).toBe(0);

    // The boost is over: one round a shot again, at the same rate.
    const after: number[] = [];
    for (let tick = 0; tick < ticks(1); tick++) {
      after.push(roundsFired(step(world, FIRING)));
    }
    expect(after.filter((rounds) => rounds !== 0)).toEqual(new Array(12).fill(1));
  });

  it('agility turns the jet in a tighter circle, and brings it round faster', () => {
    const plain = emptySky();
    const agile = emptySky();
    agile.player.boosts.agility = BOOST_TICKS.agility;

    // Long enough for both to settle into a steady turn, and shorter than the boost.
    const flown = ticks(6);
    expect(flown).toBeLessThan(BOOST_TICKS.agility);
    let plainTurned = 0;
    let agileTurned = 0;
    for (let tick = 0; tick < flown; tick++) {
      step(plain, HARD_RIGHT);
      step(agile, HARD_RIGHT);
      plainTurned += plain.player.turnRate * DT;
      agileTurned += agile.player.turnRate * DT;
    }

    const radius = (jet: Aircraft): number => jet.speed / jet.turnRate;
    expect(radius(agile.player)).toBeLessThan(radius(plain.player) * 0.85);
    expect(agileTurned).toBeGreaterThan(plainTurned * 1.15);
  });

  it('when agility runs out in the middle of a turn, the jet is back inside its plain limits at once', () => {
    const world = emptySky();
    const { player } = world;
    player.boosts.agility = ticks(2);
    for (let tick = 0; tick < ticks(2); tick++) step(world, HARD_RIGHT);
    expect(player.boosts.agility).toBe(0);
    // It is turning harder than the plain jet can, so the next step has something to undo.
    expect(player.turnRate).toBeGreaterThan(turnRateLimit(PLAYER_AIRFRAME, player.speed));

    step(world, HARD_RIGHT);
    expect(player.turnRate).toBeLessThanOrEqual(turnRateLimit(PLAYER_AIRFRAME, player.speed));
    expect(player.speed).toBeGreaterThanOrEqual(PLAYER_AIRFRAME.stallSpeed);
  });

  it('one boost does nothing for the other', () => {
    const twin = emptySky();
    twin.player.boosts.twin = BOOST_TICKS.twin;
    const plain = emptySky();
    // Flown the same way without firing, a jet with the twin cannon goes exactly where a plain one does.
    for (let tick = 0; tick < ticks(2); tick++) {
      step(twin, HARD_RIGHT);
      step(plain, HARD_RIGHT);
    }
    expect({ ...twin.player, boosts: null }).toEqual({ ...plain.player, boosts: null });

    // And an agile jet still fires one round a shot.
    const agile = emptySky();
    agile.player.boosts.agility = BOOST_TICKS.agility;
    expect(roundsFired(step(agile, FIRING))).toBe(1);
  });
});

describe('missiles', () => {
  const PRESSING: Controls = { ...HANDS_OFF, launch: true };

  /** A bandit coming straight at the jet, and another far off so that the wave is not over. */
  function twoBandits(): World {
    const world = emptySky();
    world.bandits.push(
      makeBandit({ id: 50, x: 700, y: 0, heading: Math.PI }),
      makeBandit({ id: 51, x: 0, y: 1300 }),
    );
    return world;
  }

  it('a press of the button sends a missile, which flies from the next tick', () => {
    const world = twoBandits();
    const events = step(world, PRESSING);
    expect(events.filter((event) => event.type === 'missile-launched')).toHaveLength(1);
    expect(world.player.missiles).toBe(MISSILE_LOADOUT - 1);
    // It has left its rail and not yet flown.
    expect(world.missiles.map((missile) => missile.ticksLeft)).toEqual([MISSILE.lifeTicks]);
    expect(world.missiles.map((missile) => missile.targetId)).toEqual([50]);

    // The button is still down: no second missile, and the first is on its way.
    const next = step(world, PRESSING);
    expect(next.filter((event) => event.type === 'missile-launched')).toEqual([]);
    expect(world.player.missiles).toBe(MISSILE_LOADOUT - 1);
    expect(world.missiles.map((missile) => missile.ticksLeft)).toEqual([MISSILE.lifeTicks - 1]);
  });

  it('the missile runs its bandit down, and the kill counts like any other', () => {
    const world = twoBandits();
    step(world, PRESSING);

    const wrecks: SimEvent[] = [];
    for (let tick = 0; tick < MISSILE.lifeTicks && world.missiles.length > 0; tick++) {
      wrecks.push(...step(world, HANDS_OFF).filter((event) => event.type === 'destroyed'));
    }
    expect(wrecks).toHaveLength(1);
    expect(wrecks[0]).toMatchObject({ team: 'bandit' });
    expect(world.bandits.map((bandit) => bandit.id)).toEqual([51]);
    expect(world.missiles).toEqual([]);
    expect(world.kills).toBe(1);
    expect(world.score).toBe(SCORE_PER_KILL);
    // The jet never fired its cannon.
    expect(world.bullets.filter((bullet) => bullet.team === 'player')).toEqual([]);
  });

  it('a second press sends a second missile, after a bandit the first is not chasing', () => {
    const world = twoBandits();
    step(world, PRESSING);
    step(world, HANDS_OFF);
    step(world, PRESSING);
    expect(world.player.missiles).toBe(MISSILE_LOADOUT - 2);
    expect(world.missiles.map((missile) => missile.targetId)).toEqual([50, 51]);
  });

  it('a world with a missile in flight continues identically from a serialised copy', () => {
    const original = twoBandits();
    step(original, PRESSING);
    for (let tick = 0; tick < 10; tick++) step(original, HANDS_OFF);
    expect(original.missiles).toHaveLength(1);
    const restored = JSON.parse(JSON.stringify(original)) as World;

    for (let tick = 0; tick < ticks(3); tick++) {
      step(original, HANDS_OFF);
      step(restored, HANDS_OFF);
    }
    expect(original.kills).toBeGreaterThan(0);
    expect(JSON.stringify(restored)).toBe(JSON.stringify(original));
  });
});

describe('once the player is destroyed', () => {
  function wreckedWorld(): World {
    // Ten seconds in: two bandits about, and a missile of the jet's in the air.
    const world = run(createWorld(19), scriptedControls(4, 620));
    expect(world.bandits.length).toBeGreaterThan(0);
    expect(world.missiles.length).toBeGreaterThan(0);
    world.player.hp = 0;
    // Whatever boosts were running stop where they were: nothing about a wreck changes.
    world.player.boosts = { twin: 100, agility: 100 };
    // It goes down with a missile on its rails and the button up.
    world.player.missiles = 1;
    world.player.launchHeld = false;
    return world;
  }

  it('the flight is over and the wreck neither flies, fires nor launches', () => {
    const world = wreckedWorld();
    // A copy all the way down: the jet's boosts are an object of their own.
    const wreck = cloneWorld(world).player;
    const playerRounds = world.bullets.filter((bullet) => bullet.team === 'player').length;
    expect(isOver(world)).toBe(true);

    for (let tick = 0; tick < 120; tick++) {
      // The missile button is pressed afresh on every other tick.
      const events = step(world, { turn: 1, throttle: 1, fire: true, launch: tick % 2 === 0 });
      expect(events.filter((event) => event.type === 'shot' && event.team === 'player')).toEqual(
        [],
      );
      expect(events.filter((event) => event.type === 'missile-launched')).toEqual([]);
      expect(events.filter((event) => event.type === 'hit' && event.team === 'player')).toEqual([]);
    }
    expect(world.player).toEqual(wreck);
    expect(world.bullets.filter((bullet) => bullet.team === 'player').length).toBeLessThanOrEqual(
      playerRounds,
    );
  });

  it('its missiles in the air fall away at once, and score nothing', () => {
    const world = wreckedWorld();
    const inTheAir = world.missiles.length;
    const { kills, score } = world;

    const events = step(world, HANDS_OFF);
    expect(events.filter((event) => event.type === 'missile-spent')).toHaveLength(inTheAir);
    expect(world.missiles).toEqual([]);
    run(world, scriptedControls(5, 240));
    expect(world.kills).toBe(kills);
    expect(world.score).toBe(score);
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
    const world = run(createWorld(19), scriptedControls(4, 620));
    // The copy is only put to the test if there is something in every part of the world.
    expect(world.bandits.length).toBeGreaterThan(0);
    expect(world.bullets.length).toBeGreaterThan(0);
    expect(world.missiles.length).toBeGreaterThan(0);
    expect(world.pickups.length).toBeGreaterThan(0);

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
