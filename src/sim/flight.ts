import { IDLE_THRUST, ONE_G } from './config';
import { approach, clamp, wrapAngle } from './math';
import type { Aircraft, Airframe, Controls } from './types';

/**
 * Best turn rate (rad/s) the airframe can hold at `speed`.
 *
 * Below corner speed the wing runs out of lift, so the limit grows with speed.
 * Above it the airframe's g limit takes over, so the limit falls with speed.
 * The two meet at corner speed, where the limit equals `maxTurnRate`.
 */
export function turnRateLimit(airframe: Airframe, speed: number): number {
  const liftLimit = (airframe.maxTurnRate / airframe.cornerSpeed) * speed;
  const gLimit = (airframe.maxTurnRate * airframe.cornerSpeed) / speed;
  return Math.min(liftLimit, gLimit);
}

/** Drag coefficient that makes drag equal full thrust at exactly `maxSpeed`. */
export function dragCoefficient(airframe: Airframe): number {
  return airframe.thrust / (airframe.maxSpeed * airframe.maxSpeed);
}

/** Load factor in g for display: 1 g in level flight, more while turning. */
export function gLoad(aircraft: Aircraft): number {
  return Math.hypot(1, (aircraft.speed * aircraft.turnRate) / ONE_G);
}

/** Non-finite inputs (NaN, Infinity) count as "stick centred" so they cannot poison the state. */
function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

/**
 * Advances one aircraft by `dt` seconds. Mutates `aircraft`.
 *
 * Order matters for the invariants the tests rely on: speed is updated first,
 * then the turn rate is limited at the new speed. So after every step
 * `stallSpeed <= speed <= maxSpeed` and `|turnRate| <= turnRateLimit(speed)`.
 */
export function stepFlight(
  aircraft: Aircraft,
  airframe: Airframe,
  controls: Controls,
  dt: number,
): void {
  const stick = clamp(finiteOr(controls.turn, 0), -1, 1);
  const lever = clamp(finiteOr(controls.throttle, aircraft.throttle), 0, 1);

  // Engine: output follows the lever with a short lag.
  aircraft.throttle = approach(aircraft.throttle, lever, airframe.spoolRate * dt);

  // Speed: thrust against parasitic drag (grows with speed squared) and
  // induced drag (grows with turn rate squared).
  const thrust = airframe.thrust * (IDLE_THRUST + (1 - IDLE_THRUST) * aircraft.throttle);
  const drag = dragCoefficient(airframe) * aircraft.speed * aircraft.speed;
  const induced = airframe.inducedDrag * aircraft.turnRate * aircraft.turnRate;
  aircraft.speed = clamp(
    aircraft.speed + (thrust - drag - induced) * dt,
    airframe.stallSpeed,
    airframe.maxSpeed,
  );

  // Turn: the rate builds towards what the stick asks for, within the limit.
  const limit = turnRateLimit(airframe, aircraft.speed);
  const wanted = stick * limit;
  aircraft.turnRate = clamp(
    approach(aircraft.turnRate, wanted, airframe.rollRate * dt),
    -limit,
    limit,
  );
  aircraft.heading = wrapAngle(aircraft.heading + aircraft.turnRate * dt);

  aircraft.x += Math.cos(aircraft.heading) * aircraft.speed * dt;
  aircraft.y += Math.sin(aircraft.heading) * aircraft.speed * dt;
}
