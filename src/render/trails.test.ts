import { describe, expect, it } from 'vitest';
import type { Trail, TrailStyle } from './trails';
import { createTrail, createTrailSet } from './trails';

const STYLE: TrailStyle = {
  lifeTicks: 40,
  color: '#ffffff',
  opacity: 0.5,
  startWidth: 1,
  endWidth: 3,
};

interface Stroke {
  from: { x: number; y: number };
  to: { x: number; y: number };
  alpha: number;
  width: number;
}

/**
 * Stands in for a canvas. It records every line that is stroked, with the
 * opacity and width in force at that moment, which is all a trail draws.
 */
function recordingCanvas(): { ctx: CanvasRenderingContext2D; strokes: Stroke[] } {
  const strokes: Stroke[] = [];
  let path: { x: number; y: number }[] = [];
  const canvas = {
    strokeStyle: '',
    lineCap: 'butt',
    globalAlpha: 1,
    lineWidth: 1,
    beginPath() {
      path = [];
    },
    moveTo(x: number, y: number) {
      path.push({ x, y });
    },
    lineTo(x: number, y: number) {
      path.push({ x, y });
    },
    stroke() {
      const [from, to] = path;
      if (from && to) {
        strokes.push({ from, to, alpha: canvas.globalAlpha, width: canvas.lineWidth });
      }
    },
  };
  return { ctx: canvas as unknown as CanvasRenderingContext2D, strokes };
}

/** What `trail` draws at `tick`. */
function drawn(trail: Trail, tick: number): Stroke[] {
  const { ctx, strokes } = recordingCanvas();
  trail.draw(ctx, tick);
  return strokes;
}

/** Flies an emitter along the x axis, 5 u a tick, drawn half a tick ahead of where it is. */
function lay(trail: Trail, fromTick: number, toTick: number, on = true): void {
  for (let tick = fromTick; tick <= toTick; tick++) {
    trail.update(tick * 5, 0, tick * 5 + 2.5, 0, tick, on);
  }
}

describe('createTrail', () => {
  it('draws nothing until some trail has been laid', () => {
    expect(drawn(createTrail(STYLE), 10)).toEqual([]);
  });

  it('joins the points in order, and the newest to where the emitter is drawn', () => {
    const trail = createTrail(STYLE);
    lay(trail, 1, 3);

    const strokes = drawn(trail, 3);
    expect(strokes.map(({ from, to }) => [from.x, to.x])).toEqual([
      [5, 10],
      [10, 15],
      [15, 17.5],
    ]);
    // The join to the emitter is brand new: full opacity, starting width.
    expect(strokes[2]?.alpha).toBe(STYLE.opacity);
    expect(strokes[2]?.width).toBe(STYLE.startWidth);
  });

  it('draws older parts fainter and wider', () => {
    const trail = createTrail(STYLE);
    lay(trail, 1, 20);

    const strokes = drawn(trail, 20);
    expect(strokes.length).toBe(20);
    for (let i = 1; i < strokes.length; i++) {
      const older = strokes[i - 1];
      const newer = strokes[i];
      expect(older?.alpha).toBeLessThanOrEqual(newer?.alpha ?? 0);
      expect(older?.width).toBeGreaterThanOrEqual(newer?.width ?? Number.POSITIVE_INFINITY);
    }
    expect(strokes[0]?.alpha).toBeLessThan(STYLE.opacity);
  });

  it('fades out completely once it is no longer updated', () => {
    // An aircraft that is destroyed stops updating its trails, but they are still drawn.
    const trail = createTrail(STYLE);
    lay(trail, 1, 5);
    expect(drawn(trail, 5).at(-1)).toMatchObject({ to: { x: 27.5, y: 0 }, alpha: STYLE.opacity });

    // Half a lifetime later everything left is at most half as strong, the join included.
    const halfway = drawn(trail, 5 + STYLE.lifeTicks / 2);
    expect(halfway.length).toBeGreaterThan(0);
    expect(halfway.at(-1)).toMatchObject({ to: { x: 27.5, y: 0 } });
    for (const stroke of halfway) {
      expect(stroke.alpha).toBeLessThanOrEqual(STYLE.opacity / 2);
    }

    // A whole lifetime later nothing is left.
    expect(drawn(trail, 5 + STYLE.lifeTicks)).toEqual([]);
    expect(drawn(trail, 5 + STYLE.lifeTicks * 10)).toEqual([]);
  });

  it('leaves a gap while it is switched off', () => {
    const trail = createTrail(STYLE);
    lay(trail, 1, 3);
    lay(trail, 4, 5, false);
    // Switched off, the old trail is still there but nothing joins it to the emitter.
    expect(drawn(trail, 5).map(({ from, to }) => [from.x, to.x])).toEqual([
      [5, 10],
      [10, 15],
    ]);

    lay(trail, 6, 7);
    expect(drawn(trail, 7).map(({ from, to }) => [from.x, to.x])).toEqual([
      [5, 10],
      [10, 15],
      [30, 35],
      [35, 37.5],
    ]);
  });

  it('does not draw a line across a jump', () => {
    const trail = createTrail(STYLE);
    lay(trail, 1, 2);
    // Further in one tick than anything can fly: the emitter was moved, it did not fly there.
    trail.update(1000, 0, 1002.5, 0, 3, true);
    trail.update(1005, 0, 1007.5, 0, 4, true);

    expect(drawn(trail, 4).map(({ from, to }) => [from.x, to.x])).toEqual([
      [5, 10],
      [1000, 1005],
      [1005, 1007.5],
    ]);
  });

  it('forgets points that have outlived the trail', () => {
    const trail = createTrail(STYLE);
    lay(trail, 1, 500);
    const strokes = drawn(trail, 500);
    expect(strokes.length).toBeLessThanOrEqual(STYLE.lifeTicks + 1);
    expect(strokes[0]?.from.x).toBeGreaterThanOrEqual((500 - STYLE.lifeTicks) * 5);
  });

  it('starts afresh when time goes backwards, as it does when a new flight begins', () => {
    const trail = createTrail(STYLE);
    lay(trail, 100, 110);
    lay(trail, 1, 2);
    expect(drawn(trail, 2).map(({ from, to }) => [from.x, to.x])).toEqual([
      [5, 10],
      [10, 12.5],
    ]);
  });

  it('has nothing left to draw after it is cleared', () => {
    const trail = createTrail(STYLE);
    lay(trail, 1, 5);
    trail.clear();
    expect(drawn(trail, 5)).toEqual([]);
  });
});

