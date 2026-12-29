import { noBoosts } from './boosts';
import { BANDIT_AIRFRAME, DT, PLAYER_AIRFRAME, SCORE_PER_KILL } from './config';
import { segmentCircleEntry } from './math';
import { nextRange } from './rng';
import type { Aircraft, Bandit, Bullet, Gun, Point, SimEvent, Team, World } from './types';

/**
 * Fires one shot, which is a round from each of the gun's barrels, and starts
 * the cannon's cooldown. Every round draws its own aiming error, so a gun
 * with two barrels draws two random numbers a shot.
 */
export function fireGun(
  world: World,
  shooter: Aircraft,
  team: Team,
  gun: Gun,
  events: SimEvent[],
): void {
  const cos = Math.cos(shooter.heading);
  const sin = Math.sin(shooter.heading);
  for (const barrel of gun.barrels) {
    // No two rounds leave a barrel on quite the same line.
    const heading = shooter.heading + nextRange(world.rng, -gun.spread, gun.spread);
    // Ahead of the aircraft's centre, and `barrel` to the right of its nose.
    const x = shooter.x + cos * gun.muzzleOffset - sin * barrel;
    const y = shooter.y + sin * gun.muzzleOffset + cos * barrel;
    world.bullets.push({
      x,
      y,
      vx: Math.cos(heading) * gun.speed,
      vy: Math.sin(heading) * gun.speed,
      ticksLeft: gun.lifeTicks,
      team,
    });
    events.push({ type: 'shot', team, x, y, heading });
  }
  shooter.gunCooldown = gun.intervalTicks;
}

/**
 * Runs one aircraft's cannon for one tick: counts the cooldown down and fires
 * if the trigger is held and the cannon is ready. Returns true if it fired.
 */
export function stepGun(
  world: World,
  shooter: Aircraft,
  team: Team,
  gun: Gun,
  trigger: boolean,
  events: SimEvent[],
): boolean {
  if (shooter.gunCooldown > 0) {
    shooter.gunCooldown -= 1;
  }
  if (!trigger || shooter.gunCooldown > 0) {
    return false;
  }
  fireGun(world, shooter, team, gun, events);
  return true;
}

/**
 * Damages the player's jet. The shield takes what it can and the hull takes
 * the rest. A jet that is destroyed loses whatever boosts it had running.
 * Does nothing once the player is destroyed.
 */
export function damagePlayer(world: World, amount: number, events: SimEvent[]): void {
  const { player } = world;
  if (player.hp <= 0) return;

  const absorbed = Math.min(player.shield, amount);
  if (absorbed > 0) {
    player.shield -= absorbed;
    events.push({ type: 'shield-hit', x: player.x, y: player.y });
  }
  const through = amount - absorbed;
  if (through <= 0) return;

  player.hp = Math.max(0, player.hp - through);
  events.push({ type: 'hit', team: 'player', x: player.x, y: player.y });
  if (player.hp === 0) {
    player.boosts = noBoosts();
    events.push({
      type: 'destroyed',
      team: 'player',
      x: player.x,
      y: player.y,
      heading: player.heading,
    });
  }
}

/**
 * Takes hull off a bandit and scores the kill if that destroys it. The bandit
 * stays in `world.bandits` until the end of the step, with `hp` at zero.
 */
export function damageBandit(
  world: World,
  bandit: Bandit,
  amount: number,
  events: SimEvent[],
): void {
  if (bandit.hp <= 0) return;
  bandit.hp = Math.max(0, bandit.hp - amount);
  events.push({ type: 'hit', team: 'bandit', x: bandit.x, y: bandit.y });
  if (bandit.hp === 0) {
    world.kills += 1;
    world.score += SCORE_PER_KILL;
    events.push({
      type: 'destroyed',
      team: 'bandit',
      x: bandit.x,
      y: bandit.y,
      heading: bandit.heading,
    });
  }
}

/**
 * How a tick began. `stepBullets` needs it to judge hits over the whole tick
 * and not just at its end.
 */
