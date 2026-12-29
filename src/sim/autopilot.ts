import { CRUISE_THROTTLE, DT } from './config';
import type { Controls, World } from './types';

/**
 * A stand-in pilot. It reads the world and returns the controls a player
 * would give, so it works anywhere a human does: behind the title screen and
 * in automated tests (`?autopilot=1`).
 *
 * For now it only flies lazy S-turns at cruise power.
 */
export function autopilot(world: World): Controls {
  const seconds = world.tick * DT;
  return {
    turn: 0.55 * Math.sin(seconds * 0.6),
    throttle: CRUISE_THROTTLE,
  };
}