describe('createTrailSet', () => {
  /** Stands in for a trail: all it does is note the ticks it was drawn on. */
  function marker() {
    const drawnAt: number[] = [];
    return {
      drawnAt,
      draw(_ctx: CanvasRenderingContext2D, tick: number) {
        drawnAt.push(tick);
      },
    };
  }
  const LINGER = 10;

  it('gives each id a trail of its own, and the same one every time', () => {
    const set = createTrailSet(marker, LINGER);
    const seven = set.of(7, 1);
    const eight = set.of(8, 1);
    expect(eight).not.toBe(seven);
    expect(set.of(7, 2)).toBe(seven);
    expect(set.of(8, 3)).toBe(eight);
  });

  it('draws every trail it holds', () => {
    const { ctx } = recordingCanvas();
    const set = createTrailSet(marker, LINGER);
    const trails = [set.of(1, 5), set.of(2, 5), set.of(3, 5)];
    set.draw(ctx, 5);
    expect(trails.map((trail) => trail.drawnAt)).toEqual([[5], [5], [5]]);
  });

  it('keeps a trail for a while after its owner has gone, then forgets it', () => {
    const { ctx } = recordingCanvas();
    const set = createTrailSet(marker, LINGER);
    const gone = set.of(1, 100);
    const stays = set.of(2, 100);
    for (let tick = 101; tick <= 100 + LINGER + 5; tick++) {
      // Only the second is still asked for.
      set.of(2, tick);
      set.draw(ctx, tick);
    }

    // The first was drawn for as long as it lingered and not once more.
    expect(gone.drawnAt.at(-1)).toBe(100 + LINGER);
    expect(gone.drawnAt.length).toBe(LINGER);
    expect(stays.drawnAt.at(-1)).toBe(100 + LINGER + 5);
    // The id starts afresh if it comes back.
    expect(set.of(1, 200)).not.toBe(gone);
    expect(set.of(2, 200)).toBe(stays);
  });

  it('forgets a trail last seen later than now, as all are when a new flight begins', () => {
    const { ctx } = recordingCanvas();
    const set = createTrailSet(marker, LINGER);
    const old = set.of(1, 500);
    set.draw(ctx, 3);
    expect(old.drawnAt).toEqual([]);
    expect(set.of(1, 3)).not.toBe(old);
  });

  it('holds nothing after it is cleared', () => {
    const { ctx } = recordingCanvas();
    const set = createTrailSet(marker, LINGER);
    const trail = set.of(1, 5);
    set.clear();
    set.draw(ctx, 5);
    expect(trail.drawnAt).toEqual([]);
    expect(set.of(1, 5)).not.toBe(trail);
  });
});
