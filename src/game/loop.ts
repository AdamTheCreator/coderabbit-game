import { DT } from '../sim/config';

/**
 * Longest stretch of real time one frame may account for. After a longer gap
 * (a hidden tab, a debugger pause) the game picks up where it was instead of
 * racing to catch up.
 */
export const MAX_FRAME_SECONDS = 0.1;

export interface Accumulator {
  /** Feeds in real elapsed time; returns how many fixed steps are now due. */
  advance(frameSeconds: number): number;
  /** How far into the next step we are, from 0 (just stepped) to almost 1. */
  alpha(): number;
}

/**
 * Turns uneven frame times into a whole number of fixed simulation steps.
 * This is what keeps the simulation independent of the display's refresh rate.
 */
export function createAccumulator(
  stepSeconds: number = DT,
  maxFrameSeconds: number = MAX_FRAME_SECONDS,
): Accumulator {
  let stored = 0;
  return {
    advance(frameSeconds) {
      // Also false for NaN, so a bad timestamp cannot poison the store.
      if (!(frameSeconds > 0)) return 0;
      stored += Math.min(frameSeconds, maxFrameSeconds);
      const steps = Math.floor(stored / stepSeconds);
      stored = Math.max(0, stored - steps * stepSeconds);
      return steps;
    },
    alpha() {
      return stored / stepSeconds;
    },
  };
}

export interface LoopHandlers {
  /** Runs once per fixed simulation step. */
  update(): void;
  /**
   * Runs once per displayed frame.
   * @param alpha how far into the next step the frame is, from 0 to 1
   * @param frameSeconds real time since the previous frame
   */
  render(alpha: number, frameSeconds: number): void;
}

export interface Loop {
  start(): void;
  stop(): void;
}

/** Drives `handlers` from requestAnimationFrame. `timeScale` fast-forwards the simulation. */
export function createLoop(handlers: LoopHandlers, timeScale = 1): Loop {
  const accumulator = createAccumulator();
  let frameId: number | null = null;
  let lastTime: number | null = null;

  const frame = (now: number): void => {
    const frameSeconds = lastTime === null ? 0 : (now - lastTime) / 1000;
    lastTime = now;

    const steps = accumulator.advance(frameSeconds) * timeScale;
    for (let i = 0; i < steps; i++) {
      handlers.update();
    }
    handlers.render(accumulator.alpha(), Math.min(Math.max(frameSeconds, 0), MAX_FRAME_SECONDS));

    frameId = requestAnimationFrame(frame);
  };

  return {
    start() {
      if (frameId !== null) return;
      lastTime = null;
      frameId = requestAnimationFrame(frame);
    },
    stop() {
      if (frameId === null) return;
      cancelAnimationFrame(frameId);
      frameId = null;
    },
  };
}
