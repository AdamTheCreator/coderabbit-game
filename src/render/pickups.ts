import { BOOST_KINDS } from '../sim/boosts';
import { BOOST_TICKS, DT, PICKUP_LIFE_TICKS, SHIELD_POINTS, ticks } from '../sim/config';
import { TAU } from '../sim/math';
import type { BoostKind, Pickup, PickupKind } from '../sim/types';

/*
 * What pickups look like: afloat, waiting to be collected, and worn, as the
 * shield round the player's jet and the rings that time its boosts.
 *
 * Everything here is worked out from the world and the time, so there is no
 * state to keep and nothing moves while the game is paused.
 */

/** The colour of each kind of pickup. The stylesheet uses the same ones for the HUD. */
export const PICKUP_COLOR: Readonly<Record<PickupKind, string>> = {
  repair: '#7dff8a',
  armour: '#ffc857',
  shield: '#6fd0ff',
  twin: '#ff8ad8',
  agility: '#b8a4ff',
  missiles: '#d4ff5a',
};

/** Radius of a pickup's badge (u). */
const BADGE_RADIUS = 17;
/** A pickup grows out of the wreck over this many ticks. */
const APPEAR_TICKS = 20;
/** A pickup blinks for this long before it sinks (ticks). */
const WARNING_TICKS = ticks(3);
/** Radius of the shield round the player's jet (u). */
const SHIELD_RADIUS = 36;
/** Gap between the arcs of the shield (rad). */
const SHIELD_GAP = 0.3;
/** Radius of the ring that times each boost (u). They sit outside the shield. */
const BOOST_RADIUS: Readonly<Record<BoostKind, number>> = { twin: 43, agility: 49 };
/** A boost's ring blinks for this long before the boost runs out (ticks). */
const BOOST_WARNING_TICKS = ticks(3);

/** Draws the sign for one kind of pickup, about 18 u across, centred on the origin. */
function drawSign(ctx: CanvasRenderingContext2D, kind: PickupKind): void {
  ctx.beginPath();
  if (kind === 'repair') {
    // A cross.
    ctx.rect(-2.7, -8.5, 5.4, 17);
    ctx.rect(-8.5, -2.7, 17, 5.4);
  } else if (kind === 'armour') {
    // Two chevrons, one above the other: more plating.
    for (const top of [-8, -0.5]) {
      ctx.moveTo(-8.5, top + 5.5);
      ctx.lineTo(0, top);
      ctx.lineTo(8.5, top + 5.5);
      ctx.lineTo(8.5, top + 9.5);
      ctx.lineTo(0, top + 4);
      ctx.lineTo(-8.5, top + 9.5);
      ctx.closePath();
    }
  } else if (kind === 'shield') {
    // A shield.
    ctx.moveTo(-7.5, -8);
    ctx.lineTo(7.5, -8);
    ctx.lineTo(7.5, 0);
    ctx.quadraticCurveTo(7.5, 6.5, 0, 9.5);
    ctx.quadraticCurveTo(-7.5, 6.5, -7.5, 0);
    ctx.closePath();
  } else if (kind === 'twin') {
    // Two rounds, side by side.
    for (const left of [-7.5, 1.5]) {
      ctx.moveTo(left, 8.5);
      ctx.lineTo(left, -3);
      ctx.lineTo(left + 3, -8.5);
      ctx.lineTo(left + 6, -3);
      ctx.lineTo(left + 6, 8.5);
      ctx.closePath();
    }
  } else if (kind === 'agility') {
    // An arrow most of the way round a small circle: a tight turn.
    ctx.arc(0.5, -1, 8, Math.PI, 2.5 * Math.PI);
    ctx.arc(0.5, -1, 4.4, 2.5 * Math.PI, Math.PI, true);
    ctx.closePath();
    ctx.moveTo(0.5, 0.6);
    ctx.lineTo(-6.5, 5.2);
    ctx.lineTo(0.5, 9.8);
    ctx.closePath();
  } else {
    // A missile, nose up, with its fins spread.
    ctx.moveTo(0, -9.5);
    ctx.lineTo(2.7, -4.5);
    ctx.lineTo(2.7, 3);
    ctx.lineTo(7, 8.5);
    ctx.lineTo(2.7, 7);
    ctx.lineTo(-2.7, 7);
    ctx.lineTo(-7, 8.5);
    ctx.lineTo(-2.7, 3);
    ctx.lineTo(-2.7, -4.5);
    ctx.closePath();
  }
  ctx.fill();
}

/**
 * Draws every pickup afloat.
 *
 * @param tick the world's tick
 * @param alpha how far into the next simulation step this frame is (0 to 1)
 * @param calm true for people who ask their system for less motion: nothing spins, pulses or blinks
 */
