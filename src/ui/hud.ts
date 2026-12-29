import { BOOST_KINDS } from '../sim/boosts';
import {
  ARMOUR_MAX_HP,
  BOOST_TICKS,
  MISSILE_CAPACITY,
  PLAYER_AIRFRAME,
  SHIELD_POINTS,
  ticks,
} from '../sim/config';
import { gLoad } from '../sim/flight';
import type { PickupKind, SimEvent, World } from '../sim/types';
import { requireElement, textSlot } from './dom';
import { compassHeading, secondsLeft } from './format';

/** The stall warning shows when speed is within this margin of stall speed (u/s). */
const STALL_WARNING_MARGIN = 12;
/** How long a wave announcement stays up, in simulation ticks. */
const BANNER_TICKS = ticks(2.2);
/** How long the word for a collected pickup stays up, in simulation ticks. */
const NOTICE_TICKS = ticks(1.8);
/** The hull readout turns red at or below this many points. */
const LOW_HULL = 1;
/** A boost's readout blinks once it has this little left, in simulation ticks. */
const BOOST_ENDING_TICKS = ticks(3);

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

/** The word shown when the jet collects a pickup of each kind. */
export const PICKUP_WORDS: Readonly<Record<PickupKind, string>> = {
  repair: 'REPAIR',
  armour: 'ARMOUR +1',
  shield: 'SHIELD',
  twin: 'TWIN CANNON',
  agility: 'AGILITY',
  missiles: 'MISSILES',
};

/** Adds `count` empty pips to a row and returns them. */
function addPips(doc: Document, row: HTMLElement, count: number): HTMLElement[] {
  const pips: HTMLElement[] = [];
  for (let i = 0; i < count; i++) {
    const pip = doc.createElement('span');
    pip.className = 'pip';
    row.append(pip);
    pips.push(pip);
  }
  return pips;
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
  const shield = requireElement(doc, 'hud-shield', HTMLElement);
  const missiles = requireElement(doc, 'hud-missiles', HTMLElement);
  const banner = requireElement(doc, 'hud-banner', HTMLElement);
  const notice = requireElement(doc, 'hud-notice', HTMLElement);

  // One pip per point, counted from the simulation's own limits, so the page
  // never disagrees with its numbers. Hull pips the jet has no armour for yet
  // stay hidden.
  const hullPips = addPips(doc, requireElement(doc, 'hud-hull-pips', HTMLElement), ARMOUR_MAX_HP);
  const shieldPips = addPips(
    doc,
    requireElement(doc, 'hud-shield-pips', HTMLElement),
    SHIELD_POINTS,
  );
  const missilePips = addPips(
    doc,
    requireElement(doc, 'hud-missile-pips', HTMLElement),
    MISSILE_CAPACITY,
  );

  // One row for each boost, shown only while the jet has it.
  const boosts = BOOST_KINDS.map((kind) => ({
    kind,
    row: requireElement(doc, `hud-${kind}-row`, HTMLElement),
    seconds: textSlot(requireElement(doc, `hud-${kind}`, HTMLElement)),
    bar: requireElement(doc, `hud-${kind}-bar`, HTMLElement),
    shownPercent: -1,
  }));

  let barPercent = -1;
  let shownHull = -1;
  let shownMaxHull = -1;
  let shownShield = -1;
  let shownMissiles = -1;
  let bannerUntil = 0;
  let noticeUntil = 0;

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
      if (player.hp !== shownHull || player.maxHp !== shownMaxHull) {
        shownHull = player.hp;
        shownMaxHull = player.maxHp;
        hull.textContent = String(player.hp);
        hull.classList.toggle('is-low', player.hp <= LOW_HULL);
        hullPips.forEach((pip, index) => {
          pip.hidden = index >= player.maxHp;
          pip.classList.toggle('pip-on', index < player.hp);
        });
      }
      if (player.shield !== shownShield) {
        shownShield = player.shield;
        shield.textContent = String(player.shield);
        shield.classList.toggle('is-up', player.shield > 0);
        shieldPips.forEach((pip, index) => {
          pip.classList.toggle('pip-on', index < player.shield);
        });
      }
      if (player.missiles !== shownMissiles) {
        shownMissiles = player.missiles;
        missiles.textContent = String(player.missiles);
        missiles.classList.toggle('is-armed', player.missiles > 0);
        missilePips.forEach((pip, index) => {
          pip.classList.toggle('pip-on', index < player.missiles);
        });
      }
      for (const boost of boosts) {
        const left = player.boosts[boost.kind];
        const running = left > 0;
        if (boost.row.hidden === running) {
          boost.row.hidden = !running;
        }
        if (!running) continue;
        boost.seconds.set(secondsLeft(left));
        const percent = Math.round((left / BOOST_TICKS[boost.kind]) * 100);
        if (percent !== boost.shownPercent) {
          boost.bar.style.width = `${percent}%`;
          boost.shownPercent = percent;
        }
        boost.row.classList.toggle('is-ending', left <= BOOST_ENDING_TICKS);
      }

      if (!banner.hidden && world.tick >= bannerUntil) {
        banner.hidden = true;
      }
      if (!notice.hidden && world.tick >= noticeUntil) {
        notice.hidden = true;
      }
    },

    handle(events, tick) {
      for (const event of events) {
        if (event.type === 'pickup-taken') {
          notice.textContent = PICKUP_WORDS[event.kind];
          notice.dataset.kind = event.kind;
          notice.hidden = false;
          noticeUntil = tick + NOTICE_TICKS;
          continue;
        }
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
      notice.hidden = true;
      noticeUntil = 0;
    },
  };
}
