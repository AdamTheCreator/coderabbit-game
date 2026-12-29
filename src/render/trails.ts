interface TrailPoint {
  x: number;
  y: number;
  /** Simulation tick the point was laid down on. */
  tick: number;
  /** False for the first point after a gap, so it is not joined to the one before. */
  joined: boolean;
}

export interface TrailStyle {
  /** How long a point stays visible, in simulation ticks. */
  lifeTicks: number;
  color: string;
  /** Opacity of the newest part of the trail, from 0 to 1. */
  opacity: number;
  /** Line width when new and when about to fade out, in world units. */
  startWidth: number;
  endWidth: number;
}

/**
 * A fading line left behind a moving point, such as wingtip vapour or engine
 * exhaust. Age is counted in simulation ticks, so trails freeze when the game
 * is paused.
 */
export interface Trail {
  /**
   * Call once per frame.
   * @param x,y   where the emitter is at the current tick
   * @param liveX,liveY where it is drawn this frame (slightly ahead, between ticks)
   * @param tick  the current simulation tick
   * @param on    false to stop laying trail (the old trail keeps fading)
   */
  update(x: number, y: number, liveX: number, liveY: number, tick: number, on: boolean): void;
  draw(ctx: CanvasRenderingContext2D, tick: number): void;
  clear(): void;
}

/**
 * No aircraft covers this much ground in one tick (u). Two trail points
 * further apart than this, per tick between them, are not joined.
 */
const MAX_FLIGHT_PER_TICK = 20;

export function createTrail(style: TrailStyle): Trail {
  let points: TrailPoint[] = [];
  let lastTick = -1;
  let wasOn = false;
  let live: { x: number; y: number } | null = null;

  return {
    update(x, y, liveX, liveY, tick, on) {
      if (tick < lastTick) {
        // Time went backwards: a new world started. Old points no longer mean anything.
        points = [];
        wasOn = false;
      }
      if (tick !== lastTick) {
        lastTick = tick;
        if (on) {
          // A bandit the player has outrun is brought back in somewhere else.
          // That is a jump, not flight: start a new line instead of drawing
          // one straight across the sky.
          const last = points[points.length - 1];
          const jumped =
            last !== undefined &&
            Math.hypot(x - last.x, y - last.y) > MAX_FLIGHT_PER_TICK * (tick - last.tick);
          points.push({ x, y, tick, joined: wasOn && !jumped });
        }
        wasOn = on;
        const oldest = tick - style.lifeTicks;
        if (points.length > 0 && (points[0]?.tick ?? tick) < oldest) {
          points = points.filter((point) => point.tick >= oldest);
        }
      }
      live = on ? { x: liveX, y: liveY } : null;
    },

    draw(ctx, tick) {
      if (points.length === 0) return;
      ctx.strokeStyle = style.color;
      ctx.lineCap = 'round';

      let previous: TrailPoint | undefined;
      for (const point of points) {
        if (previous && point.joined) {
          strokeSegment(ctx, previous.x, previous.y, point.x, point.y, tick - point.tick);
        }
        previous = point;
      }
      // Join the newest point to where the emitter was last drawn. While the
      // trail is being laid that point is from this tick, so the join is
      // brand new. Once the updates stop, it ages and fades with the rest.
      if (previous && live) {
        strokeSegment(ctx, previous.x, previous.y, live.x, live.y, tick - previous.tick);
      }
      ctx.globalAlpha = 1;
    },

    clear() {
      points = [];
      lastTick = -1;
      wasOn = false;
      live = null;
    },
  };

  function strokeSegment(
    ctx: CanvasRenderingContext2D,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    ageTicks: number,
  ): void {
    const age = Math.min(Math.max(ageTicks / style.lifeTicks, 0), 1);
    const alpha = style.opacity * (1 - age);
    if (alpha <= 0.004) return;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = style.startWidth + (style.endWidth - style.startWidth) * age;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
}

/** Anything that draws itself the way a trail does. */
interface Fading {
  draw(ctx: CanvasRenderingContext2D, tick: number): void;
}

/**
 * The trails of things that come and go, such as bandits and missiles, by
 * their ids. A trail is kept for a while after the thing that left it has
 * gone, so that it can fade out.
 */
export interface TrailSet<T extends Fading> {
  /** The trail of the thing with this id: a new one the first time it is asked for. */
  of(id: number, tick: number): T;
  /** Draws every trail, and forgets those whose owner has been gone long enough. */
  draw(ctx: CanvasRenderingContext2D, tick: number): void;
  clear(): void;
}

/**
 * @param make makes the trail for a newcomer
 * @param lingerTicks how long a trail is kept after its owner was last asked for
 */
export function createTrailSet<T extends Fading>(make: () => T, lingerTicks: number): TrailSet<T> {
  const records = new Map<number, { trail: T; seenTick: number }>();
  return {
    of(id, tick) {
      let record = records.get(id);
      if (!record) {
        record = { trail: make(), seenTick: tick };
        records.set(id, record);
      }
      record.seenTick = tick;
      return record.trail;
    },
    draw(ctx, tick) {
      for (const [id, record] of records) {
        // Last seen too long ago, or later than now: that one is from a world that has ended.
        if (tick - record.seenTick > lingerTicks || tick < record.seenTick) {
          records.delete(id);
        } else {
          record.trail.draw(ctx, tick);
        }
      }
    },
    clear() {
      records.clear();
    },
  };
}

/** A point on something that flies: where it is at the current tick, and where it is drawn this frame. */
export interface Emitter {
  x: number;
  y: number;
  liveX: number;
  liveY: number;
}

const VAPOUR: TrailStyle = {
  lifeTicks: 42,
  color: '#ffffff',
  opacity: 0.5,
  startWidth: 1.2,
  endWidth: 3.6,
};

const EXHAUST: TrailStyle = {
  lifeTicks: 54,
  color: '#e8eef2',
  opacity: 0.17,
  startWidth: 2.2,
  endWidth: 8,
};

/** The three trails one jet leaves: vapour off each wingtip in hard turns, and engine exhaust. */
export interface AircraftTrails {
  update(
    leftTip: Emitter,
    rightTip: Emitter,
    nozzle: Emitter,
    tick: number,
    vapourOn: boolean,
  ): void;
  draw(ctx: CanvasRenderingContext2D, tick: number): void;
  clear(): void;
}

export function createAircraftTrails(): AircraftTrails {
  const left = createTrail(VAPOUR);
  const right = createTrail(VAPOUR);
  const exhaust = createTrail(EXHAUST);
  return {
    update(leftTip, rightTip, nozzle, tick, vapourOn) {
      left.update(leftTip.x, leftTip.y, leftTip.liveX, leftTip.liveY, tick, vapourOn);
      right.update(rightTip.x, rightTip.y, rightTip.liveX, rightTip.liveY, tick, vapourOn);
      exhaust.update(nozzle.x, nozzle.y, nozzle.liveX, nozzle.liveY, tick, true);
    },
    draw(ctx, tick) {
      exhaust.draw(ctx, tick);
      left.draw(ctx, tick);
      right.draw(ctx, tick);
    },
    clear() {
      left.clear();
      right.clear();
      exhaust.clear();
    },
  };
}
