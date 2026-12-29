import { describe, expect, it } from 'vitest';
import { MAX_FRAME_SECONDS, createAccumulator } from './loop';

const STEP = 1 / 60;

describe('createAccumulator', () => {
  it('runs one step per frame on a 60 Hz display', () => {
    const accumulator = createAccumulator(STEP);
    let steps = 0;
    for (let frame = 0; frame < 600; frame++) {
      steps += accumulator.advance(1 / 60);
    }
    // Rounding may leave the last step waiting in the store.
    expect(steps).toBeGreaterThanOrEqual(599);
    expect(steps).toBeLessThanOrEqual(600);
  });

  it('runs the same number of steps per second on any display', () => {
    for (const hz of [30, 50, 75, 120, 144, 240]) {
      const accumulator = createAccumulator(STEP);
      let steps = 0;
      for (let frame = 0; frame < hz * 10; frame++) {
        steps += accumulator.advance(1 / hz);
      }
      // Ten seconds of real time is 600 steps, give or take one for rounding.
      expect(Math.abs(steps - 600)).toBeLessThanOrEqual(1);
    }
  });

  it('carries leftover time into the next frame', () => {
    const accumulator = createAccumulator(STEP);
    expect(accumulator.advance(STEP * 0.6)).toBe(0);
    expect(accumulator.alpha()).toBeCloseTo(0.6, 9);
    expect(accumulator.advance(STEP * 0.6)).toBe(1);
    expect(accumulator.alpha()).toBeCloseTo(0.2, 9);
  });

  it('keeps alpha inside [0, 1)', () => {
    const accumulator = createAccumulator(STEP);
    for (let frame = 0; frame < 5000; frame++) {
      accumulator.advance(0.001 + (frame % 37) * 0.0007);
      expect(accumulator.alpha()).toBeGreaterThanOrEqual(0);
      expect(accumulator.alpha()).toBeLessThan(1);
    }
  });

  it('drops the backlog after a long pause instead of racing to catch up', () => {
    const accumulator = createAccumulator(STEP);
    const steps = accumulator.advance(30);
    expect(steps).toBeLessThanOrEqual(Math.ceil(MAX_FRAME_SECONDS / STEP));
  });

  it('ignores zero, negative and invalid frame times', () => {
    const accumulator = createAccumulator(STEP);
    expect(accumulator.advance(0)).toBe(0);
    expect(accumulator.advance(-1)).toBe(0);
    expect(accumulator.advance(Number.NaN)).toBe(0);
    expect(accumulator.alpha()).toBe(0);
  });
});
