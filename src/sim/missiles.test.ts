import { describe, expect, it } from 'vitest';
import {
  BANDIT_AIRFRAME,
  BANDIT_HP,
  DT,
  MISSILE,
  MISSILE_LOADOUT,
  PLAYER_MAX_HP,
  SCORE_PER_KILL,
  ticks,
} from './config';
import { turnRateLimit } from './flight';
import { angleDiff, clamp, sideOf } from './math';
import { chooseTarget, isChased, stepLauncher, stepMissiles } from './missiles';
import { createRng, nextRange } from './rng';
import { emptySky, makeBandit, makeMissile } from './testing';
import type { Bandit, SimEvent, World } from './types';
import { cloneWorld } from './world';

/** A bandit `distance` from the origin, `bearing` off the nose of a jet there that heads east. */
function banditAt(id: number, bearing: number, distance: number): Bandit {
  return makeBandit({ id, x: Math.cos(bearing) * distance, y: Math.sin(bearing) * distance });
}

/** Flies every bandit on for one tick, holding its speed and its turn, and then the missiles. */
function flyOn(world: World, events: SimEvent[]): void {
  const start = {
    rounds: 0,
    missiles: world.missiles.length,
    player: world.player,
    bandits: world.bandits.map(({ x, y }) => ({ x, y })),
  };
  for (const bandit of world.bandits) {
    bandit.heading += bandit.turnRate * DT;
    bandit.x += Math.cos(bandit.heading) * bandit.speed * DT;
    bandit.y += Math.sin(bandit.heading) * bandit.speed * DT;
  }
  stepMissiles(world, events, start);
}

describe('stepLauncher', () => {
  it('sends a missile when the button goes down: from the jet, at its speed and on its heading', () => {
    const world = emptySky();
    const { player } = world;
    world.bandits.push(makeBandit({ id: 50, x: 600, y: 0 }));
    const firstId = world.nextId;
    const events: SimEvent[] = [];

    expect(stepLauncher(world, true, events)).toBe(true);
    expect(world.missiles).toHaveLength(1);
    const [missile] = world.missiles;
    if (!missile) throw new Error('no missile left the jet');
    expect(missile).toMatchObject({
      id: firstId,
      heading: player.heading,
      speed: player.speed,
      ticksLeft: MISSILE.lifeTicks,
      targetId: 50,
    });
    expect(Math.hypot(missile.x - player.x, missile.y - player.y)).toBeCloseTo(
      MISSILE.railOffset,
      9,
    );
    expect(world.nextId).toBe(firstId + 1);
    expect(player.missiles).toBe(MISSILE_LOADOUT - 1);
    expect(events).toEqual([
      { type: 'missile-launched', x: missile.x, y: missile.y, heading: player.heading },
    ]);
  });

  it('sends one missile for each press, however long the button is held', () => {
    const world = emptySky();
    world.player.missiles = 3;
    world.bandits.push(makeBandit({ id: 50, x: 600, y: 0 }));

    expect(stepLauncher(world, true, [])).toBe(true);
    for (let tick = 0; tick < 30; tick++) {
      expect(stepLauncher(world, true, [])).toBe(false);
    }
    expect(world.missiles).toHaveLength(1);

    expect(stepLauncher(world, false, [])).toBe(false);
    expect(stepLauncher(world, true, [])).toBe(true);
    expect(world.missiles).toHaveLength(2);
    expect(world.player.missiles).toBe(1);
  });

  it('sends them from alternate wings', () => {
    const world = emptySky();
    const { player } = world;
    player.heading = 1.1;
    player.missiles = 4;
    world.bandits.push(makeBandit({ id: 50, x: 600, y: 0 }));

    // How far to the right of the nose each one left.
    const sides: number[] = [];
    for (let shot = 0; shot < 4; shot++) {
      stepLauncher(world, true, []);
      stepLauncher(world, false, []);
      const missile = world.missiles[shot];
      if (!missile) throw new Error(`missile ${shot + 1} did not leave the jet`);
      const dx = missile.x - player.x;
      const dy = missile.y - player.y;
      sides.push(sideOf(player.heading, dx, dy));
      // Level with the jet's centre: neither ahead of it nor behind.
      expect(dx * Math.cos(player.heading) + dy * Math.sin(player.heading)).toBeCloseTo(0, 9);
    }

    const [first = 0, second = 0, third = 0, fourth = 0] = sides;
    expect(Math.abs(first)).toBeCloseTo(MISSILE.railOffset, 9);
    expect(second).toBeCloseTo(-first, 9);
    expect(third).toBeCloseTo(first, 9);
    expect(fourth).toBeCloseTo(second, 9);
  });

  it('keeps the missile on its rail when there is no bandit to send it after', () => {
    const world = emptySky();
    const before = cloneWorld(world);
    const events: SimEvent[] = [];

    expect(stepLauncher(world, true, events)).toBe(false);
    expect(events).toEqual([]);
    expect(world.missiles).toEqual([]);
    expect(world.player.missiles).toBe(before.player.missiles);
    expect(world.nextId).toBe(before.nextId);

    // A destroyed bandit, which stays in the list until the step ends, is nobody either.
    world.bandits.push(makeBandit({ id: 50, x: 300, y: 0, hp: 0 }));
    stepLauncher(world, false, events);
    expect(stepLauncher(world, true, events)).toBe(false);

    // The button is still down when a bandit turns up. That is not a new press.
    world.bandits.push(makeBandit({ id: 51, x: 600, y: 0 }));
    expect(stepLauncher(world, true, events)).toBe(false);
    stepLauncher(world, false, events);
    expect(stepLauncher(world, true, events)).toBe(true);
    expect(world.missiles.map((missile) => missile.targetId)).toEqual([51]);
  });

  it('does nothing with no missile on board', () => {
    const world = emptySky();
    world.player.missiles = 0;
    world.bandits.push(makeBandit({ id: 50, x: 600, y: 0 }));
    const events: SimEvent[] = [];

    expect(stepLauncher(world, true, events)).toBe(false);
    expect(world.player.missiles).toBe(0);
    expect(world.missiles).toEqual([]);
    expect(events).toEqual([]);
  });
});