export function drawPickups(
  ctx: CanvasRenderingContext2D,
  pickups: readonly Pickup[],
  tick: number,
  alpha: number,
  calm: boolean,
): void {
  const seconds = (tick + alpha) * DT;
  ctx.lineCap = 'butt';
  for (const pickup of pickups) {
    const color = PICKUP_COLOR[pickup.kind];
    const age = Math.max(PICKUP_LIFE_TICKS - pickup.ticksLeft + alpha, 0);
    const grown = 1 - (1 - Math.min(age / APPEAR_TICKS, 1)) ** 3;
    // Each pickup keeps its own time, so several do not pulse as one.
    const phase = seconds * 4 + pickup.id * 1.7;
    const size = grown * (calm ? 1 : 1 + 0.06 * Math.sin(phase));

    // About to sink: it blinks, or for calm eyes simply dims.
    let fade = 1;
    if (pickup.ticksLeft < WARNING_TICKS) {
      fade = calm ? 0.55 : Math.sin(seconds * 16) > 0 ? 1 : 0.3;
    }

    ctx.save();
    ctx.translate(pickup.x, pickup.y);
    ctx.scale(size, size);

    // A soft glow, so it shows against sea and cloud alike.
    ctx.globalAlpha = 0.16 * fade;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, BADGE_RADIUS * 1.75, 0, TAU);
    ctx.fill();

    // The badge.
    ctx.globalAlpha = 0.85 * fade;
    ctx.fillStyle = 'rgb(4 18 32)';
    ctx.beginPath();
    ctx.arc(0, 0, BADGE_RADIUS, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = fade;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.stroke();

    // A turning dashed ring says "collect me".
    ctx.globalAlpha = 0.7 * fade;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 6]);
    ctx.lineDashOffset = calm ? 0 : -seconds * 14;
    ctx.beginPath();
    ctx.arc(0, 0, BADGE_RADIUS + 6, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.globalAlpha = fade;
    ctx.fillStyle = color;
    drawSign(ctx, pickup.kind);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

/**
 * Draws the shield round the player's jet: one arc for each shield point
 * left, so it thins out as it is used up.
 *
 * @param points shield points left
 * @param flash how lately the shield took a hit: 1 at that moment, fading to 0
 * @param seconds simulated time, which turns the ring; pass 0 to hold it still
 */
export function drawShield(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  points: number,
  flash: number,
  seconds: number,
): void {
  if (points <= 0 && flash <= 0) return;
  const color = PICKUP_COLOR.shield;

  // The hit itself: the whole bubble lights up, and a ring runs outwards.
  if (flash > 0) {
    ctx.globalAlpha = 0.3 * flash;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, SHIELD_RADIUS, 0, TAU);
    ctx.fill();

    ctx.globalAlpha = 0.8 * flash;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1 + 2 * flash;
    ctx.beginPath();
    ctx.arc(x, y, SHIELD_RADIUS * (1.6 - 0.6 * flash), 0, TAU);
    ctx.stroke();
  }

  const arc = TAU / SHIELD_POINTS;
  const turn = seconds * 0.9;
  ctx.globalAlpha = 0.55 + 0.4 * flash;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  for (let i = 0; i < Math.min(points, SHIELD_POINTS); i++) {
    ctx.beginPath();
    ctx.arc(
      x,
      y,
      SHIELD_RADIUS,
      turn + i * arc + SHIELD_GAP / 2,
      turn + (i + 1) * arc - SHIELD_GAP / 2,
    );
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/**
 * Draws a ring round the player's jet for each boost that is running. The
 * ring is a clock: it starts whole and runs down to nothing as the boost does.
 *
 * @param boosts ticks left of each boost
 * @param alpha how far into the next simulation step this frame is (0 to 1)
 * @param seconds simulated time, which blinks a ring that is about to run out; pass 0 to hold it still
 */
export function drawBoosts(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  boosts: Readonly<Record<BoostKind, number>>,
  alpha: number,
  seconds: number,
): void {
  ctx.lineCap = 'butt';
  for (const kind of BOOST_KINDS) {
    const left = boosts[kind] - alpha;
    if (left <= 0) continue;
    const radius = BOOST_RADIUS[kind];
    const share = Math.min(left / BOOST_TICKS[kind], 1);
    const ending = left < BOOST_WARNING_TICKS;
    const fade = ending && Math.sin(seconds * 16) < 0 ? 0.35 : 1;

    ctx.strokeStyle = PICKUP_COLOR[kind];
    // The whole ring, faintly, so what is left can be judged against it.
    ctx.globalAlpha = 0.14;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.stroke();

    // What is left, clockwise from the top.
    ctx.globalAlpha = 0.8 * fade;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, radius, -Math.PI / 2, -Math.PI / 2 + TAU * share);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
