import { PLAYER_AIRFRAME, PLAYER_MAX_HP, ticks } from '../sim/config';
import { gLoad } from '../sim/flight';
import type { SimEvent, World } from '../sim/types';
import { requireElement, textSlot } from './dom';
import { compassHeading } from './format';

/** The stall warning shows when speed is within this margin of stall speed (u/s). */
const STALL_WARNING_MARGIN = 12;
/** How long a wave announcement stays up, in simulation ticks. */
const BANNER_TICKS = ticks(2.2);
/** The hull readout turns red at or below this many points. */
const LOW_HULL = 1;

export interface Hud {
  /** Shows the current flight data. Cheap to call every frame. */
  update(world: World): void;
  /**
   * Announces the events of one simulation step that deserve words, such as a new wave.
   * @param tick the world's tick after that step
   */
  handle(events: readonly SimEvent[], tick: number): void;
  setVisible(visible: boolean): void;
  /** Clears anything left over from the previous flight. */
  reset(): void;
}

/** The words for an event, or null if it is not announced. */
export function announcement(event: SimEvent): string | null {
  if (event.type === 'wave-started') return `WAVE ${event.wave}`;
  if (event.type === 'wave-cleared') return `WAVE ${event.wave} CLEARED`;
  return null;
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
  const score = textSlot(requireElement(doc, 'hud-score', HTMLElement));
  const wave = textSlot(requireElement(doc, 'hud-wave', HTMLElement));
  const bandits = textSlot(requireElement(doc, 'hud-bandits', HTMLElement));
  const hull = requireElement(doc, 'hud-hull', HTMLElement);
  const banner = requireElement(doc, 'hud-banner', HTMLElement);

  // One pip per hull point, so the page never disagrees with the simulation's numbers.
  const pipRow = requireElement(doc, 'hud-hull-pips', HTMLElement);
  const pips: HTMLElement[] = [];
  for (let i = 0; i < PLAYER_MAX_HP; i++) {
    const pip = doc.createElement('span');
    pip.className = 'pip';
    pipRow.append(pip);
    pips.push(pip);
  }

  let barPercent = -1;
  let shownHull = -1;
  let bannerUntil = 0;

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

      const nearStall =
        player.hp > 0 && player.speed <= PLAYER_AIRFRAME.stallSpeed + STALL_WARNING_MARGIN;
      if (warning.hidden === nearStall) {
        warning.hidden = !nearStall;
      }

      score.set(String(world.score));
      wave.set(String(world.wave));
      bandits.set(String(world.bandits.length));
      if (player.hp !== shownHull) {
        shownHull = player.hp;
        hull.textContent = String(player.hp);
        hull.classList.toggle('is-low', player.hp <= LOW_HULL);
        pips.forEach((pip, index) => {
          pip.classList.toggle('pip-on', index < player.hp);
        });
      }

      if (!banner.hidden && world.tick >= bannerUntil) {
        banner.hidden = true;
      }
    },

    handle(events, tick) {
      for (const event of events) {
        const words = announcement(event);
        if (words === null) continue;
        banner.textContent = words;
        banner.hidden = false;
        bannerUntil = tick + BANNER_TICKS;
      }
    },

    setVisible(visible) {
      root.hidden = !visible;
    },

    reset() {
      banner.hidden = true;
      bannerUntil = 0;
    },
  };
}
