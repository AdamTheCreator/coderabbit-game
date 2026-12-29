import { TAU } from '../sim/math';

export interface AircraftStyle {
  body: string;
  outline: string;
  canopy: string;
  spine: string;
}

export const PLAYER_STYLE: AircraftStyle = {
  body: '#cfd9e2',
  outline: 'rgb(12 24 36 / 70%)',
  canopy: '#17304a',
  spine: 'rgb(60 80 100 / 55%)',
};

/** Bandits are dark red, so they can be told from the player's pale jet at a glance. */
export const BANDIT_STYLE: AircraftStyle = {
  body: '#a3443d',
  outline: 'rgb(30 6 6 / 78%)',
  canopy: '#2b0f10',
  spine: 'rgb(64 16 16 / 60%)',
};

/** Where the drawing pose of an aircraft is this frame. */
export interface Pose {
  x: number;
  y: number;
  heading: number;
  /** Bank from -1 (hard left) to 1 (hard right). */
  bank: number;
  /** Engine output from 0 to 1. */
  throttle: number;
}

/**
 * Jets are drawn larger than life so they read clearly from this height.
 * The outline below is in model units; multiply by this to get world units.
 */
export const SPRITE_SCALE = 1.3;

/** Wingtip position in model units (nose along +x). The other tip is its mirror image. */
const MODEL_WINGTIP = { x: -12, y: 17 } as const;
/** Engine nozzle position in model units. */
const MODEL_NOZZLE = { x: -24, y: 0 } as const;

/** Wingtip position in the aircraft's own frame, in world units. */
export const WINGTIP = {
  x: MODEL_WINGTIP.x * SPRITE_SCALE,
  y: MODEL_WINGTIP.y * SPRITE_SCALE,
} as const;
/** Engine nozzle position in the aircraft's own frame, in world units. */
export const NOZZLE = {
  x: MODEL_NOZZLE.x * SPRITE_SCALE,
  y: MODEL_NOZZLE.y * SPRITE_SCALE,
} as const;

/** How much the wings appear to shorten at full bank, seen from above. */
const BANK_SQUASH = 0.32;

/** One side of the jet's outline, nose first. The other side is its mirror image. */
const HALF_OUTLINE: readonly (readonly [number, number])[] = [
  [24, 0],
  [17, 1.6],
  [10, 2.8],
  [4, 3.6],
  [0, 5.5],
  [-10, 17],
  [-14, 17],
  [-12, 6],
  [-17, 5],
  [-23, 10.5],
  [-26, 10.5],
  [-23, 3],
  [-24, 1.5],
];

let cachedOutline: Path2D | null = null;

function outline(): Path2D {
  if (cachedOutline) return cachedOutline;
  const path = new Path2D();
  HALF_OUTLINE.forEach(([x, y], index) => {
    if (index === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  });
  for (let index = HALF_OUTLINE.length - 1; index >= 1; index--) {
    const point = HALF_OUTLINE[index];
    if (point) path.lineTo(point[0], -point[1]);
  }
  path.closePath();
  cachedOutline = path;
  return path;
}

/** The squash factor for the wings at a given bank. Shared with the trail renderer. */
export function wingScale(bank: number): number {
  return 1 - BANK_SQUASH * Math.min(Math.abs(bank), 1);
}

/** The aircraft's shadow on the sea, far below and off to one side. */
export function drawShadow(ctx: CanvasRenderingContext2D, pose: Pose): void {
  ctx.save();
  ctx.translate(pose.x + 34, pose.y + 52);
  ctx.rotate(pose.heading);
  ctx.scale(0.8 * SPRITE_SCALE, 0.8 * SPRITE_SCALE * wingScale(pose.bank));
  ctx.fillStyle = 'rgb(2 12 24 / 26%)';
  ctx.fill(outline());
  ctx.restore();
}

function drawFlame(ctx: CanvasRenderingContext2D, throttle: number, seconds: number): void {
  // Two overlapping tongues that flicker out of step with each other.
  const flicker = 0.85 + 0.15 * Math.sin(seconds * 47) * Math.sin(seconds * 31 + 1.3);
  const length = (5 + 20 * throttle) * flicker;

  ctx.beginPath();
  ctx.moveTo(MODEL_NOZZLE.x, -2.1);
  ctx.lineTo(MODEL_NOZZLE.x - length, 0);
  ctx.lineTo(MODEL_NOZZLE.x, 2.1);
  ctx.closePath();
  ctx.fillStyle = `rgb(255 150 40 / ${Math.round(35 + 45 * throttle)}%)`;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(MODEL_NOZZLE.x, -1.1);
  ctx.lineTo(MODEL_NOZZLE.x - length * 0.55, 0);
  ctx.lineTo(MODEL_NOZZLE.x, 1.1);
  ctx.closePath();
  ctx.fillStyle = `rgb(255 244 200 / ${Math.round(55 + 40 * throttle)}%)`;
  ctx.fill();
}

/** Draws one jet. The canvas must already be set to the aircraft's layer. */
export function drawAircraft(
  ctx: CanvasRenderingContext2D,
  pose: Pose,
  style: AircraftStyle,
  seconds: number,
): void {
  ctx.save();
  ctx.translate(pose.x, pose.y);
  ctx.rotate(pose.heading);
  ctx.scale(SPRITE_SCALE, SPRITE_SCALE * wingScale(pose.bank));

  drawFlame(ctx, pose.throttle, seconds);

  const path = outline();
  ctx.fillStyle = style.body;
  ctx.fill(path);
  ctx.lineWidth = 0.9;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = style.outline;
  ctx.stroke(path);

  // Spine line from behind the canopy to the tail.
  ctx.beginPath();
  ctx.moveTo(3, 0);
  ctx.lineTo(-22, 0);
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = style.spine;
  ctx.stroke();

  // Canopy, with a small highlight.
  ctx.beginPath();
  ctx.ellipse(10, 0, 5.6, 1.9, 0, 0, TAU);
  ctx.fillStyle = style.canopy;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(11.5, -0.5, 2.4, 0.6, 0, 0, TAU);
  ctx.fillStyle = 'rgb(255 255 255 / 35%)';
  ctx.fill();

  ctx.restore();
}
