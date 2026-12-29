import type { Rng } from './rng';

/**
 * Pilot inputs for one simulation step. This is the only way anything outside
 * src/sim can influence the world.
 */
export interface Controls {
  /** Stick position: -1 is full left, +1 is full right. */
  turn: number;
  /** Throttle lever position: 0 is idle, 1 is full power. */
  throttle: number;
}

/** Fixed performance numbers for one type of aircraft. Distances are world units (u). */
export interface Airframe {
  /** Slowest speed the aircraft can fly (u/s). */
  readonly stallSpeed: number;
  /** Speed at which the turn rate is best (u/s). */
  readonly cornerSpeed: number;
  /** Top speed in level flight at full throttle (u/s). */
  readonly maxSpeed: number;
  /** Best turn rate, reached at corner speed (rad/s). */
  readonly maxTurnRate: number;
  /** Acceleration at full throttle (u/s^2). */
  readonly thrust: number;
  /** Deceleration caused by turning, per (rad/s)^2 of turn rate (u/s^2). */
  readonly inducedDrag: number;
  /** How quickly the turn rate builds up or relaxes (rad/s^2). */
  readonly rollRate: number;
  /** How quickly the engine follows the throttle lever (throttle units per second). */
  readonly spoolRate: number;
  /** Collision radius (u). */
  readonly radius: number;
}

export interface Aircraft {
  x: number;
  y: number;
  /**
   * Direction of flight in radians. 0 points along +x (east on screen).
   * Positive is clockwise on screen, because +y points down.
   */
  heading: number;
  /** Speed along the heading (u/s). */
  speed: number;
  /** Current turn rate (rad/s). Positive turns right. */
  turnRate: number;
  /** Engine output from 0 to 1. Follows the throttle lever with a short lag. */
  throttle: number;
}

/**
 * The complete simulation state. Plain data only: no classes, functions, Maps
 * or Sets, so a world can be copied, serialised and compared.
 */
export interface World {
  /** Number of completed simulation steps. Simulated time is tick * DT. */
  tick: number;
  rng: Rng;
  player: Aircraft;
}