describe('chooseTarget', () => {
  it('goes for the nearer of two bandits that are equally far off the nose', () => {
    const rng = createRng(21);
    for (let trial = 0; trial < 100; trial++) {
      const world = emptySky();
      const off = nextRange(rng, 0.05, Math.PI - 0.05);
      const near = nextRange(rng, 100, 600);
      const far = near + nextRange(rng, 20, 600);
      // One on each side of the nose, so they are two bandits the same angle off it.
      world.bandits.push(banditAt(50, off, far), banditAt(51, -off, near));
      expect(chooseTarget(world, 0, 0, 0)?.id, `trial ${trial}`).toBe(51);
    }
  });

  it('goes for the one nearer the nose of two that are equally far away', () => {
    const rng = createRng(22);
    for (let trial = 0; trial < 100; trial++) {
      const world = emptySky();
      const narrow = nextRange(rng, 0, Math.PI - 0.3);
      const wide = nextRange(rng, narrow + 0.1, Math.PI);
      const distance = nextRange(rng, 100, 1200);
      const side = trial % 2 === 0 ? 1 : -1;
      world.bandits.push(
        banditAt(50, wide * side, distance),
        banditAt(51, -narrow * side, distance),
      );
      expect(chooseTarget(world, 0, 0, 0)?.id, `trial ${trial}`).toBe(51);
    }
  });

  it('weighs the time to turn against the time to fly', () => {
    // A bandit dead astern costs half a circle of turning. One dead ahead is
    // level with it when it is further off by what the missile flies in that time.
    const astern = 100;
    const level = astern + (Math.PI / MISSILE.turnRate) * MISSILE.maxSpeed;
    const cases = [
      { ahead: level - 40, chosen: 51 },
      { ahead: level + 40, chosen: 50 },
    ];
    for (const { ahead, chosen } of cases) {
      const world = emptySky();
      world.bandits.push(banditAt(50, Math.PI, astern), banditAt(51, 0, ahead));
      expect(chooseTarget(world, 0, 0, 0)?.id).toBe(chosen);
    }
  });

  it('measures from where the missile is and the way it is heading', () => {
    const world = emptySky();
    world.bandits.push(makeBandit({ id: 50, x: 0, y: 400 }), makeBandit({ id: 51, x: 0, y: -400 }));
    // Equally far from the origin: the heading decides.
    expect(chooseTarget(world, 0, 0, Math.PI / 2)?.id).toBe(50);
    expect(chooseTarget(world, 0, 0, -Math.PI / 2)?.id).toBe(51);
    // Both abeam of a missile heading east: the place decides.
    expect(chooseTarget(world, 0, 300, 0)?.id).toBe(50);
    expect(chooseTarget(world, 0, -300, 0)?.id).toBe(51);
  });

  it('leaves a bandit that another missile is chasing to that missile', () => {
    const world = emptySky();
    world.bandits.push(banditAt(50, 0, 200), banditAt(51, 0.4, 700));
    expect(chooseTarget(world, 0, 0, 0)?.id).toBe(50);

    world.missiles.push(makeMissile({ id: 200, targetId: 50 }));
    expect(chooseTarget(world, 0, 0, 0)?.id).toBe(51);
  });

  it('goes for the one it can reach soonest when every bandit has a missile after it', () => {
    const world = emptySky();
    world.bandits.push(banditAt(50, 0, 200), banditAt(51, 0.4, 700));
    world.missiles.push(
      makeMissile({ id: 200, targetId: 50 }),
      makeMissile({ id: 201, targetId: 51 }),
    );
    expect(chooseTarget(world, 0, 0, 0)?.id).toBe(50);
  });

  it('does not count the missile that is choosing', () => {
    const world = emptySky();
    world.bandits.push(banditAt(50, 0, 200), banditAt(51, 0.4, 700));
    const own = makeMissile({ id: 200, targetId: 50 });
    world.missiles.push(own);
    expect(chooseTarget(world, 0, 0, 0, own)?.id).toBe(50);
  });

  it('has nothing to go for in an empty sky, or a sky of wrecks', () => {
    const world = emptySky();
    expect(chooseTarget(world, 0, 0, 0)).toBeUndefined();
    world.bandits.push(makeBandit({ id: 50, x: 300, y: 0, hp: 0 }));
    expect(chooseTarget(world, 0, 0, 0)).toBeUndefined();
  });
});

