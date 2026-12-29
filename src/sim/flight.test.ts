import { describe, expect, it } from 'vitest';
import { DT, PLAYER_AIRFRAME } from './config';
import { dragCoefficient, gLoad, stepFlight, turnRateLimit } from './flight';
import { createRng, nextFloat, nextRange } from './rng';
import type { Aircraft, Controls } from './types';

const airframe = PLAYER_AIRFRAME;

function makeAircraft(overrides: Partial<Aircraft> = {}): Aircraft {
  return {
    x: 0,
    y: 0,
    heading: 0,
    speed: airframe.cornerSpeed,
    turnRate: 0,
    throttle: 1,
    ...overrides,
  };
}

function fly(aircraft: Aircraft, controls: Controls, seconds: number): void {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    stepFlight(aircraft, airframe, controls, DT);
  }
}

describe('turnRateLimit', () => {
  it('is best at corner speed', () => {
    const best = turnRateLimit(airframe, airframe.cornerSpeed);
    expect(best).toBeCloseTo(airframe.maxTurnRate, 12);
    for (let speed = airframe.stallSpeed; speed <= airframe.maxSpeed; speed += 5) {
      expect(turnRateLimit(airframe, speed)).toBeLessThanOrEqual(best + 1e-12);
    }
  });

  it('grows with speed below corner speed and falls above it', () => {
    expect(turnRateLimit(airframe, 150)).toBeLessThan(turnRateLimit(airframe, 200));
    expect(turnRateLimit(airframe, 300)).toBeGreaterThan(turnRateLimit(airframe, 400));
  });

  it('never asks for more sideways acceleration than at corner speed', () => {
    const gLimit = airframe.maxTurnRate * airframe.cornerSpeed;
    for (let speed = airframe.stallSpeed; speed <= airframe.maxSpeed; speed += 5) {
      expect(speed * turnRateLimit(airframe, speed)).toBeLessThanOrEqual(gLimit + 1e-9);
    }
  });
});

describe('gLoad', () => {
  it('reads 1 g in level flight', () => {
    expect(gLoad(makeAircraft())).toBe(1);
  });

  it('reads 9 g in the hardest turn', () => {
    const turning = makeAircraft({ turnRate: airframe.maxTurnRate });
    expect(gLoad(turning)).toBeCloseTo(9, 1);
  });

  it('reads the same turning left or right', () => {
    expect(gLoad(makeAircraft({ turnRate: -1.5 }))).toBe(gLoad(makeAircraft({ turnRate: 1.5 })));
  });
});

