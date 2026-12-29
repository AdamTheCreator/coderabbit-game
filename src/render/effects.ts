import { DT } from '../sim/config';
import { TAU } from '../sim/math';
import type { SimEvent } from '../sim/types';
import { hash2 } from './hash';
import { MISSILE_SMOKE } from './missiles';
import { PICKUP_COLOR } from './pickups';

/*
 * Short-lived visual effects: muzzle flashes, hit sparks, explosions, smoke,
 * the burst when a pickup is collected, and the puff where a missile lit or burnt out.
 *
 * An effect records what happened, where, and on which tick. Each frame, every
 * particle's position is worked out from the effect's age. So there is no
 * per-particle state to keep, effects freeze when the game is paused, and they
 * look the same at any frame rate. Scatter comes from hash2: never from
 * Math.random, and never from the simulation's generator.
 */

interface Effect {
  kind: 'muzzle' | 'sparks' | 'blast' | 'collect' | 'puff';
  x: number;
  y: number;
  heading: number;
  /** Tick the effect started on. */
  tick: number;
  /** Ticks until every part of the effect has faded. */
  life: number;
  /** Feeds hash2, so no two effects scatter the same way. */
  salt: number;
  /** Size multiplier. */
  scale: number;
  color: string;
}

const MUZZLE_TICKS = 3;
const SPARK_TICKS = 14;
/** Longest-lived part of an explosion: the smoke. */
const BLAST_TICKS = 120;
const FLASH_TICKS = 7;
const RING_TICKS = 20;
/** How far the wreck's momentum carries an explosion along its heading (u). */
const BLAST_CARRY = 70;
/** How long a hit on the player is felt (screen flash and shake), in ticks. */
const IMPACT_TICKS = 24;
/** How long the shield glows after it takes a hit, in ticks. */
const SHIELD_FLASH_TICKS = 18;
const COLLECT_TICKS = 28;
const PUFF_TICKS = 36;
/** Safety limit. Old effects are dropped first. */
const MAX_EFFECTS = 240;

const PLAYER_FIRE = '#fff3c4';
const BANDIT_FIRE = '#ffb08a';

export interface Effects {
  /**
   * Starts the effects for the events of one simulation step.
   * @param tick the world's tick after that step
   */
  add(events: readonly SimEvent[], tick: number): void;
  /** Smoke, drawn under the aircraft. `now` is the time in ticks, fractions included. */
  drawBelow(ctx: CanvasRenderingContext2D, now: number): void;
  /** Flashes, fire and sparks, drawn over the aircraft. */
  drawAbove(ctx: CanvasRenderingContext2D, now: number): void;
  /** How hard the player's jet was just hit: up to 1 at the moment of impact, fading to 0. */
  impact(now: number): number;
  /** How lately the player's shield took a hit: 1 at that moment, fading to 0. */
  shieldFlash(now: number): number;
  clear(): void;
}

