import { clamp } from '../sim/math';
import type { View } from './view';
import { useScreen } from './view';

/** Gap between a marker and the edge of the screen, in CSS pixels. */
export const MARKER_INSET = 26;
const MARKER_SIZE = 9;
/** Something this far from the camera (u) gets the faintest marker. */
const FAINT_DISTANCE = 1400;

/** How one kind of thing is marked at the edge of the screen. */
export interface MarkerStyle {
  fill: string;
  outline: string;
  /** A chevron points at a threat. A diamond points at something worth having. */
  shape: 'chevron' | 'diamond';
}

/** Bandits: red chevrons. */
export const THREAT_MARKER: MarkerStyle = {
  fill: '#ff6b5e',
  outline: 'rgb(24 4 4 / 75%)',
  shape: 'chevron',
};

export interface Marker {
  /** Where the marker goes on screen, in CSS pixels from the top left. */
  x: number;
  y: number;
  /** Direction the marker points, in radians (0 is right, positive is clockwise). */
  angle: number;
  /** Distance from the camera to the thing it marks (u). */
  distance: number;
}

/**
 * Where to mark something that is off screen: on the line from the screen
 * centre towards it, just inside the screen edge. Returns null if the thing is
 * on screen and needs no marker.
 */
export function edgeMarker(view: View, worldX: number, worldY: number): Marker | null {
  const halfWidth = view.width / 2;
  const halfHeight = view.height / 2;
  const dx = (worldX - view.camX) * view.scale;
  const dy = (worldY - view.camY) * view.scale;
  if (Math.abs(dx) <= halfWidth && Math.abs(dy) <= halfHeight) return null;

  // Shrink the offset until it fits inside the inset border. Dividing by zero
  // gives Infinity, which Math.min ignores in favour of the other axis.
  const fit = Math.min(
    Math.max(halfWidth - MARKER_INSET, 1) / Math.abs(dx),
    Math.max(halfHeight - MARKER_INSET, 1) / Math.abs(dy),
  );
  return {
    x: halfWidth + dx * fit,
    y: halfHeight + dy * fit,
    angle: Math.atan2(dy, dx),
    distance: Math.hypot(dx, dy) / view.scale,
  };
}

/** Draws a marker at the screen edge for every given point that is off screen. */
export function drawEdgeMarkers(
  ctx: CanvasRenderingContext2D,
  view: View,
  points: readonly { readonly x: number; readonly y: number }[],
  style: MarkerStyle = THREAT_MARKER,
): void {
  useScreen(ctx, view);
  ctx.lineWidth = 1;
  ctx.lineJoin = 'round';
  ctx.fillStyle = style.fill;
  ctx.strokeStyle = style.outline;
  for (const point of points) {
    const marker = edgeMarker(view, point.x, point.y);
    if (!marker) continue;
    ctx.save();
    ctx.translate(marker.x, marker.y);
    ctx.rotate(marker.angle);
    // Nearer things are marked more boldly.
    ctx.globalAlpha = clamp(1.15 - marker.distance / FAINT_DISTANCE, 0.4, 1);
    ctx.beginPath();
    ctx.moveTo(MARKER_SIZE, 0);
    if (style.shape === 'chevron') {
      ctx.lineTo(-MARKER_SIZE * 0.7, -MARKER_SIZE * 0.8);
      ctx.lineTo(-MARKER_SIZE * 0.25, 0);
      ctx.lineTo(-MARKER_SIZE * 0.7, MARKER_SIZE * 0.8);
    } else {
      ctx.lineTo(0, -MARKER_SIZE * 0.7);
      ctx.lineTo(-MARKER_SIZE, 0);
      ctx.lineTo(0, MARKER_SIZE * 0.7);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}