describe('stepFlight', () => {
  it('reaches top speed in level flight at full throttle', () => {
    const aircraft = makeAircraft({ speed: 200 });
    fly(aircraft, { turn: 0, throttle: 1 }, 60);
    expect(aircraft.speed).toBeGreaterThan(airframe.maxSpeed - 1);
    expect(aircraft.speed).toBeLessThanOrEqual(airframe.maxSpeed);
  });

  it('settles a little above stall at idle', () => {
    const aircraft = makeAircraft({ speed: 400 });
    fly(aircraft, { turn: 0, throttle: 0 }, 120);
    expect(aircraft.throttle).toBe(0);
    expect(aircraft.speed).toBeGreaterThan(airframe.stallSpeed);
    expect(aircraft.speed).toBeLessThan(airframe.stallSpeed + 20);
  });

  it('loses speed in a hard turn and settles below corner speed', () => {
    const aircraft = makeAircraft({ speed: 400 });
    fly(aircraft, { turn: 1, throttle: 1 }, 30);
    expect(aircraft.speed).toBeGreaterThan(230);
    expect(aircraft.speed).toBeLessThan(airframe.cornerSpeed);
  });

  it('turns right for positive stick and left for negative', () => {
    const right = makeAircraft();
    fly(right, { turn: 1, throttle: 1 }, 0.5);
    expect(right.turnRate).toBeGreaterThan(0);
    expect(right.heading).toBeGreaterThan(0);

    const left = makeAircraft();
    fly(left, { turn: -1, throttle: 1 }, 0.5);
    expect(left.turnRate).toBeLessThan(0);
    expect(left.heading).toBeLessThan(0);
  });

  it('is mirror-symmetric: left and right turns trace mirrored paths', () => {
    const right = makeAircraft();
    const left = makeAircraft();
    fly(right, { turn: 0.8, throttle: 0.6 }, 3);
    fly(left, { turn: -0.8, throttle: 0.6 }, 3);
    expect(left.x).toBeCloseTo(right.x, 9);
    expect(left.y).toBeCloseTo(-right.y, 9);
    expect(left.speed).toBeCloseTo(right.speed, 9);
    expect(left.heading).toBeCloseTo(-right.heading, 9);
  });

  it('builds turn rate gradually instead of snapping to it', () => {
    const aircraft = makeAircraft();
    stepFlight(aircraft, airframe, { turn: 1, throttle: 1 }, DT);
    expect(aircraft.turnRate).toBeCloseTo(airframe.rollRate * DT, 12);
    expect(aircraft.turnRate).toBeLessThan(turnRateLimit(airframe, aircraft.speed));
  });

  it('moves along its heading', () => {
    const aircraft = makeAircraft({ heading: Math.PI / 2, speed: 300, throttle: 0.5 });
    stepFlight(aircraft, airframe, { turn: 0, throttle: 0.5 }, DT);
    expect(aircraft.x).toBeCloseTo(0, 9);
    expect(aircraft.y).toBeCloseTo(aircraft.speed * DT, 9);
  });

  it('follows the throttle lever with a lag, never past it', () => {
    const aircraft = makeAircraft({ throttle: 0 });
    stepFlight(aircraft, airframe, { turn: 0, throttle: 1 }, DT);
    expect(aircraft.throttle).toBeCloseTo(airframe.spoolRate * DT, 12);
    fly(aircraft, { turn: 0, throttle: 1 }, 2);
    expect(aircraft.throttle).toBe(1);
  });

  it('treats out-of-range controls as full deflection', () => {
    const wild = makeAircraft();
    const full = makeAircraft();
    fly(wild, { turn: 50, throttle: 9 }, 2);
    fly(full, { turn: 1, throttle: 1 }, 2);
    expect(wild).toEqual(full);
  });

  it('ignores controls that are not finite numbers', () => {
    const aircraft = makeAircraft({ throttle: 0.4 });
    const calm = makeAircraft({ throttle: 0.4 });
    fly(aircraft, { turn: Number.NaN, throttle: Number.POSITIVE_INFINITY }, 1);
    fly(calm, { turn: 0, throttle: 0.4 }, 1);
    expect(aircraft).toEqual(calm);
  });

  it('never leaves the flight envelope, whatever the pilot does', () => {
    const rng = createRng(20260101);
    const aircraft = makeAircraft();
    let controls: Controls = { turn: 0, throttle: 1 };
    for (let tick = 0; tick < 30000; tick++) {
      // Change the inputs at random moments, including wild out-of-range values.
      if (nextFloat(rng) < 0.03) {
        controls = { turn: nextRange(rng, -1.5, 1.5), throttle: nextRange(rng, -0.5, 1.5) };
      }
      stepFlight(aircraft, airframe, controls, DT);

      expect(aircraft.speed).toBeGreaterThanOrEqual(airframe.stallSpeed);
      expect(aircraft.speed).toBeLessThanOrEqual(airframe.maxSpeed);
      expect(Math.abs(aircraft.turnRate)).toBeLessThanOrEqual(
        turnRateLimit(airframe, aircraft.speed),
      );
      expect(aircraft.throttle).toBeGreaterThanOrEqual(0);
      expect(aircraft.throttle).toBeLessThanOrEqual(1);
      expect(aircraft.heading).toBeGreaterThan(-Math.PI);
      expect(aircraft.heading).toBeLessThanOrEqual(Math.PI);
      expect(Number.isFinite(aircraft.x) && Number.isFinite(aircraft.y)).toBe(true);
    }
  });
});

describe('dragCoefficient', () => {
  it('balances full thrust at top speed', () => {
    const drag = dragCoefficient(airframe) * airframe.maxSpeed * airframe.maxSpeed;
    expect(drag).toBeCloseTo(airframe.thrust, 9);
  });
});
