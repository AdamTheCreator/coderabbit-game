import { BANDIT_AI, BANDIT_AIRFRAME, BANDIT_GUN, DT } from './config';
import { passing, stepFlight } from './flight';
import { angleDiff, clamp, sideOf } from './math';
import { nextInt } from './rng';
import type { Aircraft, Bandit, Controls, SimEvent, World } from './types';
import { stepGun } from './weapons';

/** A breaking bandit eases off the stick over the last few units of `clearDistance` (u). */
const CLEAR_EASE = 30;

/** Stick deflection that turns `heading` towards `wanted`, proportional to the error. */
function steerTowards(heading: number, wanted: number): number {
  return clamp(angleDiff(heading, wanted) * BANDIT_AI.steerGain, -1, 1);
}

/**
 * Extra stick to keep bandits from flying on top of each other: steer away
 * from the nearest other bandit if it is too close.
 */
function steerApart(world: World, bandit: Bandit): number {
  let nearest: Bandit | undefined;
  let nearestDistance: number = BANDIT_AI.separation;
  for (const other of world.bandits) {
    if (other === bandit || other.hp <= 0) continue;
    const distance = Math.hypot(other.x - bandit.x, other.y - bandit.y);
    if (distance < nearestDistance) {
      nearest = other;
      nearestDistance = distance;
    }
  }
  if (!nearest) return 0;
  const bearing = Math.atan2(nearest.y - bandit.y, nearest.x - bandit.x);
  // The other bandit is to the right: push left. And the reverse.
  return angleDiff(bandit.heading, bearing) >= 0
    ? -BANDIT_AI.separationPush
    : BANDIT_AI.separationPush;
}

/**
 * Stick deflection for a bandit that is opening the range.
 *
 * With the player behind it, the bandit flies directly away. With the player
 * ahead, flying directly away would mean reversing across the player's nose,
 * which is how collisions happen. Instead it works out which side the player
 * will pass on if both fly straight, turns away from that side until the gap
 * is safe, and flies on past.
 */
function steerClear(bandit: Bandit, player: Aircraft): number {
  const dx = player.x - bandit.x;
  const dy = player.y - bandit.y;
  const playerIsAhead = Math.abs(angleDiff(bandit.heading, Math.atan2(dy, dx))) <= Math.PI / 2;
  if (!playerIsAhead) {
    return steerTowards(bandit.heading, Math.atan2(-dy, -dx));
  }

  const pass = passing(bandit, player);
  const gap = Math.hypot(pass.x, pass.y);
  if (pass.seconds <= 0 || gap >= BANDIT_AI.clearDistance) {
    return 0;
  }
  // Ease off as the gap opens, so the stick does not flick between full and none.
  const urgency = clamp((BANDIT_AI.clearDistance - gap) / CLEAR_EASE, 0, 1);
  return sideOf(bandit.heading, pass.x, pass.y) >= 0 ? -urgency : urgency;
}

/**
 * Decides what one bandit does this tick. Updates the bandit's own plan
 * (`mode`, `modeTicks`) and returns the controls it wants.
 *
 * A bandit attacks by aiming where the player will be when a round arrives.
 * If it gets too close to shoot it extends: it flies past and away to open
 * the range, then turns back in. Without that, bandits and player would
 * circle each other forever.
 */
export function thinkBandit(world: World, bandit: Bandit): Controls {
  const { player } = world;

  // Nothing left to hunt: fly on, straight and level.
  if (player.hp <= 0) {
    return { turn: 0, throttle: 0.6, fire: false };
  }

  const dx = player.x - bandit.x;
  const dy = player.y - bandit.y;
  const distance = Math.hypot(dx, dy);

  // How fast the gap is closing (u/s): the bandit's velocity relative to the
  // player, measured along the line between them.
  const closing =
    distance > 0
      ? ((Math.cos(bandit.heading) * bandit.speed - Math.cos(player.heading) * player.speed) * dx +
          (Math.sin(bandit.heading) * bandit.speed - Math.sin(player.heading) * player.speed) *
            dy) /
        distance
      : 0;
  const aboutToCollide = closing > 0 && distance < closing * BANDIT_AI.breakSeconds;

  if (bandit.mode === 'attack' && (distance < BANDIT_AI.breakDistance || aboutToCollide)) {
    bandit.mode = 'extend';
    bandit.modeTicks = nextInt(world.rng, BANDIT_AI.extendMinTicks, BANDIT_AI.extendMaxTicks + 1);
  }

  if (bandit.mode === 'extend') {
    bandit.modeTicks -= 1;
    if (bandit.modeTicks > 0 && distance < BANDIT_AI.extendDistance) {
      const turn = clamp(steerClear(bandit, player) + steerApart(world, bandit), -1, 1);
      return { turn, throttle: 1, fire: false };
    }
    bandit.mode = 'attack';
    bandit.modeTicks = 0;
  }

  // Lead the target: aim at where the player will be when a round gets there.
  const flightTime = distance / BANDIT_GUN.speed;
  const aimX = player.x + Math.cos(player.heading) * player.speed * flightTime;
  const aimY = player.y + Math.sin(player.heading) * player.speed * flightTime;
  const error = angleDiff(bandit.heading, Math.atan2(aimY - bandit.y, aimX - bandit.x));

  // Too fast to turn well and far off the target: throttle back to tighten the turn.
  const tooFast = bandit.speed > BANDIT_AIRFRAME.cornerSpeed;
  const throttle = tooFast && Math.abs(error) > 0.6 ? 0.3 : 1;

  return {
    turn: clamp(error * BANDIT_AI.steerGain + steerApart(world, bandit), -1, 1),
    throttle,
    fire: Math.abs(error) < BANDIT_AI.fireCone && distance < BANDIT_AI.fireRange,
  };
}

/**
 * Runs a bandit's cannon for one tick. Bandits fire short bursts with a pause
 * between them, which gives the player a chance to get out of the way.
 */
function stepBanditGun(world: World, bandit: Bandit, wantsToFire: boolean, events: SimEvent[]) {
  if (bandit.burstPause > 0) {
    bandit.burstPause -= 1;
  }
  const trigger = wantsToFire && bandit.burstPause <= 0;
  if (!stepGun(world, bandit, 'bandit', BANDIT_GUN, trigger, events)) return;

  bandit.burstRounds -= 1;
  if (bandit.burstRounds <= 0) {
    bandit.burstRounds = BANDIT_AI.burstRounds;
    bandit.burstPause = BANDIT_AI.burstPauseTicks;
  }
}

/** Thinks for, flies and fires every bandit, in the order they appear in the world. */
export function stepBandits(world: World, events: SimEvent[]): void {
  for (const bandit of world.bandits) {
    if (bandit.hp <= 0) continue;
    const controls = thinkBandit(world, bandit);
    stepFlight(bandit, BANDIT_AIRFRAME, controls, DT);
    stepBanditGun(world, bandit, controls.fire, events);
  }
}
