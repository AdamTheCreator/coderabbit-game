import { TAU } from '../sim/math';
import { hash2 } from './hash';
import type { View } from './view';
import { forEachCell, layerBounds, useLayer, useScreen } from './view';

/*
 * Scenery is drawn in depth layers. Each layer slides past at its own rate
 * (see useLayer), which is what makes the jet look high above the sea.
 * Everything here is cosmetic: it is placed by hashing grid cells, so it is
 * the same every frame and never touches the simulation.
 */

const SEA_PARALLAX = 0.6;
const LOW_CLOUD_PARALLAX = 0.82;
const HIGH_CLOUD_PARALLAX = 1.3;

const SEA_COLOR = '#0d3b5e';

const GLINT_CELL = 170;
const ISLAND_CELL = 1500;
const ISLAND_CHANCE = 0.42;
const ISLAND_REACH = 420;

interface CloudLayer {
  parallax: number;
  cell: number;
  chance: number;
  /** Wind speed in layer units per second. */
  wind: number;
  minRadius: number;
  maxRadius: number;
  spreadX: number;
  spreadY: number;
  color: string;
  highlight: string;
  salt: number;
}

const LOW_CLOUDS: CloudLayer = {
  parallax: LOW_CLOUD_PARALLAX,
  cell: 430,
  chance: 0.3,
  wind: 9,
  minRadius: 34,
  maxRadius: 78,
  spreadX: 120,
  spreadY: 46,
  color: 'rgb(255 255 255 / 10%)',
  highlight: 'rgb(255 255 255 / 7%)',
  salt: 31,
};

const HIGH_CLOUDS: CloudLayer = {
  parallax: HIGH_CLOUD_PARALLAX,
  cell: 980,
  chance: 0.24,
  wind: 22,
  minRadius: 70,
  maxRadius: 150,
  spreadX: 230,
  spreadY: 90,
  color: 'rgb(255 255 255 / 13%)',
  highlight: 'rgb(255 255 255 / 8%)',
  salt: 47,
};

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  ctx.moveTo(x + radius, y);
  ctx.arc(x, y, radius, 0, TAU);
}

function drawGlints(ctx: CanvasRenderingContext2D, view: View, seconds: number): void {
  useLayer(ctx, view, SEA_PARALLAX);
  ctx.fillStyle = '#ffffff';
  forEachCell(layerBounds(view, SEA_PARALLAX, 40), GLINT_CELL, (ix, iy) => {
    for (let i = 0; i < 2; i++) {
      const salt = 100 + i * 10;
      const x = (ix + hash2(ix, iy, salt)) * GLINT_CELL;
      const y = (iy + hash2(ix, iy, salt + 1)) * GLINT_CELL;
      const length = 12 + hash2(ix, iy, salt + 2) * 30;
      const phase = hash2(ix, iy, salt + 3) * TAU;
      const shimmer = 0.55 + 0.45 * Math.sin(seconds * 1.4 + phase);
      ctx.globalAlpha = (0.05 + hash2(ix, iy, salt + 4) * 0.09) * shimmer;
      ctx.fillRect(x, y, length, 1.6);
    }
  });
  ctx.globalAlpha = 1;
}

interface Lobe {
  x: number;
  y: number;
  radius: number;
}

function islandLobes(ix: number, iy: number): Lobe[] {
  const centreX = (ix + 0.25 + hash2(ix, iy, 2) * 0.5) * ISLAND_CELL;
  const centreY = (iy + 0.25 + hash2(ix, iy, 3) * 0.5) * ISLAND_CELL;
  const count = 4 + Math.floor(hash2(ix, iy, 4) * 5);
  const lobes: Lobe[] = [];
  for (let i = 0; i < count; i++) {
    const angle = hash2(ix, iy, 10 + i * 3) * TAU;
    const reach = hash2(ix, iy, 11 + i * 3) * 170;
    lobes.push({
      x: centreX + Math.cos(angle) * reach,
      y: centreY + Math.sin(angle) * reach * 0.8,
      radius: 60 + hash2(ix, iy, 12 + i * 3) * 110,
    });
  }
  return lobes;
}

function fillLobes(
  ctx: CanvasRenderingContext2D,
  lobes: readonly Lobe[],
  color: string,
  grow: number,
  shrink = 1,
): void {
  // One path for all lobes, so overlapping circles blend into a single shape.
  ctx.beginPath();
  for (const lobe of lobes) {
    circle(ctx, lobe.x, lobe.y, Math.max(lobe.radius * shrink + grow, 1));
  }
  ctx.fillStyle = color;
  ctx.fill();
}

