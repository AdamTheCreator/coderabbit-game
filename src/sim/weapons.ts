import { BANDIT_AIRFRAME, DT, PLAYER_AIRFRAME, SCORE_PER_KILL } from './config';
import { segmentHitsCircle } from './math';
import { nextRange } from './rng';
import type { Aircraft, Bandit, Bullet, Gun, SimEvent, Team, World } from './types';

/** Fires one round from `shooter`'s nose and starts the cannon's cooldown. */
export function fireGun(
  world: World,
  shooter: Aircraft,
  team: Team,
  gun: Gun,
  events: SimEvent[],
): void {
  // No two rounds leave the barrel on quite the same line.
  const heading = shooter.heading + nextRange(world.rng, -gun.spread, gun.spread);
  const x = shooter.x + Math.cos(shooter.heading) * gun.muzzleOffset;
  const y = shooter.y + Math.sin(shooter.heading) * gun.muzzleOffset;
  world.bullets.push({
    x,
    y,
    vx: Math.cos(heading) * gun.speed,
    vy: Math.sin(heading) * gun.speed,
    ticksLeft: gun.lifeTicks,
    team,
  });
  shooter.gunCooldown = gun.intervalTicks;
  events.push({ type: 'shot', team, x, y, heading });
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

/** Takes hull off the player. Does nothing once the player is destroyed. */
export function damagePlayer(world: World, amount: number, events: SimEvent[]): void {
  const { player } = world;
  if (player.hp <= 0) return;
  player.hp = Math.max(0, player.hp - amount);
  events.push({ type: 'hit', team: 'player', x: player.x, y: player.y });
  if (player.hp === 0) {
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

/** True if the round's path this tick, from (x0, y0) to its new position, hits a target. */
function strikes(
  world: World,
  bullet: Bullet,
  x0: number,
  y0: number,
  events: SimEvent[],
): boolean {
  if (bullet.team === 'player') {
    for (const bandit of world.bandits) {
      if (bandit.hp <= 0) continue;
      const hit = segmentHitsCircle(
        x0,
        y0,
        bullet.x,
        bullet.y,
        bandit.x,
        bandit.y,
        BANDIT_AIRFRAME.radius,
      );
      if (hit) {
        damageBandit(world, bandit, 1, events);
        return true;
      }
    }
    return false;
  }

  const { player } = world;
  if (player.hp <= 0) return false;
  const hit = segmentHitsCircle(
    x0,
    y0,
    bullet.x,
    bullet.y,
    player.x,
    player.y,
    PLAYER_AIRFRAME.radius,
  );
  if (hit) {
    damagePlayer(world, 1, events);
  }
  return hit;
}

/**
 * Moves every round by one tick and resolves hits.
 *
 * A round covers up to 16 u in one tick, about the size of its target, so a
 * hit is tested against the whole path flown this tick, not just the end
 * point. Otherwise fast rounds would pass straight through.
 */
export function stepBullets(world: World, events: SimEvent[]): void {
  const flying: Bullet[] = [];
  for (const bullet of world.bullets) {
    const x0 = bullet.x;
    const y0 = bullet.y;
    bullet.x += bullet.vx * DT;
    bullet.y += bullet.vy * DT;
    bullet.ticksLeft -= 1;

    if (strikes(world, bullet, x0, y0, events)) continue;
    if (bullet.ticksLeft > 0) flying.push(bullet);
  }
  world.bullets = flying;
}
