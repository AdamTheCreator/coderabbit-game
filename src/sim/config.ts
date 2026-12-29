import type { Airframe } from './types';

/** Simulation steps per second. The simulation only ever advances by exactly DT. */
export const TICK_RATE = 60;
/** Length of one simulation step in seconds. */
export const DT = 1 / TICK_RATE;

/** Share of full thrust the engine still produces at idle. */
export const IDLE_THRUST = 0.1;
/** Throttle a fresh aircraft starts with. */
export const CRUISE_THROTTLE = 0.7;
/**
 * Sideways acceleration (u/s^2) that reads as one extra g on the HUD.
 * Chosen so the player's hardest turn (676 u/s^2) shows 9.0 g.
 */
export const ONE_G = 75.58;

/**
 * The player's jet.
 *
 * Turn rate is limited by lift below corner speed and by structural g above
 * it, so the best turn is at exactly 260 u/s. Turning costs speed: held at
 * full stick and full throttle the jet settles near 244 u/s.
 */
export const PLAYER_AIRFRAME: Airframe = {
  stallSpeed: 120,
  cornerSpeed: 260,
  maxSpeed: 420,
  maxTurnRate: 2.6,
  thrust: 160,
  inducedDrag: 17.75,
  rollRate: 9,
  spoolRate: 1.5,
  radius: 16,
};