function drawIslands(ctx: CanvasRenderingContext2D, view: View): void {
  useLayer(ctx, view, SEA_PARALLAX);
  forEachCell(layerBounds(view, SEA_PARALLAX, ISLAND_REACH), ISLAND_CELL, (ix, iy) => {
    if (hash2(ix, iy, 1) >= ISLAND_CHANCE) return;
    const lobes = islandLobes(ix, iy);
    fillLobes(ctx, lobes, 'rgb(72 190 200 / 22%)', 54); // shallows
    fillLobes(ctx, lobes, 'rgb(96 214 214 / 22%)', 26); // reef
    fillLobes(ctx, lobes, '#d8c592', 10); // beach
    fillLobes(ctx, lobes, '#4a8a52', 0); // lowland
    fillLobes(ctx, lobes, '#356f43', -8, 0.62); // hills
  });
}

function drawClouds(
  ctx: CanvasRenderingContext2D,
  view: View,
  layer: CloudLayer,
  seconds: number,
): void {
  const drift = seconds * layer.wind;
  const reach = layer.spreadX + layer.maxRadius;
  useLayer(ctx, view, layer.parallax, drift);

  const body = new Path2D();
  const top = new Path2D();
  forEachCell(layerBounds(view, layer.parallax, reach, drift), layer.cell, (ix, iy) => {
    if (hash2(ix, iy, layer.salt) >= layer.chance) return;
    const centreX = (ix + hash2(ix, iy, layer.salt + 1)) * layer.cell;
    const centreY = (iy + hash2(ix, iy, layer.salt + 2)) * layer.cell;
    const puffs = 4 + Math.floor(hash2(ix, iy, layer.salt + 3) * 4);
    for (let i = 0; i < puffs; i++) {
      const salt = layer.salt + 10 + i * 3;
      const x = centreX + (hash2(ix, iy, salt) * 2 - 1) * layer.spreadX;
      const y = centreY + (hash2(ix, iy, salt + 1) * 2 - 1) * layer.spreadY;
      const radius =
        layer.minRadius + hash2(ix, iy, salt + 2) * (layer.maxRadius - layer.minRadius);
      body.moveTo(x + radius, y);
      body.arc(x, y, radius, 0, TAU);
      // A smaller puff up and to the left reads as the sunlit top.
      const lit = radius * 0.62;
      top.moveTo(x - radius * 0.18 + lit, y - radius * 0.2);
      top.arc(x - radius * 0.18, y - radius * 0.2, lit, 0, TAU);
    }
  });
  ctx.fillStyle = layer.color;
  ctx.fill(body);
  ctx.fillStyle = layer.highlight;
  ctx.fill(top);
}

/** Everything below the aircraft: sea, sun glints, islands and low cloud. */
export function drawBelow(ctx: CanvasRenderingContext2D, view: View, seconds: number): void {
  useScreen(ctx, view);
  ctx.fillStyle = SEA_COLOR;
  ctx.fillRect(0, 0, view.width, view.height);

  drawGlints(ctx, view, seconds);
  drawIslands(ctx, view);
  drawClouds(ctx, view, LOW_CLOUDS, seconds);
}

/** Everything above the aircraft: high cloud, then a soft darkening at the screen edges. */
export function drawAbove(
  ctx: CanvasRenderingContext2D,
  view: View,
  seconds: number,
  vignette: CanvasGradient,
): void {
  drawClouds(ctx, view, HIGH_CLOUDS, seconds);

  useScreen(ctx, view);
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, view.width, view.height);
}

/** The edge-darkening gradient. Rebuilt only when the canvas changes size. */
export function createVignette(ctx: CanvasRenderingContext2D, view: View): CanvasGradient {
  const centreX = view.width / 2;
  const centreY = view.height / 2;
  const outer = Math.hypot(centreX, centreY);
  const gradient = ctx.createRadialGradient(
    centreX,
    centreY,
    outer * 0.45,
    centreX,
    centreY,
    outer,
  );
  gradient.addColorStop(0, 'rgb(2 10 20 / 0%)');
  gradient.addColorStop(1, 'rgb(2 10 20 / 55%)');
  return gradient;
}

/** A red glow at the screen edges, shown briefly when the player's jet is hit. */
export function createDamageTint(ctx: CanvasRenderingContext2D, view: View): CanvasGradient {
  const centreX = view.width / 2;
  const centreY = view.height / 2;
  const outer = Math.hypot(centreX, centreY);
  const gradient = ctx.createRadialGradient(
    centreX,
    centreY,
    outer * 0.35,
    centreX,
    centreY,
    outer,
  );
  gradient.addColorStop(0, 'rgb(255 40 30 / 0%)');
  gradient.addColorStop(1, 'rgb(255 40 30 / 60%)');
  return gradient;
}
