import { CRUISE_THROTTLE } from '../sim/config';
import { clamp } from '../sim/math';
import type { Controls } from '../sim/types';

/**
 * One-off commands, as opposed to held flight controls.
 * - confirm: Enter. Launches, resumes, or starts another flight.
 * - trigger: the fire key going down. It also launches from the title screen,
 *   but never restarts after a flight, because a pilot who has just been shot
 *   down is usually still hammering it.
 * - pause:   P or Escape.
 */
export type Action = 'confirm' | 'trigger' | 'pause';

export interface Keyboard {
  /** Reads the flight controls for one simulation step lasting `dt` seconds. */
  sample(dt: number): Controls;
  /** Puts the throttle lever back to `value`, for example when a new flight starts. */
  resetLever(value: number): void;
  /** Removes every listener. */
  dispose(): void;
}

// Physical key positions (KeyboardEvent.code), so WASD works on any layout.
const TURN_LEFT = ['ArrowLeft', 'KeyA'];
const TURN_RIGHT = ['ArrowRight', 'KeyD'];
const THROTTLE_UP = ['ArrowUp', 'KeyW'];
const THROTTLE_DOWN = ['ArrowDown', 'KeyS'];
const FIRE = 'Space';
// The simulation sends one missile for each press, so all this reports is whether the key is down.
const LAUNCH = 'KeyF';
const ACTIONS: Readonly<Record<string, Action>> = {
  Enter: 'confirm',
  NumpadEnter: 'confirm',
  [FIRE]: 'trigger',
  KeyP: 'pause',
  Escape: 'pause',
};

/** Keys the game uses, which must not scroll the page or trigger browser defaults. */
const GAME_KEYS = new Set([
  ...TURN_LEFT,
  ...TURN_RIGHT,
  ...THROTTLE_UP,
  ...THROTTLE_DOWN,
  FIRE,
  LAUNCH,
]);

/** Throttle lever travel per second while a throttle key is held. */
const LEVER_RATE = 0.9;

export function createKeyboard(target: Window, onAction: (action: Action) => void): Keyboard {
  const held = new Set<string>();
  let lever = CRUISE_THROTTLE;

  const anyHeld = (codes: readonly string[]): boolean => codes.some((code) => held.has(code));

  const onKeyDown = (event: KeyboardEvent): void => {
    // Leave browser and OS shortcuts (Ctrl+R, Cmd+L, Alt+Left) alone.
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    // Enter or Space on a focused button should press that button, nothing more.
    const onButton = event.target instanceof HTMLButtonElement;

    if (GAME_KEYS.has(event.code) && !onButton) {
      event.preventDefault();
    }
    held.add(event.code);

    const action = ACTIONS[event.code];
    const pressesButton = onButton && action !== 'pause';
    if (action !== undefined && !event.repeat && !pressesButton) {
      onAction(action);
    }
  };

  const onKeyUp = (event: KeyboardEvent): void => {
    held.delete(event.code);
  };

  // If the window loses focus we never see the key-up, so let go of everything.
  const releaseAll = (): void => {
    held.clear();
  };

  target.addEventListener('keydown', onKeyDown);
  target.addEventListener('keyup', onKeyUp);
  target.addEventListener('blur', releaseAll);

  return {
    sample(dt) {
      const turn = (anyHeld(TURN_RIGHT) ? 1 : 0) - (anyHeld(TURN_LEFT) ? 1 : 0);
      const push = (anyHeld(THROTTLE_UP) ? 1 : 0) - (anyHeld(THROTTLE_DOWN) ? 1 : 0);
      lever = clamp(lever + push * LEVER_RATE * dt, 0, 1);
      return { turn, throttle: lever, fire: held.has(FIRE), launch: held.has(LAUNCH) };
    },
    resetLever(value) {
      lever = clamp(value, 0, 1);
    },
    dispose() {
      target.removeEventListener('keydown', onKeyDown);
      target.removeEventListener('keyup', onKeyUp);
      target.removeEventListener('blur', releaseAll);
      held.clear();
    },
  };
}