function drawMuzzle(ctx: CanvasRenderingContext2D, effect: Effect, age: number): void {
  ctx.save();
  ctx.translate(effect.x, effect.y);
  ctx.rotate(effect.heading);
  ctx.globalAlpha = 1 - age / MUZZLE_TICKS;
  ctx.fillStyle = effect.color;
  ctx.beginPath();
  ctx.moveTo(-3, 0);
  ctx.lineTo(3, -3.2);
  ctx.lineTo(15, 0);
  ctx.lineTo(3, 3.2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawSparks(ctx: CanvasRenderingContext2D, effect: Effect, age: number): void {
  const t = age / SPARK_TICKS;
  const seconds = age * DT;

  ctx.strokeStyle = effect.color;
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.globalAlpha = 1 - t;
  ctx.beginPath();
  for (let i = 0; i < 7; i++) {
    const angle = hash2(effect.salt, i, 1) * TAU;
    const speed = 90 + 190 * hash2(effect.salt, i, 2);
    const reach = speed * seconds * (1 - 0.4 * t);
    const tail = reach * 0.6;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    ctx.moveTo(effect.x + cos * tail, effect.y + sin * tail);
    ctx.lineTo(effect.x + cos * reach, effect.y + sin * reach);
  }
  ctx.stroke();

  // A brief flash at the point of impact.
  if (t < 0.4) {
    ctx.globalAlpha = (1 - t / 0.4) * 0.85;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(effect.x, effect.y, 4 + 10 * t, 0, TAU);
    ctx.fill();
  }
}

/** Centre of an explosion `seconds` after it started: carried along, slowing down. */
function blastCentre(effect: Effect, seconds: number): [number, number] {
  const carried = BLAST_CARRY * (1 - Math.exp(-2.5 * seconds));
  return [
    effect.x + Math.cos(effect.heading) * carried,
    effect.y + Math.sin(effect.heading) * carried,
  ];
}

function drawBlastSmoke(ctx: CanvasRenderingContext2D, effect: Effect, age: number): void {
  const [centreX, centreY] = blastCentre(effect, age * DT);
  ctx.fillStyle = '#23272e';
  for (let i = 0; i < 7; i++) {
    const life = 70 + 50 * hash2(effect.salt, i, 10);
    if (age >= life) continue;
    const t = age / life;
    const angle = hash2(effect.salt, i, 11) * TAU;
    const offset = (10 + 30 * hash2(effect.salt, i, 12)) * (0.35 + t) * effect.scale;
    const radius = (11 + 15 * hash2(effect.salt, i, 13)) * (0.7 + 1.4 * t) * effect.scale;
    // Fades in over the first few ticks, so it appears to grow out of the fire.
    ctx.globalAlpha = 0.36 * (1 - t) * Math.min(age / 8, 1);
    ctx.beginPath();
    ctx.arc(centreX + Math.cos(angle) * offset, centreY + Math.sin(angle) * offset, radius, 0, TAU);
    ctx.fill();
  }
}

function drawBlastFire(ctx: CanvasRenderingContext2D, effect: Effect, age: number): void {
  const seconds = age * DT;
  const [centreX, centreY] = blastCentre(effect, seconds);
  const { scale } = effect;

  // Shock ring.
  if (age < RING_TICKS) {
    const t = age / RING_TICKS;
    ctx.globalAlpha = 0.5 * (1 - t);
    ctx.strokeStyle = '#ffe9c2';
    ctx.lineWidth = 0.6 + 3 * (1 - t);
    ctx.beginPath();
    ctx.arc(effect.x, effect.y, (12 + 100 * (1 - (1 - t) ** 2)) * scale, 0, TAU);
    ctx.stroke();
  }

  // Fireball: blobs that swell and cool from white-hot to dull red.
  for (let i = 0; i < 9; i++) {
    const life = 24 + 20 * hash2(effect.salt, i, 3);
    if (age >= life) continue;
    const t = age / life;
    const angle = hash2(effect.salt, i, 4) * TAU;
    const drift = (20 + 75 * hash2(effect.salt, i, 5)) * seconds * (1 - 0.45 * t) * scale;
    const radius = (7 + 13 * hash2(effect.salt, i, 6)) * (0.55 + 0.95 * t) * scale;
    ctx.globalAlpha = 0.92 * (1 - t) ** 1.3;
    ctx.fillStyle = t < 0.25 ? '#fff3c4' : t < 0.55 ? '#ffb347' : '#d9541e';
    ctx.beginPath();
    ctx.arc(centreX + Math.cos(angle) * drift, centreY + Math.sin(angle) * drift, radius, 0, TAU);
    ctx.fill();
  }

  // Embers: flung out fast, then slowed by the air.
  ctx.strokeStyle = '#ffd08a';
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const life = 30 + 26 * hash2(effect.salt, i, 7);
    if (age >= life) continue;
    const t = age / life;
    const angle = hash2(effect.salt, i, 8) * TAU;
    const speed = (150 + 260 * hash2(effect.salt, i, 9)) * scale;
    const reach = (speed * (1 - Math.exp(-3 * seconds))) / 3;
    const tail = Math.max(reach - (3 + 9 * (1 - t)), 0);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    ctx.globalAlpha = 1 - t;
    ctx.beginPath();
    ctx.moveTo(effect.x + cos * tail, effect.y + sin * tail);
    ctx.lineTo(effect.x + cos * reach, effect.y + sin * reach);
    ctx.stroke();
  }

  // The first flash.
  if (age < FLASH_TICKS) {
    const t = age / FLASH_TICKS;
    ctx.globalAlpha = 1 - t;
    ctx.fillStyle = '#fffbe6';
    ctx.beginPath();
    ctx.arc(effect.x, effect.y, (16 + 36 * t) * scale, 0, TAU);
    ctx.fill();
  }
}

/** A pickup being collected: a ring runs outwards and a few motes drift up and fade. */
function drawCollect(ctx: CanvasRenderingContext2D, effect: Effect, age: number): void {
  const t = age / COLLECT_TICKS;
  const eased = 1 - (1 - t) ** 2;

  ctx.strokeStyle = effect.color;
  ctx.globalAlpha = 0.9 * (1 - t);
  ctx.lineWidth = 0.8 + 3 * (1 - t);
  ctx.beginPath();
  ctx.arc(effect.x, effect.y, 18 + 52 * eased, 0, TAU);
  ctx.stroke();

  ctx.fillStyle = effect.color;
  for (let i = 0; i < 8; i++) {
    const angle = hash2(effect.salt, i, 14) * TAU;
    const reach = (16 + 44 * hash2(effect.salt, i, 15)) * eased;
    ctx.globalAlpha = (1 - t) ** 1.5;
    ctx.beginPath();
    ctx.arc(
      effect.x + Math.cos(angle) * reach,
      effect.y + Math.sin(angle) * reach,
      2.6 * (1 - 0.6 * t),
      0,
      TAU,
    );
    ctx.fill();
  }
}

/**
 * A little pale smoke that hangs and thins: where a missile's motor lit, and
 * where one burnt out and fell away.
 */
function drawPuff(ctx: CanvasRenderingContext2D, effect: Effect, age: number): void {
  const t = age / PUFF_TICKS;
  ctx.fillStyle = effect.color;
  ctx.globalAlpha = 0.4 * (1 - t);
  for (let i = 0; i < 4; i++) {
    const angle = hash2(effect.salt, i, 16) * TAU;
    const offset = (3 + 9 * hash2(effect.salt, i, 17)) * (0.4 + t) * effect.scale;
    const radius = (4 + 5 * hash2(effect.salt, i, 18)) * (0.6 + 1.2 * t) * effect.scale;
    ctx.beginPath();
    ctx.arc(
      effect.x + Math.cos(angle) * offset,
      effect.y + Math.sin(angle) * offset,
      radius,
      0,
      TAU,
    );
    ctx.fill();
  }
}

export function createEffects(): Effects {
  let effects: Effect[] = [];
  let nextSalt = 1;
  let impactTick = Number.NEGATIVE_INFINITY;
  let impactStrength = 0;
  let shieldTick = Number.NEGATIVE_INFINITY;

  const start = (
    kind: Effect['kind'],
    life: number,
    tick: number,
    x: number,
    y: number,
    heading: number,
    scale: number,
    color: string,
  ): void => {
    effects.push({ kind, x, y, heading, tick, life, salt: nextSalt, scale, color });
    nextSalt += 1;
  };

  /** Calls `visit` for every effect that is still running, with its age in ticks. */
  const forEachLive = (now: number, visit: (effect: Effect, age: number) => void): void => {
    for (const effect of effects) {
      const age = now - effect.tick;
      if (age >= 0 && age < effect.life) visit(effect, age);
    }
  };

  return {
    add(events, tick) {
      for (const event of events) {
        if (event.type === 'shot') {
          const color = event.team === 'player' ? PLAYER_FIRE : BANDIT_FIRE;
          start('muzzle', MUZZLE_TICKS, tick, event.x, event.y, event.heading, 1, color);
        } else if (event.type === 'hit') {
          start('sparks', SPARK_TICKS, tick, event.x, event.y, 0, 1, '#ffe9a8');
          if (event.team === 'player') {
            impactTick = tick;
            impactStrength = 0.6;
          }
        } else if (event.type === 'destroyed') {
          const scale = event.team === 'player' ? 1.5 : 1;
          start('blast', BLAST_TICKS, tick, event.x, event.y, event.heading, scale, '');
          if (event.team === 'player') {
            impactTick = tick;
            impactStrength = 1;
          }
        } else if (event.type === 'shield-hit') {
          start('sparks', SPARK_TICKS, tick, event.x, event.y, 0, 1, PICKUP_COLOR.shield);
          shieldTick = tick;
        } else if (event.type === 'pickup-taken') {
          const color = PICKUP_COLOR[event.kind];
          start('collect', COLLECT_TICKS, tick, event.x, event.y, 0, 1, color);
        } else if (event.type === 'missile-launched') {
          start('puff', PUFF_TICKS, tick, event.x, event.y, 0, 0.7, MISSILE_SMOKE.color);
        } else if (event.type === 'missile-spent') {
          start('puff', PUFF_TICKS, tick, event.x, event.y, 0, 1, MISSILE_SMOKE.color);
        }
      }

      if (effects.some((effect) => tick - effect.tick >= effect.life)) {
        effects = effects.filter((effect) => tick - effect.tick < effect.life);
      }
      if (effects.length > MAX_EFFECTS) {
        effects = effects.slice(effects.length - MAX_EFFECTS);
      }
    },

    drawBelow(ctx, now) {
      forEachLive(now, (effect, age) => {
        if (effect.kind === 'blast') drawBlastSmoke(ctx, effect, age);
        else if (effect.kind === 'puff') drawPuff(ctx, effect, age);
      });
      ctx.globalAlpha = 1;
    },

    drawAbove(ctx, now) {
      forEachLive(now, (effect, age) => {
        if (effect.kind === 'muzzle') drawMuzzle(ctx, effect, age);
        else if (effect.kind === 'sparks') drawSparks(ctx, effect, age);
        else if (effect.kind === 'collect') drawCollect(ctx, effect, age);
        else if (effect.kind === 'blast') drawBlastFire(ctx, effect, age);
      });
      ctx.globalAlpha = 1;
    },

    impact(now) {
      const age = now - impactTick;
      if (age < 0 || age >= IMPACT_TICKS) return 0;
      return impactStrength * (1 - age / IMPACT_TICKS);
    },

    shieldFlash(now) {
      const age = now - shieldTick;
      if (age < 0 || age >= SHIELD_FLASH_TICKS) return 0;
      return 1 - age / SHIELD_FLASH_TICKS;
    },

    clear() {
      effects = [];
      impactTick = Number.NEGATIVE_INFINITY;
      impactStrength = 0;
      shieldTick = Number.NEGATIVE_INFINITY;
    },
  };
}
