import { DT, IDLE_THRUST, ONE_G, TURN_LOOK_AHEAD_TICKS } from './config';
import type { ClosestApproach } from './math';
import { approach, clamp, closestApproach, wrapAngle } from './math';
import type { Aircraft, Airframe, FlightControls } from './types';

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
  controls: FlightControls,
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

/**
 * Closest approach of `other` to `self`, if `self` flies straight and `other`
 * covers the next `seconds` along the chord of its current turn.
 */
function approachAlongChord(self: Aircraft, other: Aircraft, seconds: number): ClosestApproach {
  // Over a turn of angle A, an aircraft ends up displaced along its heading
  // plus A/2, by sin(A/2) / (A/2) of the distance it flew.
  const swing = clamp((other.turnRate * seconds) / 2, -Math.PI / 2, Math.PI / 2);
  const shrink = swing === 0 ? 1 : Math.sin(swing) / swing;
  const heading = other.heading + swing;
  const speed = other.speed * shrink;
  return closestApproach(
    other.x - self.x,
    other.y - self.y,
    Math.cos(heading) * speed - Math.cos(self.heading) * self.speed,
    Math.sin(heading) * speed - Math.sin(self.heading) * self.speed,
  );
}

/**
 * Where `other` is relative to `self` after `seconds`, if `self` flies
 * straight on and `other` holds its speed and its turn.
 */
function relativeAfter(self: Aircraft, other: Aircraft, seconds: number): ClosestApproach {
  // The chord again. It gives the exact position however far round the turn
  // goes, so the angle needs no limit here.
  const swing = (other.turnRate * seconds) / 2;
  const flown = other.speed * seconds * (swing === 0 ? 1 : Math.sin(swing) / swing);
  const own = self.speed * seconds;
  return {
    seconds,
    x: other.x - self.x + Math.cos(other.heading + swing) * flown - Math.cos(self.heading) * own,
    y: other.y - self.y + Math.sin(other.heading + swing) * flown - Math.sin(self.heading) * own,
  };
}

/**
 * The next time a turning `other` stops closing on `self`, found by following
 * its path a tick at a time. Looks no further ahead than
 * `TURN_LOOK_AHEAD_TICKS`: if the gap is still closing by then, the answer is
 * the end of the look-ahead. Null if the gap does not close at all.
 */
function approachAlongTurn(self: Aircraft, other: Aircraft): ClosestApproach | null {
  let pass = relativeAfter(self, other, 0);
  let gapSquared = pass.x * pass.x + pass.y * pass.y;
  let closing = false;
  for (let tick = 1; tick <= TURN_LOOK_AHEAD_TICKS; tick++) {
    const next = relativeAfter(self, other, tick * DT);
    const nextGapSquared = next.x * next.x + next.y * next.y;
    if (nextGapSquared < gapSquared) {
      closing = true;
    } else if (closing) {
      // The gap has just stopped closing: it was smallest a tick ago.
      return pass;
    }
    pass = next;
    gapSquared = nextGapSquared;
  }
  return closing ? pass : null;
}

/**
 * How `other` will pass `self`: how soon they are closest, and where `other`
 * is at that moment relative to `self`. Assumes `self` flies straight on and
 * `other` keeps turning as it is now.
 *
 * `seconds` is 0 when there is no pass to come: the two are moving apart, and
 * no turn brings `other` back within the look-ahead.
 */
export function passing(self: Aircraft, other: Aircraft): ClosestApproach {
  const straight = approachAlongChord(self, other, 0);
  if (other.turnRate === 0) return straight;
  if (straight.seconds > 0) {
    // A turning aircraft does not go where its nose points. Predict again, with
    // the path it will actually cover in the time the first guess gave.
    return approachAlongChord(self, other, straight.seconds);
  }
  // Its nose points away, so a straight line says it is leaving. Its turn may
  // still bring it back across the path.
  return approachAlongTurn(self, other) ?? straight;
}
