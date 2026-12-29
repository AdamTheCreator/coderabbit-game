import { describe, expect, it } from 'vitest';
import { stepBandits, thinkBandit } from './ai';
import { BANDIT_AI, BANDIT_AIRFRAME, BANDIT_GUN, PLAYER_AIRFRAME } from './config';
import { sideOf } from './math';
import { createRng, nextFloat, nextInt, nextRange } from './rng';
import { HANDS_OFF, emptySky, makeBandit } from './testing';
import { cloneWorld, step } from './world';

/** A bandit directly behind the player (who flies east from the origin), `distance` back. */
function behind(distance: number, heading = 0) {
  return makeBandit({ x: -distance, y: 0, heading });
}

describe('thinkBandit', () => {
  it('turns towards the player', () => {
    const world = emptySky();
    // +y is down the screen, so a player at larger y is on the bandit's right.
    const playerOnRight = makeBandit({ x: 0, y: -400, heading: 0 });
    const playerOnLeft = makeBandit({ x: 0, y: 400, heading: 0 });
    expect(thinkBandit(world, playerOnRight).turn).toBeGreaterThan(0);
    expect(thinkBandit(world, playerOnLeft).turn).toBeLessThan(0);
  });

  it('has no built-in preference for left or right', () => {
    const rng = createRng(11);
    for (let i = 0; i < 500; i++) {
      const x = nextRange(rng, -800, 800);
      const y = nextRange(rng, -800, 800);
      const heading = nextRange(rng, -3, 3);
      const speed = nextRange(rng, BANDIT_AIRFRAME.stallSpeed, BANDIT_AIRFRAME.maxSpeed);

      const bandit = makeBandit({ x, y, heading, speed });
      const mirrored = makeBandit({ x, y: -y, heading: -heading, speed });
      const controls = thinkBandit(emptySky(), bandit);
      const mirroredControls = thinkBandit(emptySky(), mirrored);

      expect(mirroredControls.turn).toBeCloseTo(-controls.turn, 9);
      expect(mirroredControls.throttle).toBe(controls.throttle);
      expect(mirroredControls.fire).toBe(controls.fire);
      expect(mirrored.mode).toBe(bandit.mode);
    }
  });

  it('fires only when lined up and in range', () => {
    const world = emptySky();
    expect(thinkBandit(world, behind(300)).fire).toBe(true);
    expect(thinkBandit(world, behind(BANDIT_AI.fireRange + 20)).fire).toBe(false);
    expect(thinkBandit(world, behind(300, BANDIT_AI.fireCone * 2)).fire).toBe(false);
    expect(thinkBandit(world, behind(300, -BANDIT_AI.fireCone * 2)).fire).toBe(false);
  });

  it('leads a crossing target: it aims ahead of the player, not at it', () => {
    const world = emptySky();
    world.player.heading = Math.PI / 2; // the player flies down the screen
    // West of the player and pointing straight at it.
    const bandit = makeBandit({ x: -400, y: 0, heading: 0 });

    const controls = thinkBandit(world, bandit);
    // By the time a round arrives the player is further down, on the bandit's right.
    expect(controls.turn).toBeGreaterThan(0);
    expect(controls.fire).toBe(false);
  });

  it('breaks away when it gets too close to shoot', () => {
    const world = emptySky();
    const bandit = behind(BANDIT_AI.breakDistance - 10);

    const controls = thinkBandit(world, bandit);
    expect(bandit.mode).toBe('extend');
    // One tick of the extension is already spent.
    expect(bandit.modeTicks).toBeGreaterThanOrEqual(BANDIT_AI.extendMinTicks - 1);
    expect(bandit.modeTicks).toBeLessThan(BANDIT_AI.extendMaxTicks);
    expect(controls.fire).toBe(false);
  });

  it('breaking away with the player behind, it flies directly away', () => {
    const world = emptySky();
    // Ahead of the player and pointing a little to the right of straight away.
    const bandit = makeBandit({ x: 300, y: 0, heading: 0.3, mode: 'extend', modeTicks: 100 });
    expect(thinkBandit(world, bandit).turn).toBeLessThan(0);

    bandit.heading = -0.3;
    expect(thinkBandit(world, bandit).turn).toBeGreaterThan(0);
  });

  it('breaking away with the player ahead, it turns away from the side the player will pass on', () => {
    const world = emptySky();
    const { player } = world;
    // The player is ahead and to the bandit's right now, but is crossing to its left.
    player.x = 300;
    player.y = 40;
    player.heading = -2.4;
    player.speed = 300;
    const bandit = makeBandit({
      x: 0,
      y: 0,
      heading: 0,
      speed: 342,
      mode: 'extend',
      modeTicks: 100,
    });
    expect(sideOf(bandit.heading, player.x - bandit.x, player.y - bandit.y)).toBeGreaterThan(0);

    // Turning left, away from where the player is, would cut across its path.
    expect(thinkBandit(world, bandit).turn).toBe(1);
  });

  it('breaking away, it stops turning once the pass is safe', () => {
    const world = emptySky();
    const { player } = world;
    // Opposite courses, a comfortable distance apart.
    player.x = 400;
    player.y = BANDIT_AI.clearDistance + 40;
    player.heading = Math.PI;
    const bandit = makeBandit({ x: 0, y: 0, heading: 0, mode: 'extend', modeTicks: 100 });

    expect(thinkBandit(world, bandit).turn).toBe(0);
  });

  it('breaking away behind a player who is pulling ahead, it holds its course', () => {
    const world = emptySky();
    const bandit = makeBandit({ x: -140, y: 0, heading: 0, mode: 'extend', modeTicks: 100 });
    expect(bandit.speed).toBeLessThan(world.player.speed);
    expect(thinkBandit(world, bandit).turn).toBe(0);
  });

  it('breaks away from a head-on pass before the two aircraft meet', () => {
    const range = 200;
    expect(range).toBeGreaterThan(BANDIT_AI.breakDistance);

    const headOn = makeBandit({ x: range, y: 0, heading: Math.PI });
    const inTrail = behind(range);
    thinkBandit(emptySky(), headOn);
    thinkBandit(emptySky(), inTrail);

    // Same range, but only the one closing fast is about to collide.
    expect(headOn.mode).toBe('extend');
    expect(inTrail.mode).toBe('attack');
  });

  it('turns back in when its extension runs out', () => {
    const world = emptySky();
    const bandit = makeBandit({ x: -300, y: 0, heading: Math.PI, mode: 'extend', modeTicks: 3 });

    thinkBandit(world, bandit);
    thinkBandit(world, bandit);
    expect(bandit.mode).toBe('extend');
    thinkBandit(world, bandit);
    expect(bandit.mode).toBe('attack');
  });

  it('turns back in early once the range is open', () => {
    const bandit = makeBandit({
      x: -(BANDIT_AI.extendDistance + 50),
      y: 0,
      heading: Math.PI,
      mode: 'extend',
      modeTicks: 500,
    });
    thinkBandit(emptySky(), bandit);
    expect(bandit.mode).toBe('attack');
  });

  it('flies on with its guns silent once the player is destroyed', () => {
    const world = emptySky();
    world.player.hp = 0;
    const bandit = behind(300);
    const before = cloneWorld(world);

    const controls = thinkBandit(world, bandit);
    expect(controls.turn).toBe(0);
    expect(controls.fire).toBe(false);
    expect(bandit).toEqual(behind(300));
    // Nothing else changed either: no random numbers were drawn.
    expect(world).toEqual(before);
  });

  it('steers apart from a bandit flying alongside', () => {
    const world = emptySky();
    const upper = makeBandit({ id: 1, x: -400, y: -30, heading: 0 });
    const lower = makeBandit({ id: 2, x: -400, y: 30, heading: 0 });
    world.bandits.push(upper, lower);

    // Each has the player almost dead ahead, and turns away from the other.
    expect(thinkBandit(world, upper).turn).toBeLessThan(0);
    expect(thinkBandit(world, lower).turn).toBeGreaterThan(0);
  });

  it('always returns controls within their limits', () => {
    const rng = createRng(99);
    for (let i = 0; i < 2000; i++) {
      const world = emptySky(i);
      world.player.heading = nextRange(rng, -Math.PI, Math.PI);
      world.player.speed = nextRange(rng, PLAYER_AIRFRAME.stallSpeed, PLAYER_AIRFRAME.maxSpeed);
      const bandit = makeBandit({
        id: 1,
        x: nextRange(rng, -900, 900),
        y: nextRange(rng, -900, 900),
        heading: nextRange(rng, -Math.PI, Math.PI),
        speed: nextRange(rng, BANDIT_AIRFRAME.stallSpeed, BANDIT_AIRFRAME.maxSpeed),
        mode: nextFloat(rng) < 0.5 ? 'attack' : 'extend',
        modeTicks: nextInt(rng, 0, 150),
      });
      const wingman = makeBandit({
        id: 2,
        x: bandit.x + nextRange(rng, -200, 200),
        y: bandit.y + nextRange(rng, -200, 200),
      });
      world.bandits.push(bandit, wingman);

      const controls = thinkBandit(world, bandit);
      expect(Math.abs(controls.turn)).toBeLessThanOrEqual(1);
      expect(controls.throttle).toBeGreaterThanOrEqual(0);
      expect(controls.throttle).toBeLessThanOrEqual(1);
      expect(typeof controls.fire).toBe('boolean');
    }
  });

  it('copes with sitting exactly on top of the player', () => {
    const world = emptySky();
    const controls = thinkBandit(world, makeBandit({ x: 0, y: 0 }));
    expect(Number.isFinite(controls.turn)).toBe(true);
    expect(controls.fire).toBe(false);
  });
});

