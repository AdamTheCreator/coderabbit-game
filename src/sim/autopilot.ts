import { CRUISE_THROTTLE, DT, PLAYER_AIRFRAME, PLAYER_GUN, gunRange } from './config';
import { passing } from './flight';
import { angleDiff, clamp, sideOf } from './math';
import type { Bandit, Controls, World } from './types';

/** Stick deflection per radian of aiming error. */
const STEER_GAIN = 4;
/** The pilot fires when the aiming error is smaller than this (rad). */
const FIRE_CONE = 0.05;
/** The pilot dodges a bandit it would pass closer than this (u)... */
const AVOID_GAP = 70;
/** ...once that pass is less than this far off (s). */
const AVOID_SECONDS = 0.5;

function nearestBandit(world: World): Bandit | undefined {
  const { player } = world;
  let nearest: Bandit | undefined;
  let nearestDistance = Number.POSITIVE_INFINITY;
  for (const bandit of world.bandits) {
    if (bandit.hp <= 0) continue;
    const distance = Math.hypot(bandit.x - player.x, bandit.y - player.y);
    if (distance < nearestDistance) {
      nearest = bandit;
      nearestDistance = distance;
    }
  }
  return nearest;
}

/**
 * Stick deflection that dodges the most urgent collision, or null if nothing
 * is about to hit. The pilot turns away from the side the bandit will pass
 * on, which is not always the side the bandit is on now.
 */
function dodge(world: World): number | null {
  const { player } = world;
  let turn: number | null = null;
  let soonest = AVOID_SECONDS;
  for (const bandit of world.bandits) {
    if (bandit.hp <= 0) continue;
    const pass = passing(player, bandit);
    if (pass.seconds <= 0 || pass.seconds >= soonest) continue;
    if (Math.hypot(pass.x, pass.y) >= AVOID_GAP) continue;
    soonest = pass.seconds;
    turn = sideOf(player.heading, pass.x, pass.y) >= 0 ? -1 : 1;
  }
  return turn;
}

/**
 * A stand-in pilot. It reads the world and returns the controls a player
 * would give, so it works anywhere a human does: behind the title screen and
 * in automated tests (`?autopilot=1`).
 *
 * It is a pure function of the world: it changes nothing and draws no random
 * numbers. It flies a simple pursuit: turn to lead the nearest bandit, fire
 * when lined up, and swerve only to avoid a collision. It makes no attempt to
 * dodge gunfire, so it is a fair but beatable pilot.
 */
export function autopilot(world: World): Controls {
  const { player } = world;
  const target = nearestBandit(world);

  // Nobody to chase: lazy S-turns at cruise power.
  if (!target) {
    const seconds = world.tick * DT;
    return { turn: 0.55 * Math.sin(seconds * 0.6), throttle: CRUISE_THROTTLE, fire: false };
  }

  const distance = Math.hypot(target.x - player.x, target.y - player.y);
  const flightTime = distance / PLAYER_GUN.speed;
  const aimX = target.x + Math.cos(target.heading) * target.speed * flightTime;
  const aimY = target.y + Math.sin(target.heading) * target.speed * flightTime;
  const error = angleDiff(player.heading, Math.atan2(aimY - player.y, aimX - player.x));

  // About to fly into a bandit: turn hard away. No shot is worth a collision.
  const dodgeTurn = dodge(world);
  if (dodgeTurn !== null) {
    return { turn: dodgeTurn, throttle: 1, fire: false };
  }

  // Above corner speed the jet turns worse. Throttle back when a big turn is needed.
  const tooFast = player.speed > PLAYER_AIRFRAME.cornerSpeed;
  const throttle = tooFast && Math.abs(error) > 0.5 ? 0.3 : 1;

  return {
    turn: clamp(error * STEER_GAIN, -1, 1),
    throttle,
    fire: Math.abs(error) < FIRE_CONE && distance < gunRange(PLAYER_GUN),
  };
}