export interface TickStart {
  /**
   * How many rounds were already in the air, counted from the front of
   * `world.bullets`. Rounds fired during the tick come after them.
   */
  readonly rounds: number;
  /** How many missiles were already in the air, counted the same way in `world.missiles`. */
  readonly missiles: number;
  /** Where the player was before it moved. */
  readonly player: Point;
  /** Where each bandit was before it moved, in `world.bandits` order. */
  readonly bandits: readonly Point[];
}

/**
 * The start of a tick in which every round and missile was already flying and
 * no aircraft moved.
 */
export function standingStart(world: World): TickStart {
  return {
    rounds: world.bullets.length,
    missiles: world.missiles.length,
    player: world.player,
    bandits: world.bandits,
  };
}

/**
 * When, during the tick, something fired first comes within `radius` of a
 * target: 0 at the start of the tick, 1 at its end, null for a miss.
 *
 * It flew from (x0, y0) to where it is now while the target flew from `from`
 * to where it is now. Seen from the target, that is one straight path past a
 * circle that stands still.
 */
function touches(
  shot: Point,
  x0: number,
  y0: number,
  target: Point,
  from: Point,
  radius: number,
): number | null {
  return segmentCircleEntry(
    x0 - from.x,
    y0 - from.y,
    shot.x - target.x,
    shot.y - target.y,
    0,
    0,
    radius,
  );
}

/**
 * The bandit that something fired by the player reaches this tick, flying
 * from (x0, y0) to where it is now. With more than one bandit on the path, it
 * is the first one reached.
 *
 * @param radius how close to a bandit's centre counts as reaching it (u)
 */
export function firstBanditReached(
  world: World,
  shot: Point,
  x0: number,
  y0: number,
  start: TickStart,
  radius: number,
): Bandit | undefined {
  let first: Bandit | undefined;
  let firstAt = Number.POSITIVE_INFINITY;
  for (let index = 0; index < world.bandits.length; index++) {
    const bandit = world.bandits[index];
    if (!bandit || bandit.hp <= 0) continue;
    const from = start.bandits[index] ?? bandit;
    const at = touches(shot, x0, y0, bandit, from, radius);
    if (at !== null && at < firstAt) {
      first = bandit;
      firstAt = at;
    }
  }
  return first;
}

/** Resolves one round's flight this tick, from (x0, y0) to its new position. True if it hit. */
function strikes(
  world: World,
  bullet: Bullet,
  x0: number,
  y0: number,
  start: TickStart,
  events: SimEvent[],
): boolean {
  if (bullet.team === 'player') {
    const bandit = firstBanditReached(world, bullet, x0, y0, start, BANDIT_AIRFRAME.radius);
    if (!bandit) return false;
    damageBandit(world, bandit, 1, events);
    return true;
  }

  const { player } = world;
  if (player.hp <= 0) return false;
  if (touches(bullet, x0, y0, player, start.player, PLAYER_AIRFRAME.radius) === null) return false;
  damagePlayer(world, 1, events);
  return true;
}

/**
 * Moves every round that was in the air when the tick began, and resolves hits.
 *
 * A round covers up to 16 u in one tick, about the size of its target, and
 * the target moves as well. So a hit is tested against the whole of both
 * paths this tick, not just where they end up. Otherwise fast rounds would
 * pass straight through, and a jet could fly across a round's path unharmed.
 *
 * A round fired during this tick left the muzzle at the end of it. It is in
 * the world but has not flown yet: it starts moving on the next tick, when
 * its path and its target's cover the same stretch of time.
 *
 * @param start how the tick began. Leave it out when nothing but the rounds
 *   has moved: every round is then taken to be in flight and every aircraft
 *   to have stood still.
 */
export function stepBullets(
  world: World,
  events: SimEvent[],
  start: TickStart = standingStart(world),
): void {
  const flying: Bullet[] = [];
  for (let index = 0; index < world.bullets.length; index++) {
    const bullet = world.bullets[index];
    if (!bullet) continue;
    if (index >= start.rounds) {
      flying.push(bullet);
      continue;
    }
    const x0 = bullet.x;
    const y0 = bullet.y;
    bullet.x += bullet.vx * DT;
    bullet.y += bullet.vy * DT;
    bullet.ticksLeft -= 1;

    if (strikes(world, bullet, x0, y0, start, events)) continue;
    if (bullet.ticksLeft > 0) flying.push(bullet);
  }
  world.bullets = flying;
}
