import { DT, MISSILE } from './config';
import { angleDiff, clamp, wrapAngle } from './math';
import type { Bandit, Missile, SimEvent, World } from './types';
import type { TickStart } from './weapons';
import { damageBandit, firstBanditReached, standingStart } from './weapons';

/** True if a missile is chasing this bandit. `self` is a missile not to count. */
export function isChased(world: World, bandit: Bandit, self?: Missile): boolean {
  return world.missiles.some(
    (missile) => missile !== self && missile.ticksLeft > 0 && missile.targetId === bandit.id,
  );
}

/**
 * Roughly how long a missile at (x, y), flying on `heading`, takes to reach a
 * bandit (s): the time to turn towards it and the time to fly there.
 */
function secondsToReach(x: number, y: number, heading: number, bandit: Bandit): number {
  const dx = bandit.x - x;
  const dy = bandit.y - y;
  const turn = Math.abs(angleDiff(heading, Math.atan2(dy, dx)));
  return turn / MISSILE.turnRate + Math.hypot(dx, dy) / MISSILE.maxSpeed;
}

/**
 * The bandit a missile at (x, y), flying on `heading`, goes for: the one it
 * can reach soonest. It leaves a bandit that another missile is chasing to
 * that missile, unless every bandit has one.
 *
 * @param self the missile that is choosing, so that it does not count itself
 * @returns undefined when there is no bandit in the sky
 */
export function chooseTarget(
  world: World,
  x: number,
  y: number,
  heading: number,
  self?: Missile,
): Bandit | undefined {
  let best: Bandit | undefined;
  let bestSeconds = Number.POSITIVE_INFINITY;
  let bestChased = true;
  for (const bandit of world.bandits) {
    if (bandit.hp <= 0) continue;
    const chased = isChased(world, bandit, self);
    const seconds = secondsToReach(x, y, heading, bandit);
    // A bandit with no missile after it beats one that has, however far off it is.
    const better = chased === bestChased ? seconds < bestSeconds : !chased;
    if (better) {
      best = bandit;
      bestSeconds = seconds;
      bestChased = chased;
    }
  }
  return best;
}

/**
 * Runs the jet's missile button for one tick. A missile leaves on the tick
 * the button goes down, if the jet carries one and there is a bandit to send
 * it after. Returns true if one left.
 *
 * Missiles leave from alternate wings. A new one keeps the jet's speed and
 * heading: it starts to fly by itself on the next tick.
 */
export function stepLauncher(world: World, button: boolean, events: SimEvent[]): boolean {
  const { player } = world;
  const pressed = button && !player.launchHeld;
  player.launchHeld = button;
  if (!pressed || player.missiles <= 0) return false;

  // To the right of the nose when positive, as a gun's barrels are.
  const rail = player.missiles % 2 === 0 ? -MISSILE.railOffset : MISSILE.railOffset;
  const x = player.x - Math.sin(player.heading) * rail;
  const y = player.y + Math.cos(player.heading) * rail;
  const target = chooseTarget(world, x, y, player.heading);
  // Nothing to send it after: it stays on its rail.
  if (!target) return false;

  player.missiles -= 1;
  world.missiles.push({
    id: world.nextId,
    x,
    y,
    heading: player.heading,
    speed: player.speed,
    ticksLeft: MISSILE.lifeTicks,
    targetId: target.id,
  });
  world.nextId += 1;
  events.push({ type: 'missile-launched', x, y, heading: player.heading });
  return true;
}

/**
 * Flies one missile for one tick: it gathers speed, turns as hard as it can
 * towards where its target will be when it gets there, and moves on. With no
 * target it flies straight.
 */
function fly(missile: Missile, target: Bandit | undefined): void {
  missile.speed = Math.min(missile.speed + MISSILE.thrust * DT, MISSILE.maxSpeed);
  if (target) {
    const flightTime = Math.hypot(target.x - missile.x, target.y - missile.y) / missile.speed;
    const aimX = target.x + Math.cos(target.heading) * target.speed * flightTime;
    const aimY = target.y + Math.sin(target.heading) * target.speed * flightTime;
    const error = angleDiff(missile.heading, Math.atan2(aimY - missile.y, aimX - missile.x));
    const most = MISSILE.turnRate * DT;
    missile.heading = wrapAngle(missile.heading + clamp(error, -most, most));
  }
  missile.x += Math.cos(missile.heading) * missile.speed * DT;
  missile.y += Math.sin(missile.heading) * missile.speed * DT;
  missile.ticksLeft -= 1;
}

/**
 * Flies every missile that was in the air when the tick began, and resolves
 * hits. A missile destroys the first bandit it comes within its fuse of,
 * whether or not that is the one it was chasing.
 *
 * A missile whose bandit is gone goes for another. One whose motor burns out
 * falls away. All of them fall away once the jet is destroyed: it was the jet
 * that guided them.
 *
 * Like a cannon round, a missile is tested against the whole of its path and
 * its target's this tick, and one launched during this tick does not move
 * until the next.
 *
 * @param start how the tick began. Leave it out when nothing but the missiles
 *   has moved: every missile is then taken to be in flight and every bandit
 *   to have stood still.
 */
export function stepMissiles(
  world: World,
  events: SimEvent[],
  start: TickStart = standingStart(world),
): void {
  const inFlight = Math.min(start.missiles, world.missiles.length);
  for (let index = 0; index < inFlight; index++) {
    const missile = world.missiles[index];
    if (!missile) continue;
    if (world.player.hp <= 0) {
      missile.ticksLeft = 0;
      events.push({ type: 'missile-spent', x: missile.x, y: missile.y });
      continue;
    }

    let target = world.bandits.find((bandit) => bandit.id === missile.targetId && bandit.hp > 0);
    if (!target) {
      target = chooseTarget(world, missile.x, missile.y, missile.heading, missile);
      missile.targetId = target?.id ?? 0;
    }

    const x0 = missile.x;
    const y0 = missile.y;
    fly(missile, target);

    const reached = firstBanditReached(world, missile, x0, y0, start, MISSILE.fuse);
    if (reached) {
      damageBandit(world, reached, reached.hp, events);
      missile.ticksLeft = 0;
    } else if (missile.ticksLeft <= 0) {
      events.push({ type: 'missile-spent', x: missile.x, y: missile.y });
    }
  }
  // A missile that went off or burnt out stays in the list, with no ticks left,
  // until here: so that the others can tell it is no longer chasing anything.
  world.missiles = world.missiles.filter((missile) => missile.ticksLeft > 0);
}
