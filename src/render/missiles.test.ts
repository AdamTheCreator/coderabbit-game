import { describe, expect, it } from 'vitest';
import { BANDIT_AIRFRAME, MISSILE } from '../sim/config';
import { TAU } from '../sim/math';
import { createRng, nextRange } from '../sim/rng';
import { makeMissile } from '../sim/testing';
import { drawLocks, drawMissiles, missileNozzle } from './missiles';

interface Call {
  name: string;
  args: number[];
}

/**
 * Stands in for a canvas. It takes any setting and any drawing call, and
 * keeps a list of the calls in the order they were made.
 */
function spyCanvas(): { ctx: CanvasRenderingContext2D; calls: Call[] } {
  const calls: Call[] = [];
  const settings: Record<string | symbol, unknown> = {};
  const canvas = new Proxy(settings, {
    get(target, name) {
      if (name in target) return target[name];
      return (...args: number[]) => {
        calls.push({ name: String(name), args });
      };
    },
  });
  return { ctx: canvas as unknown as CanvasRenderingContext2D, calls };
}

describe('missileNozzle', () => {
  it('is behind the missile, on its line of flight', () => {
    const rng = createRng(31);
    for (let i = 0; i < 200; i++) {
      const missile = makeMissile({
        x: nextRange(rng, -500, 500),
        y: nextRange(rng, -500, 500),
        heading: nextRange(rng, -Math.PI, Math.PI),
      });
      const nozzle = missileNozzle(missile, 0);
      const back = Math.hypot(missile.x - nozzle.x, missile.y - nozzle.y);
      expect(back).toBeGreaterThan(0);
      // From the nozzle, the missile is dead ahead.
      expect(nozzle.x + Math.cos(missile.heading) * back).toBeCloseTo(missile.x, 9);
      expect(nozzle.y + Math.sin(missile.heading) * back).toBeCloseTo(missile.y, 9);
      // With no time gone since the step, it is drawn where it is.
      expect(nozzle.liveX).toBe(nozzle.x);
      expect(nozzle.liveY).toBe(nozzle.y);
    }
  });

  it('is drawn as far on as the missile flies in the time since the step', () => {
    const missile = makeMissile({ x: 40, y: -70, heading: 2.1, speed: 480 });
    const lead = 0.011;
    const nozzle = missileNozzle(missile, lead);
    expect(nozzle.liveX - nozzle.x).toBeCloseTo(Math.cos(2.1) * 480 * lead, 9);
    expect(nozzle.liveY - nozzle.y).toBeCloseTo(Math.sin(2.1) * 480 * lead, 9);
  });
});

describe('drawMissiles', () => {
  it('draws nothing when there are no missiles', () => {
    const { ctx, calls } = spyCanvas();
    drawMissiles(ctx, [], 0.01, 3);
    expect(calls).toEqual([]);
  });

  it('draws each missile on its heading, as far on as it flies in the time since the step', () => {
    const missiles = [
      makeMissile({ id: 1, x: 100, y: 200, heading: 0.7, speed: 300 }),
      makeMissile({ id: 2, x: -50, y: 80, heading: -2.4, speed: MISSILE.maxSpeed }),
    ];
    const lead = 0.009;
    const { ctx, calls } = spyCanvas();
    drawMissiles(ctx, missiles, lead, 3);

    const placed = calls.filter((call) => call.name === 'translate').map((call) => call.args);
    const turned = calls.filter((call) => call.name === 'rotate').map((call) => call.args);
    expect(placed.length).toBe(missiles.length);
    missiles.forEach((missile, index) => {
      expect(placed[index]?.[0]).toBeCloseTo(
        missile.x + Math.cos(missile.heading) * missile.speed * lead,
        9,
      );
      expect(placed[index]?.[1]).toBeCloseTo(
        missile.y + Math.sin(missile.heading) * missile.speed * lead,
        9,
      );
      expect(turned[index]).toEqual([missile.heading]);
    });
    // Whatever it changed on the canvas for one missile is put back before the next.
    const saves = calls.filter((call) => call.name === 'save').length;
    expect(saves).toBe(missiles.length);
    expect(calls.filter((call) => call.name === 'restore').length).toBe(saves);
  });

  it('flares as the motor lights, and settles', () => {
    /** How far the flame reaches behind a missile with this much of its burn left. */
    const flameReach = (ticksLeft: number): number => {
      const { ctx, calls } = spyCanvas();
      // Time 0 holds the flicker still, so only the motor's age tells.
      drawMissiles(ctx, [makeMissile({ ticksLeft })], 0, 0);
      const points = calls.filter((call) => call.name === 'lineTo' || call.name === 'moveTo');
      return -Math.min(...points.map((call) => call.args[0] ?? 0));
    };

    const lighting = flameReach(MISSILE.lifeTicks);
    const settled = flameReach(MISSILE.lifeTicks - 60);
    expect(lighting).toBeGreaterThan(settled);
    // Once settled it stays as it is for the rest of the burn.
    expect(flameReach(1)).toBe(settled);
  });
});

describe('drawLocks', () => {
  it('draws nothing when no bandit is being chased', () => {
    const { ctx, calls } = spyCanvas();
    drawLocks(ctx, [], 2);
    expect(calls).toEqual([]);
  });

  it('puts four corners square round each bandit, clear of its airframe', () => {
    const bandits = [
      { x: 300, y: -120 },
      { x: -40, y: 900 },
    ];
    const { ctx, calls } = spyCanvas();
    drawLocks(ctx, bandits, 0);

    const points = calls.filter((call) => call.name === 'moveTo' || call.name === 'lineTo');
    // Each corner is one stroke of three points: along one side, the corner, along the next.
    expect(points.length).toBe(bandits.length * 4 * 3);
    bandits.forEach((bandit, index) => {
      const mine = points.slice(index * 12, index * 12 + 12);
      const offsets = mine.map((call) => [
        (call.args[0] ?? 0) - bandit.x,
        (call.args[1] ?? 0) - bandit.y,
      ]);
      // Every point is on the edge of one square centred on the bandit.
      const half = Math.max(...offsets.flat().map(Math.abs));
      for (const [dx = 0, dy = 0] of offsets) {
        expect(Math.max(Math.abs(dx), Math.abs(dy))).toBeCloseTo(half, 9);
      }
      expect(half).toBeGreaterThan(BANDIT_AIRFRAME.radius);
      // The middle point of each stroke is a corner of it, and all four corners are there.
      const corners = [1, 4, 7, 10].map((at) => offsets[at] ?? [0, 0]);
      const bearings = corners
        .map(([dx = 0, dy = 0]) => {
          expect(Math.abs(dx)).toBeCloseTo(half, 9);
          expect(Math.abs(dy)).toBeCloseTo(half, 9);
          return Math.round((Math.atan2(dy, dx) / TAU) * 8);
        })
        .sort((a, b) => a - b);
      expect(bearings).toEqual([-3, -1, 1, 3]);
    });
  });
});
