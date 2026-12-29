import { describe, expect, it } from 'vitest';
import { autopilot } from './autopilot';
import { BOOST_KINDS } from './boosts';
import { BOOST_TICKS, CRUISE_THROTTLE, PLAYER_AIRFRAME, PLAYER_MAX_HP, ticks } from './config';
import { createRng, nextRange } from './rng';
import { emptySky, makeBandit, makeMissile, makePickup } from './testing';
import type { World } from './types';
import { cloneWorld, createWorld, isOver, step } from './world';

/** Lets the autopilot fly one world until it is shot down or `seconds` pass. */
function flyOut(seed: number, seconds: number) {
  const world = createWorld(seed);
  for (let tick = 0; tick < ticks(seconds) && !isOver(world); tick++) {
    step(world, autopilot(world));
  }
  return world;
}

/** An empty sky and a jet with hull missing, so it has a use for a repair. */
function damagedInEmptySky(): World {
  const world = emptySky();
  world.player.hp = PLAYER_MAX_HP - 2;
  return world;
}

/** What the pilot does with nothing to chase and nothing to collect, at the start of a flight. */
const IDLING = { turn: 0, throttle: CRUISE_THROTTLE, fire: false, launch: false };
/** Breaking hard left, away from a collision. */
const BREAK_LEFT = { turn: -1, throttle: 1, fire: false, launch: false };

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
        expect(typeof controls.launch).toBe('boolean');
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

    // The same goes for a world with a pickup to think about.
    const clearSky = damagedInEmptySky();
    clearSky.pickups.push(makePickup({ x: 200, y: 150 }));
    const untouched = cloneWorld(clearSky);
    expect(autopilot(clearSky)).toEqual(autopilot(clearSky));
    expect(clearSky).toEqual(untouched);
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
    expect(autopilot(world)).toEqual(BREAK_LEFT);

    bandit.y = -15;
    expect(autopilot(world)).toEqual({ ...BREAK_LEFT, turn: 1 });
  });

  it('dodges away from where the bandit will be, not from where it is now', () => {
    const world = emptySky();
    // On the left now, but crossing fast to the right.
    const bandit = makeBandit({ x: 150, y: -40, heading: 2.3, speed: 300 });
    world.bandits.push(bandit);

    // Turning right, away from where the bandit is, would meet it.
    expect(autopilot(world)).toEqual(BREAK_LEFT);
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

  it('collects a pickup wherever it lies, when the sky is clear, with agility or without', () => {
    const rng = createRng(77);
    for (let trial = 0; trial < 160; trial++) {
      const world = damagedInEmptySky();
      // Every other jet has the agility boost, which changes the circle it can turn in.
      const agile = trial % 2 === 1;
      if (agile) world.player.boosts.agility = BOOST_TICKS.agility;
      const bearing = nextRange(rng, -Math.PI, Math.PI);
      const distance = nextRange(rng, 40, 700);
      world.pickups.push(
        makePickup({ x: Math.cos(bearing) * distance, y: Math.sin(bearing) * distance }),
      );

      let taken = false;
      for (let tick = 0; tick < ticks(7) && !taken; tick++) {
        const controls = autopilot(world);
        expect(controls.fire).toBe(false);
        taken = step(world, controls).some((event) => event.type === 'pickup-taken');
      }
      const where = `${distance.toFixed(0)} u away, bearing ${bearing.toFixed(2)}`;
      expect(taken, `${where}, ${agile ? 'agile' : 'plain'}`).toBe(true);
    }
  });

  it('flies on past a pickup inside its turning circle, instead of circling it', () => {
    const world = damagedInEmptySky();
    // Just off the right wing: closer than the jet can turn.
    world.pickups.push(makePickup({ x: 0, y: 60 }));
    expect(autopilot(world).turn).toBe(0);

    // Further out on the same side, a turn gets there.
    world.pickups = [makePickup({ x: 0, y: 400 })];
    expect(autopilot(world).turn).toBe(1);
  });

  it('with agility, turns straight in on a pickup the plain jet has to fly past first', () => {
    const world = damagedInEmptySky();
    // Off the right wing, inside the plain jet's turning circle but outside the agile one's.
    world.pickups.push(makePickup({ x: 0, y: 175 }));
    expect(autopilot(world).turn).toBe(0);

    world.player.boosts.agility = BOOST_TICKS.agility;
    expect(autopilot(world).turn).toBe(1);
  });

  it('goes for a boost it has a use for, and leaves alone one it has only just started', () => {
    for (const kind of BOOST_KINDS) {
      const world = emptySky();
      world.pickups.push(makePickup({ kind, x: 0, y: 400 }));
      expect(autopilot(world).turn, kind).toBe(1);

      world.player.boosts[kind] = BOOST_TICKS[kind];
      expect(autopilot(world), `${kind}, fresh`).toEqual(IDLING);
    }
  });

  it('leaves alone a pickup the jet has no use for', () => {
    const world = emptySky();
    world.pickups.push(makePickup({ kind: 'repair', x: 0, y: 300 }));
    expect(autopilot(world)).toEqual(IDLING);
  });

  it('leaves alone a pickup that will sink before the jet can get there', () => {
    const world = damagedInEmptySky();
    world.pickups.push(makePickup({ x: 600, y: 0, ticksLeft: ticks(1) }));
    expect(autopilot(world)).toEqual(IDLING);

    world.pickups = [makePickup({ x: 600, y: 0, ticksLeft: ticks(8) })];
    expect(autopilot(world)).not.toEqual(IDLING);
  });

  it('stays in the fight unless a pickup is much nearer than the bandit', () => {
    const world = damagedInEmptySky();
    world.bandits.push(makeBandit({ x: 400, y: 0, heading: 0, speed: world.player.speed }));
    const fighting = autopilot(world);
    expect(fighting.fire).toBe(true);

    // Off to the right and not much nearer than the bandit: ignored.
    world.pickups.push(makePickup({ x: 200, y: 250 }));
    expect(autopilot(world)).toEqual(fighting);

    // Well inside half the bandit's distance: worth the detour.
    world.pickups = [makePickup({ x: 120, y: 120 })];
    const detour = autopilot(world);
    expect(detour.turn).toBeGreaterThan(0);
    expect(detour.fire).toBe(false);
  });

  it('still dodges a bandit while on its way to a pickup', () => {
    const world = damagedInEmptySky();
    world.bandits.push(makeBandit({ x: 120, y: 15, heading: Math.PI }));
    world.pickups.push(makePickup({ x: 40, y: 30 }));
    expect(autopilot(world)).toEqual(BREAK_LEFT);
  });

  it('sends a missile after a bandit that comes close, once it is outnumbered', () => {
    const world = emptySky();
    world.bandits.push(makeBandit({ id: 50, x: 500, y: 0 }));
    // One bandit: the cannon will do.
    expect(autopilot(world).launch).toBe(false);

    const second = makeBandit({ id: 51, x: 0, y: 600 });
    world.bandits.push(second);
    expect(autopilot(world).launch).toBe(true);

    // A wreck that has not been cleared away yet does not make it two.
    second.hp = 0;
    expect(autopilot(world).launch).toBe(false);
  });

  it('keeps its missiles while the bandits are still far off', () => {
    const world = emptySky();
    const ahead = makeBandit({ id: 50, x: 900, y: 0 });
    world.bandits.push(ahead, makeBandit({ id: 51, x: 0, y: 1000 }));
    expect(autopilot(world).launch).toBe(false);

    // The one a missile would go for comes into range.
    ahead.x = 700;
    expect(autopilot(world).launch).toBe(true);
  });

  it('has nothing to send when the rails are empty', () => {
    const world = emptySky();
    world.player.missiles = 0;
    world.bandits.push(makeBandit({ id: 50, x: 500, y: 0 }), makeBandit({ id: 51, x: 0, y: 600 }));
    expect(autopilot(world).launch).toBe(false);
  });

  it('sends one missile to a bandit', () => {
    const world = emptySky();
    world.bandits.push(makeBandit({ id: 50, x: 500, y: 0 }), makeBandit({ id: 51, x: 0, y: 600 }));
    world.missiles.push(makeMissile({ id: 200, targetId: 50 }));
    // The other bandit has none after it yet.
    expect(autopilot(world).launch).toBe(true);

    world.missiles.push(makeMissile({ id: 201, targetId: 51 }));
    expect(autopilot(world).launch).toBe(false);
  });

  it('presses the button once for each missile, and every press sends one', () => {
    let presses = 0;
    let launched = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const world = createWorld(seed);
      let held = false;
      for (let tick = 0; tick < ticks(90) && !isOver(world); tick++) {
        const controls = autopilot(world);
        const down = controls.launch === true;
        // Never down two ticks running: the launcher would take that for one long press.
        expect(held && down, `seed ${seed}, tick ${tick}`).toBe(false);
        held = down;
        if (down) presses += 1;
        const events = step(world, controls);
        launched += events.filter((event) => event.type === 'missile-launched').length;
      }
    }
    expect(launched).toBeGreaterThan(6);
    expect(presses).toBe(launched);
  });

  it('turns the cannon on a bandit that no missile is chasing', () => {
    const world = emptySky();
    world.player.missiles = 0;
    const { speed } = world.player;
    // Both fly the jet's way at its speed. The nearer is off to the left, the other to the right.
    world.bandits.push(
      makeBandit({ id: 50, x: 300, y: -200, speed }),
      makeBandit({ id: 51, x: 300, y: 500, speed }),
    );
    expect(autopilot(world).turn).toBeLessThan(0);

    // A missile is on its way to the nearer one, so the pilot leaves that one to it.
    world.missiles.push(makeMissile({ id: 200, targetId: 50 }));
    expect(autopilot(world).turn).toBeGreaterThan(0);

    // With a missile after each of them, it is back to the nearer.
    world.missiles.push(makeMissile({ id: 201, targetId: 51 }));
    expect(autopilot(world).turn).toBeLessThan(0);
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

  it('is shot down in the end on every seed: pickups prolong a flight, they do not save it', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const world = flyOut(seed, 420);
      expect(isOver(world), `seed ${seed}`).toBe(true);
    }
  });
});