describe('isChased', () => {
  it('is true of a bandit that a missile in flight is after, and of no other', () => {
    const world = emptySky();
    const bandit = makeBandit({ id: 50, x: 300, y: 0 });
    const other = makeBandit({ id: 51, x: 300, y: 300 });
    world.bandits.push(bandit, other);
    expect(isChased(world, bandit)).toBe(false);

    const missile = makeMissile({ targetId: 50 });
    world.missiles.push(missile);
    expect(isChased(world, bandit)).toBe(true);
    expect(isChased(world, other)).toBe(false);
    // The missile that asks does not count itself.
    expect(isChased(world, bandit, missile)).toBe(false);

    // One that has gone off stays in the list until the step is over. It chases nothing.
    missile.ticksLeft = 0;
    expect(isChased(world, bandit)).toBe(false);
  });
});

describe('stepMissiles', () => {
  it('a missile gathers speed up to its top speed, and flies the way it points', () => {
    const world = emptySky();
    const missile = makeMissile({ heading: 0.7, speed: 200 });
    world.missiles.push(missile);

    let previous = { ...missile };
    for (let tick = 0; tick < ticks(1); tick++) {
      stepMissiles(world, []);
      expect(missile.speed).toBeGreaterThanOrEqual(previous.speed);
      expect(missile.speed).toBeLessThanOrEqual(MISSILE.maxSpeed);
      expect(missile.speed - previous.speed).toBeLessThanOrEqual(MISSILE.thrust * DT + 1e-9);
      expect(missile.heading).toBe(0.7);
      expect(missile.x - previous.x).toBeCloseTo(Math.cos(0.7) * missile.speed * DT, 9);
      expect(missile.y - previous.y).toBeCloseTo(Math.sin(0.7) * missile.speed * DT, 9);
      previous = { ...missile };
    }
    expect(missile.speed).toBe(MISSILE.maxSpeed);
  });

  it('turns towards its target as hard as it can, and no harder', () => {
    const rng = createRng(31);
    const most = MISSILE.turnRate * DT;
    for (let trial = 0; trial < 60; trial++) {
      const world = emptySky();
      // Far off, so the missile does not arrive, and standing still, so that
      // where it will be is where it is.
      const bandit = banditAt(50, nextRange(rng, -3.1, 3.1), nextRange(rng, 900, 1500));
      bandit.speed = 0;
      world.bandits.push(bandit);
      const missile = makeMissile({ targetId: 50 });
      world.missiles.push(missile);

      for (let tick = 0; tick < 20; tick++) {
        const before = missile.heading;
        const error = angleDiff(before, Math.atan2(bandit.y - missile.y, bandit.x - missile.x));
        stepMissiles(world, []);
        const turned = angleDiff(before, missile.heading);
        expect(Math.abs(turned)).toBeLessThanOrEqual(most + 1e-9);
        expect(turned).toBeCloseTo(clamp(error, -most, most), 9);
      }
    }
  });

  it('aims at where its target will be, not at where it is', () => {
    // A bandit crossing ahead from left to right. It is still on the left, and
    // the missile turns right to cut it off.
    const world = emptySky();
    world.bandits.push(makeBandit({ id: 50, x: 600, y: -40, heading: Math.PI / 2, speed: 300 }));
    const missile = makeMissile({ targetId: 50 });
    world.missiles.push(missile);

    stepMissiles(world, []);
    expect(missile.heading).toBeGreaterThan(0);
  });

  it('reaches a bandit that starts ahead of the jet, whether it flies straight or turns its hardest', () => {
    const rng = createRng(41);
    for (let trial = 0; trial < 300; trial++) {
      const world = emptySky();
      const bearing = nextRange(rng, -0.8, 0.8);
      const distance = nextRange(rng, 400, 800);
      const speed = nextRange(rng, BANDIT_AIRFRAME.stallSpeed, BANDIT_AIRFRAME.maxSpeed);
      // A third fly straight, a third turn hard right and a third hard left.
      const stick = (trial % 3) - 1;
      world.bandits.push(
        makeBandit({
          id: 50,
          x: Math.cos(bearing) * distance,
          y: Math.sin(bearing) * distance,
          heading: nextRange(rng, -Math.PI, Math.PI),
          speed,
          turnRate: stick * turnRateLimit(BANDIT_AIRFRAME, speed),
        }),
      );
      expect(stepLauncher(world, true, [])).toBe(true);

      const events: SimEvent[] = [];
      while (world.missiles.length > 0) flyOn(world, events);
      expect(
        events.map((event) => event.type),
        `trial ${trial}`,
      ).toEqual(['hit', 'destroyed']);
    }
  });

  it('destroys the bandit it reaches, whatever hull the bandit had', () => {
    const world = emptySky();
    world.bandits.push(makeBandit({ id: 50, x: 200, y: 0, speed: 0 }));
    world.missiles.push(makeMissile({ targetId: 50 }));

    const events: SimEvent[] = [];
    for (let tick = 0; tick < 60 && world.missiles.length > 0; tick++) stepMissiles(world, events);

    expect(world.bandits[0]?.hp).toBe(0);
    expect(world.kills).toBe(1);
    expect(world.score).toBe(SCORE_PER_KILL);
    expect(world.missiles).toEqual([]);
    expect(events).toEqual([
      { type: 'hit', team: 'bandit', x: 200, y: 0 },
      { type: 'destroyed', team: 'bandit', x: 200, y: 0, heading: 0 },
    ]);
  });

  it('goes off when it passes within its fuse of a bandit, even one it was not chasing', () => {
    // Chasing a bandit far ahead, it passes another that sits off to one side.
    const scene = (aside: number): World => {
      const world = emptySky();
      world.bandits.push(
        makeBandit({ id: 50, x: 2000, y: 0, speed: 0 }),
        makeBandit({ id: 51, x: 150, y: aside, speed: 0 }),
      );
      world.missiles.push(makeMissile({ targetId: 50 }));
      return world;
    };

    const inside = scene(MISSILE.fuse - 1);
    for (let tick = 0; tick < 30; tick++) stepMissiles(inside, []);
    expect(inside.bandits.map((bandit) => bandit.hp)).toEqual([BANDIT_HP, 0]);
    expect(inside.missiles).toEqual([]);

    const outside = scene(MISSILE.fuse + 1);
    for (let tick = 0; tick < 30; tick++) stepMissiles(outside, []);
    expect(outside.bandits.map((bandit) => bandit.hp)).toEqual([BANDIT_HP, BANDIT_HP]);
    expect(outside.missiles.map((missile) => missile.targetId)).toEqual([50]);
  });

  it('goes off even when it only clips the edge of its fuse between one tick and the next', () => {
    const stride = MISSILE.maxSpeed * DT;
    const aside = MISSILE.fuse - 0.1;
    // The stretch of the missile's path that lies inside the fuse is shorter
    // than what it covers in half a tick.
    expect(2 * Math.sqrt(MISSILE.fuse ** 2 - aside ** 2)).toBeLessThan(stride / 2);

    const world = emptySky();
    world.bandits.push(
      makeBandit({ id: 50, x: 2000, y: 0, speed: 0 }),
      // Level with the middle of the missile's sixth tick, so that tick both
      // starts and ends outside the fuse.
      makeBandit({ id: 51, x: stride * 5.5, y: aside, speed: 0 }),
    );
    world.missiles.push(makeMissile({ targetId: 50 }));

    for (let tick = 0; tick < 10; tick++) stepMissiles(world, []);
    expect(world.bandits.map((bandit) => bandit.hp)).toEqual([BANDIT_HP, 0]);
  });

  it('does not count a bandit that only arrives where the missile used to be', () => {
    // A bandit flying east behind the missile ends the tick within the fuse of
    // where the missile began it. By then the missile has moved on.
    const scene = (): World => {
      const world = emptySky();
      world.bandits.push(
        makeBandit({ id: 50, x: 2000, y: 0, speed: 0 }),
        makeBandit({ id: 51, x: -20, y: 0 }),
      );
      world.missiles.push(makeMissile({ targetId: 50 }));
      return world;
    };
    expect(20).toBeLessThan(MISSILE.fuse);

    const moved = scene();
    stepMissiles(moved, [], {
      rounds: 0,
      missiles: 1,
      player: moved.player,
      bandits: [
        { x: 2000, y: 0 },
        { x: -MISSILE.fuse - 2, y: 0 },
      ],
    });
    expect(moved.bandits[1]?.hp).toBe(BANDIT_HP);
    expect(moved.missiles).toHaveLength(1);

    // A bandit that was there all along was inside the fuse when the tick began.
    const still = scene();
    stepMissiles(still, []);
    expect(still.bandits[1]?.hp).toBe(0);
    expect(still.missiles).toEqual([]);
  });

  it('leaves alone a missile that was launched during the tick', () => {
    const world = emptySky();
    world.bandits.push(makeBandit({ id: 50, x: 10, y: 0 }));
    const missile = makeMissile({ targetId: 50 });
    world.missiles.push(missile);
    const before = { ...missile };

    // No missile was in the air when the tick began, so this one has not flown yet.
    stepMissiles(world, [], {
      rounds: 0,
      missiles: 0,
      player: world.player,
      bandits: world.bandits,
    });
    expect(world.missiles).toEqual([before]);
    expect(world.bandits[0]?.hp).toBe(BANDIT_HP);
  });

  it('goes for another bandit when the one it was chasing is destroyed', () => {
    const world = emptySky();
    const first = makeBandit({ id: 50, x: 500, y: 0, speed: 0 });
    world.bandits.push(first, makeBandit({ id: 51, x: 0, y: 900, speed: 0 }));
    const missile = makeMissile({ targetId: 50 });
    world.missiles.push(missile);

    stepMissiles(world, []);
    expect(missile.targetId).toBe(50);
    expect(missile.heading).toBe(0);

    // The cannon gets there first.
    first.hp = 0;
    stepMissiles(world, []);
    expect(missile.targetId).toBe(51);
    // It turns towards the new one at once.
    expect(missile.heading).toBeGreaterThan(0);
  });

  it('flies straight on with nobody to chase, and takes up the chase when somebody arrives', () => {
    const world = emptySky();
    // The bandit it was sent after is no longer in the sky.
    const missile = makeMissile({ targetId: 50, heading: 0.3 });
    world.missiles.push(missile);

    for (let tick = 0; tick < 10; tick++) stepMissiles(world, []);
    expect(missile.targetId).toBe(0);
    expect(missile.heading).toBe(0.3);

    world.bandits.push(makeBandit({ id: 60, x: 0, y: -900, speed: 0 }));
    stepMissiles(world, []);
    expect(missile.targetId).toBe(60);
    expect(missile.heading).toBeLessThan(0.3);
  });

  it('burns for exactly as long as its motor lasts, then falls away', () => {
    const world = emptySky();
    const missile = makeMissile({ ticksLeft: 5 });
    world.missiles.push(missile);
    const events: SimEvent[] = [];

    for (let tick = 0; tick < 4; tick++) stepMissiles(world, events);
    expect(world.missiles).toHaveLength(1);
    expect(missile.ticksLeft).toBe(1);
    expect(events).toEqual([]);

    stepMissiles(world, events);
    expect(world.missiles).toEqual([]);
    // It is reported where it gave out: five ticks of flight from where it began.
    expect(missile.x).toBeCloseTo(5 * MISSILE.maxSpeed * DT, 9);
    expect(events).toEqual([{ type: 'missile-spent', x: missile.x, y: 0 }]);
  });

  it('still goes off on the last tick of its motor', () => {
    const world = emptySky();
    world.bandits.push(makeBandit({ id: 50, x: MISSILE.fuse + 5, y: 0, speed: 0 }));
    world.missiles.push(makeMissile({ targetId: 50, ticksLeft: 1 }));
    const events: SimEvent[] = [];

    stepMissiles(world, events);
    expect(world.bandits[0]?.hp).toBe(0);
    expect(world.missiles).toEqual([]);
    expect(events.map((event) => event.type)).toEqual(['hit', 'destroyed']);
  });

  it('all fall away when the jet is destroyed, and do no more harm', () => {
    const world = emptySky();
    world.player.hp = 0;
    world.bandits.push(makeBandit({ id: 50, x: 10, y: 0 }));
    world.missiles.push(
      makeMissile({ id: 200, targetId: 50 }),
      makeMissile({ id: 201, x: 0, y: 50, targetId: 50 }),
    );
    const events: SimEvent[] = [];

    stepMissiles(world, events);
    expect(world.missiles).toEqual([]);
    expect(world.bandits[0]?.hp).toBe(BANDIT_HP);
    expect(world.kills).toBe(0);
    expect(events).toEqual([
      { type: 'missile-spent', x: 0, y: 0 },
      { type: 'missile-spent', x: 0, y: 50 },
    ]);
  });

  it('never touches the jet that launched it', () => {
    const world = emptySky();
    // An empty sky, and a missile flying straight through the jet.
    world.missiles.push(makeMissile({ x: -100, y: 0 }));
    const events: SimEvent[] = [];

    for (let tick = 0; tick < 30; tick++) stepMissiles(world, events);
    expect(world.missiles).toHaveLength(1);
    expect(world.player.hp).toBe(PLAYER_MAX_HP);
    expect(events).toEqual([]);
  });
});
