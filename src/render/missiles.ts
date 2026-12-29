import { MISSILE } from '../sim/config';
import { TAU } from '../sim/math';
import type { Missile, Point } from '../sim/types';
import { PICKUP_COLOR } from './pickups';
import type { Emitter, TrailStyle } from './trails';

/*
 * What missiles look like in flight: the missile itself, the smoke it leaves,
 * and the mark on the bandit it is chasing.
 *
 * Everything here is worked out from the world and the time, so nothing moves
 * while the game is paused.
 */

/** A missile is drawn larger than life, like the jets. Its tail is this far behind its centre (u). */
const TAIL = 11;
/** A missile's motor flares as it lights: for this many ticks after it leaves the rail. */
const IGNITION_TICKS = 12;
/** Half the side of the mark round a bandit that a missile is chasing (u). */
const LOCK_HALF = 30;
/** Length of each arm of the mark's corners (u). */
const LOCK_ARM = 9;

/** The smoke a missile leaves behind it. */
export const MISSILE_SMOKE: TrailStyle = {
  lifeTicks: 46,
  color: '#eef2f4',
  opacity: 0.42,
  startWidth: 2,
  endWidth: 9,
};

/**
 * Where a missile's motor is: at the current tick, and where it is drawn this frame.
 *
 * @param lead seconds past the last simulation step
 */
export function missileNozzle(missile: Missile, lead: number): Emitter {
  const cos = Math.cos(missile.heading);
  const sin = Math.sin(missile.heading);
  const x = missile.x - cos * TAIL;
  const y = missile.y - sin * TAIL;
  const ahead = missile.speed * lead;
  return { x, y, liveX: x + cos * ahead, liveY: y + sin * ahead };
}

/**
 * Draws every missile in flight.
 *
 * @param lead seconds past the last simulation step, so missiles move smoothly between steps
 * @param seconds simulated time, which flickers the flame; pass 0 to hold it still
 */
export function drawMissiles(
  ctx: CanvasRenderingContext2D,
  missiles: readonly Missile[],
  lead: number,
  seconds: number,
): void {
  for (const missile of missiles) {
    const ahead = missile.speed * lead;
    // 1 as the motor lights, running down to 0 once it has settled.
    const ignition = Math.max(1 - (MISSILE.lifeTicks - missile.ticksLeft) / IGNITION_TICKS, 0);
    // Each flame keeps its own time, so two missiles do not flicker as one.
    const flame = (0.8 + 0.2 * Math.sin(seconds * 75 + missile.id * 1.9)) * (1 + ignition);

    ctx.save();
    ctx.translate(
      missile.x + Math.cos(missile.heading) * ahead,
      missile.y + Math.sin(missile.heading) * ahead,
    );
    ctx.rotate(missile.heading);

    // The flame: a glow while the motor lights, then a wide, soft flame with a hot core.
    if (ignition > 0) {
      ctx.globalAlpha = 0.6 * ignition;
      ctx.fillStyle = '#fff3c4';
      ctx.beginPath();
      ctx.arc(-TAIL - 4, 0, 4 + 7 * ignition, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = '#ffb347';
    ctx.beginPath();
    ctx.moveTo(-TAIL, -2.6);
    ctx.lineTo(-TAIL - 15 * flame, 0);
    ctx.lineTo(-TAIL, 2.6);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath();
    ctx.moveTo(-TAIL, -1.4);
    ctx.lineTo(-TAIL - 8 * flame, 0);
    ctx.lineTo(-TAIL, 1.4);
    ctx.closePath();
    ctx.fill();

    // Fins at the tail.
    ctx.fillStyle = '#8fa1ad';
    ctx.beginPath();
    ctx.moveTo(-5, 0);
    ctx.lineTo(-TAIL - 1.5, -6);
    ctx.lineTo(-TAIL, 0);
    ctx.lineTo(-TAIL - 1.5, 6);
    ctx.closePath();
    ctx.fill();

    // The body, with a pointed nose.
    ctx.fillStyle = '#f2f5f7';
    ctx.strokeStyle = 'rgb(12 24 36 / 70%)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(6.5, -2.3);
    ctx.lineTo(-TAIL, -2.3);
    ctx.lineTo(-TAIL, 2.3);
    ctx.lineTo(6.5, 2.3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }
}

/**
 * Marks each bandit that a missile is chasing: four corners round it, in the
 * colour of the missile pickup.
 *
 * @param seconds simulated time, which makes the marks breathe; pass 0 to hold them still
 */
export function drawLocks(
  ctx: CanvasRenderingContext2D,
  bandits: readonly Point[],
  seconds: number,
): void {
  if (bandits.length === 0) return;
  const half = LOCK_HALF + 2.5 * Math.sin(seconds * 9);

  ctx.strokeStyle = PICKUP_COLOR.missiles;
  ctx.lineWidth = 2;
  ctx.lineCap = 'butt';
  ctx.globalAlpha = 0.9;
  ctx.beginPath();
  for (const bandit of bandits) {
    for (let corner = 0; corner < 4; corner++) {
      // The four corners in turn: each is the one before it, turned a quarter round.
      const angle = (corner * TAU) / 4;
      const cos = Math.round(Math.cos(angle));
      const sin = Math.round(Math.sin(angle));
      const place = (x: number, y: number): [number, number] => [
        bandit.x + x * cos - y * sin,
        bandit.y + x * sin + y * cos,
      ];
      ctx.moveTo(...place(half - LOCK_ARM, -half));
      ctx.lineTo(...place(half, -half));
      ctx.lineTo(...place(half, -half + LOCK_ARM));
    }
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
}
