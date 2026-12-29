import { playerAirframe } from './boosts';
import { CRUISE_THROTTLE, DT, PICKUP_REACH, PLAYER_GUN, gunRange } from './config';
import { passing, turnRateLimit } from './flight';
import { angleDiff, clamp, sideOf } from './math';
import { isUseful } from './pickups';
import type { Bandit, Controls, Pickup, PlayerJet, World } from './types';

/** Stick deflection per radian of aiming error. */
const STEER_GAIN = 4;
/** The pilot fires when the aiming error is smaller than this (rad). */
const FIRE_CONE = 0.05;
/** The pilot dodges a bandit it would pass closer than this (u)... */
const AVOID_GAP = 70;
/** ...once that pass is less than this far off (s). */
const AVOID_SECONDS = 0.5;
/**
 * With bandits about, the pilot leaves the fight for a pickup only if the
 * pickup is this much nearer than the nearest bandit, as a share of the
 * bandit's distance.
 */
const PICKUP_DETOUR = 0.5;
/** Distance (u) the pilot allows for turning round when it judges whether a pickup will last. */
const TURN_ROOM = 300;
/** How much wider than its tightest turn the pilot takes its own turning circle to be. */
const TURN_MARGIN = 1.2;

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

/** The nearest pickup worth flying to: one the jet has a use for and can reach before it sinks. */
function nearestPickup(world: World): { pickup: Pickup; distance: number } | undefined {
  const { player } = world;
  let nearest: { pickup: Pickup; distance: number } | undefined;
  for (const pickup of world.pickups) {
    if (!isUseful(world, pickup.kind)) continue;
    const distance = Math.hypot(pickup.x - player.x, pickup.y - player.y);
    if ((distance + TURN_ROOM) / player.speed > pickup.ticksLeft * DT) continue;
    if (!nearest || distance < nearest.distance) {
      nearest = { pickup, distance };
    }
  }
  return nearest;
}

/** Above corner speed the jet turns worse, so the pilot throttles back when a big turn is needed. */
function throttleFor(player: PlayerJet, error: number): number {
  const tooFast = player.speed > playerAirframe(player).cornerSpeed;
  return tooFast && Math.abs(error) > 0.5 ? 0.3 : 1;
}

/**
 * Controls that take the jet to a pickup.
 *
 * A place inside the jet's own turning circle cannot be reached by turning
 * towards it: the jet would circle it until it sank. So the pilot flies
 * straight on until the pickup is outside that circle, and turns then.
 */
function flyTo(player: PlayerJet, pickup: Pickup): Controls {
  const dx = pickup.x - player.x;
  const dy = pickup.y - player.y;
  const error = angleDiff(player.heading, Math.atan2(dy, dx));

  // Centre of the circle the jet would fly if it turned towards the pickup now.
  const side = error < 0 ? -1 : 1;
  const radius = (player.speed / turnRateLimit(playerAirframe(player), player.speed)) * TURN_MARGIN;
  const centreX = -Math.sin(player.heading) * radius * side;
  const centreY = Math.cos(player.heading) * radius * side;
  const inside = Math.hypot(dx - centreX, dy - centreY) < radius - PICKUP_REACH / 2;

  return {
    turn: inside ? 0 : clamp(error * STEER_GAIN, -1, 1),
    throttle: throttleFor(player, error),
    fire: false,
  };
}

/**
 * A stand-in pilot. It reads the world and returns the controls a player
 * would give, so it works anywhere a human does: behind the title screen and
 * in automated tests (`?autopilot=1`).
 *
 * It is a pure function of the world: it changes nothing and draws no random
 * numbers. It flies a simple pursuit: turn to lead the nearest bandit, fire
 * when lined up, and swerve only to avoid a collision. It collects a pickup
 * the jet has a use for when the sky is clear, or when the pickup is much
 * nearer than any bandit. It makes no attempt to dodge gunfire, so it is a
 * fair but beatable pilot.
 */
export function autopilot(world: World): Controls {
  const { player } = world;
  const target = nearestBandit(world);
  const pickup = nearestPickup(world);

  if (!target) {
    if (pickup) return flyTo(player, pickup.pickup);
    // Nobody to chase and nothing to collect: lazy S-turns at cruise power.
    const seconds = world.tick * DT;
    return { turn: 0.55 * Math.sin(seconds * 0.6), throttle: CRUISE_THROTTLE, fire: false };
  }

  // About to fly into a bandit: turn hard away. Nothing is worth a collision.
  const dodgeTurn = dodge(world);
  if (dodgeTurn !== null) {
    return { turn: dodgeTurn, throttle: 1, fire: false };
  }

  const distance = Math.hypot(target.x - player.x, target.y - player.y);
  if (pickup && pickup.distance < distance * PICKUP_DETOUR) {
    return flyTo(player, pickup.pickup);
  }

  const flightTime = distance / PLAYER_GUN.speed;
  const aimX = target.x + Math.cos(target.heading) * target.speed * flightTime;
  const aimY = target.y + Math.sin(target.heading) * target.speed * flightTime;
  const error = angleDiff(player.heading, Math.atan2(aimY - player.y, aimX - player.x));

  return {
    turn: clamp(error * STEER_GAIN, -1, 1),
    throttle: throttleFor(player, error),
    fire: Math.abs(error) < FIRE_CONE && distance < gunRange(PLAYER_GUN),
  };
}
