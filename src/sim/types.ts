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
  /** True while the trigger is held. */
  fire: boolean;
}

/** The part of the controls that flies the aircraft. */
export type FlightControls = Pick<Controls, 'turn' | 'throttle'>;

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

/** Fixed numbers for one type of cannon. */
export interface Gun {
  /** Simulation ticks between rounds. */
  readonly intervalTicks: number;
  /** Speed of a round (u/s). */
  readonly speed: number;
  /** Ticks a round flies before it expires. */
  readonly lifeTicks: number;
  /** Largest aiming error of a round, either side of the nose (rad). */
  readonly spread: number;
  /** How far ahead of the aircraft's centre a round appears (u). */
  readonly muzzleOffset: number;
  /**
   * Where each barrel sits, as a distance to the right of the nose (u).
   * Every shot sends one round from each barrel.
   */
  readonly barrels: readonly number[];
}

export type Team = 'player' | 'bandit';

/** A place in the world (u). */
export interface Point {
  readonly x: number;
  readonly y: number;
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
  /** Hull points left. At zero the aircraft is destroyed. */
  hp: number;
  /** Ticks until the cannon can fire again. */
  gunCooldown: number;
}

/**
 * Something a pickup lends the player's jet for a while.
 * - twin: a second cannon, so every shot is two rounds
 * - agility: a tighter, quicker turn
 */
export type BoostKind = 'twin' | 'agility';

/** The player's jet: an aircraft, plus what pickups have added to it. */
export interface PlayerJet extends Aircraft {
  /** Hull points the jet can hold. Armour raises it. */
  maxHp: number;
  /** Shield points left. Damage comes off the shield before it reaches the hull. */
  shield: number;
  /** Ticks left of each boost. Zero when the jet does not have it. */
  boosts: Record<BoostKind, number>;
}

/**
 * What a bandit is trying to do.
 * - attack: turn to bring the guns onto the player
 * - extend: fly away to open the range, then come back for another pass
 */
export type BanditMode = 'attack' | 'extend';

export interface Bandit extends Aircraft {
  /** Unique within a world. Lets the renderer follow one bandit between steps. */
  id: number;
  mode: BanditMode;
  /** Ticks left before an extending bandit turns back in. */
  modeTicks: number;
  /** Rounds left in the current burst. */
  burstRounds: number;
  /** Ticks until the bandit may fire again after finishing a burst. */
  burstPause: number;
}

/** A cannon round in flight. */
export interface Bullet {
  x: number;
  y: number;
  /** Velocity (u/s). */
  vx: number;
  vy: number;
  /** Ticks left before the round expires. */
  ticksLeft: number;
  /** Who fired it. A round can only hit the other team. */
  team: Team;
}

/**
 * What a pickup does for the player.
 * - repair: gives back some hull
 * - armour: raises the number of hull points the jet can hold
 * - shield: takes the next few points of damage in place of the hull
 * - twin, agility: start that boost
 */
export type PickupKind = 'repair' | 'armour' | 'shield' | BoostKind;

/** Something a destroyed bandit left behind. It floats where it fell until collected or sunk. */
export interface Pickup {
  /** Unique within a world. Lets the renderer follow one pickup between steps. */
  id: number;
  x: number;
  y: number;
  kind: PickupKind;
  /** Ticks left before it sinks. */
  ticksLeft: number;
}

/**
 * Something that happened during a step, for the renderer, the HUD and (one
 * day) sound. Events carry everything needed to show them; they are not
 * stored in the world.
 *
 * `hit` on the player means the hull was damaged. A blow the shield took
 * whole is a `shield-hit` and nothing else.
 */
export type SimEvent =
  | { type: 'shot'; team: Team; x: number; y: number; heading: number }
  | { type: 'hit'; team: Team; x: number; y: number }
  | { type: 'shield-hit'; x: number; y: number }
  | { type: 'destroyed'; team: Team; x: number; y: number; heading: number }
  | { type: 'pickup-dropped'; kind: PickupKind; x: number; y: number }
  | { type: 'pickup-taken'; kind: PickupKind; x: number; y: number }
  | { type: 'wave-started'; wave: number; bandits: number }
  | { type: 'wave-cleared'; wave: number };

/**
 * The complete simulation state. Plain data only: no classes, functions, Maps
 * or Sets, so a world can be copied, serialised and compared.
 */
export interface World {
  /** Number of completed simulation steps. Simulated time is tick * DT. */
  tick: number;
  rng: Rng;
  player: PlayerJet;
  bandits: Bandit[];
  bullets: Bullet[];
  pickups: Pickup[];
  /** Id the next bandit or pickup will get. */
  nextId: number;
  /** Number of the current wave. 0 until the first wave arrives. */
  wave: number;
  /** Ticks until the next wave arrives. Counts down only while the sky is clear. */
  waveTicks: number;
  score: number;
  kills: number;
}
