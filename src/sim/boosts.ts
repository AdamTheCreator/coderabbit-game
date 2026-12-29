import { AGILE_AIRFRAME, PLAYER_AIRFRAME, PLAYER_GUN, TWIN_GUN } from './config';
import type { Airframe, BoostKind, Gun, PlayerJet } from './types';

/** Every boost, in the order the HUD lists them. */
export const BOOST_KINDS: readonly BoostKind[] = ['twin', 'agility'];

/** A jet with no boost running. */
export function noBoosts(): Record<BoostKind, number> {
  return { twin: 0, agility: 0 };
}

/** The airframe the player's jet flies with at this moment. */
export function playerAirframe(player: PlayerJet): Airframe {
  return player.boosts.agility > 0 ? AGILE_AIRFRAME : PLAYER_AIRFRAME;
}

/** The cannon the player's jet fires at this moment. */
export function playerGun(player: PlayerJet): Gun {
  return player.boosts.twin > 0 ? TWIN_GUN : PLAYER_GUN;
}

/** Runs every boost down by one tick. */
export function stepBoosts(player: PlayerJet): void {
  for (const kind of BOOST_KINDS) {
    if (player.boosts[kind] > 0) {
      player.boosts[kind] -= 1;
    }
  }
}