describe('stepBandits', () => {
  it('fires in short bursts with a pause between them', () => {
    const world = emptySky();
    world.player.hp = 1_000_000; // the target has to outlast the test
    // On the player's tail, matching its speed: a perfect, lasting firing position.
    world.bandits.push(makeBandit({ x: -400, y: 0, heading: 0, speed: world.player.speed }));

    const shotTicks: number[] = [];
    for (let tick = 0; tick < 300; tick++) {
      const events = step(world, HANDS_OFF);
      if (events.some((event) => event.type === 'shot' && event.team === 'bandit')) {
        shotTicks.push(tick);
      }
    }

    const { burstRounds, burstPauseTicks } = BANDIT_AI;
    const firstBurst = Array.from({ length: burstRounds }, (_, i) => i * BANDIT_GUN.intervalTicks);
    expect(shotTicks.slice(0, burstRounds)).toEqual(firstBurst);

    const gaps = shotTicks.slice(1).map((tick, i) => tick - (shotTicks[i] ?? 0));
    const pauses = gaps.filter((gap) => gap !== BANDIT_GUN.intervalTicks);
    expect(pauses.length).toBeGreaterThanOrEqual(2);
    for (const pause of pauses) {
      expect(pause).toBeGreaterThanOrEqual(burstPauseTicks);
    }

    let roundsInBurst = 1;
    for (const gap of gaps) {
      roundsInBurst = gap === BANDIT_GUN.intervalTicks ? roundsInBurst + 1 : 1;
      expect(roundsInBurst).toBeLessThanOrEqual(burstRounds);
    }
  });

  it('leaves a destroyed bandit alone', () => {
    const world = emptySky();
    const wreck = makeBandit({ id: 1, x: -300, y: 0, hp: 0 });
    const alive = makeBandit({ id: 2, x: -300, y: 200 });
    world.bandits.push(wreck, alive);

    stepBandits(world, []);
    expect(wreck).toEqual(makeBandit({ id: 1, x: -300, y: 0, hp: 0 }));
    expect(alive.x).not.toBe(-300);
  });
});
