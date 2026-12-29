import { PLAYER_AIRFRAME } from '../sim/config';
import { gLoad } from '../sim/flight';
import type { World } from '../sim/types';
import { requireElement, textSlot } from './dom';
import { compassHeading } from './format';

/** The stall warning shows when speed is within this margin of stall speed (u/s). */
const STALL_WARNING_MARGIN = 12;

export interface Hud {
  /** Shows the current flight data. Cheap to call every frame. */
  update(world: World): void;
  setVisible(visible: boolean): void;
}

/**
 * The flight instruments. They are ordinary page elements rather than canvas
 * drawing, so people, screen readers and automated tests can all read them.
 */
export function createHud(doc: Document): Hud {
  const root = requireElement(doc, 'hud', HTMLElement);
  const speed = textSlot(requireElement(doc, 'hud-speed', HTMLElement));
  const heading = textSlot(requireElement(doc, 'hud-heading', HTMLElement));
  const throttle = textSlot(requireElement(doc, 'hud-throttle', HTMLElement));
  const g = textSlot(requireElement(doc, 'hud-g', HTMLElement));
  const throttleBar = requireElement(doc, 'hud-throttle-bar', HTMLElement);
  const warning = requireElement(doc, 'hud-warning', HTMLElement);
  let barPercent = -1;

  return {
    update(world) {
      const { player } = world;
      speed.set(String(Math.round(player.speed)));
      heading.set(compassHeading(player.heading));
      g.set(gLoad(player).toFixed(1));

      const percent = Math.round(player.throttle * 100);
      throttle.set(String(percent));
      if (percent !== barPercent) {
        throttleBar.style.width = `${percent}%`;
        barPercent = percent;
      }

      const nearStall = player.speed <= PLAYER_AIRFRAME.stallSpeed + STALL_WARNING_MARGIN;
      if (warning.hidden === nearStall) {
        warning.hidden = !nearStall;
      }
    },

    setVisible(visible) {
      root.hidden = !visible;
    },
  };
}
