import {
  ARMOUR_MAX_HP,
  BOOST_TICKS,
  MISSILES_PER_PICKUP,
  MISSILE_CAPACITY,
  PICKUP_DROP_CHANCE,
  PICKUP_LIFE_TICKS,
  PICKUP_REACH,
  PICKUP_WEIGHTS,
  REPAIR_HP,
  SCORE_PER_PICKUP,
  SHIELD_POINTS,
} from './config';
import { distanceSquared } from './math';
import { nextFloat } from './rng';
import type { Pickup, PickupKind, SimEvent, World } from './types';

/**
 * Every kind of pickup, in the order the draw considers them. The order is
 * part of the game's behaviour: changing it changes which kind a seed gives.
 */
export const PICKUP_KINDS: readonly PickupKind[] = [
  'repair',
  'shield',
  'armour',
  'twin',
  'agility',
  'missiles',
];

/**
 * True if the player's jet has a use for a pickup of this kind right now. It
 * has a use for a boost it does not have, and for one it has half used up. It
 * has a use for missiles while it has room for one more.
 */
export function isUseful(world: World, kind: PickupKind): boolean {
  const { player } = world;
  if (kind === 'repair') return player.hp < player.maxHp;
  if (kind === 'armour') return player.maxHp < ARMOUR_MAX_HP;
  if (kind === 'shield') return player.shield < SHIELD_POINTS;
  if (kind === 'missiles') return player.missiles < MISSILE_CAPACITY;
  return player.boosts[kind] <= BOOST_TICKS[kind] / 2;
}

/** Draws a kind from those the jet has a use for, by weight. Null if it has a use for none. */
function chooseKind(world: World): PickupKind | null {
  const useful = PICKUP_KINDS.filter((kind) => isUseful(world, kind));
  let total = 0;
  for (const kind of useful) {
    total += PICKUP_WEIGHTS[kind];
  }
  if (total <= 0) return null;

  let roll = nextFloat(world.rng) * total;
  for (const kind of useful) {
    roll -= PICKUP_WEIGHTS[kind];
    if (roll < 0) return kind;
  }
  // Only reached if rounding leaves a sliver over: give the last kind.
  return useful[useful.length - 1] ?? null;
}

/**
 * Decides whether a bandit that went down at (x, y) leaves a pickup, and
 * which kind. Nothing is left once the player is destroyed, or when the jet
 * has no use for any kind.
 *
 * @param certain true to leave one without rolling for it
 */
export function dropPickup(
  world: World,
  x: number,
  y: number,
  certain: boolean,
  events: SimEvent[],
): void {
  if (world.player.hp <= 0) return;
  // Rolled even when the answer is certain, so every bandit costs the same number of rolls.
  const lucky = nextFloat(world.rng) < PICKUP_DROP_CHANCE;
  if (!certain && !lucky) return;
  const kind = chooseKind(world);
  if (kind === null) return;

  world.pickups.push({ id: world.nextId, x, y, kind, ticksLeft: PICKUP_LIFE_TICKS });
  world.nextId += 1;
  events.push({ type: 'pickup-dropped', kind, x, y });
}

/** Gives the player what a pickup of this kind is worth. */
function collect(world: World, kind: PickupKind): void {
  const { player } = world;
  world.score += SCORE_PER_PICKUP;
  if (kind === 'repair') {
    player.hp = Math.min(player.hp + REPAIR_HP, player.maxHp);
  } else if (kind === 'armour') {
    if (player.maxHp < ARMOUR_MAX_HP) {
      player.maxHp += 1;
      player.hp += 1;
    }
  } else if (kind === 'shield') {
    player.shield = Math.max(player.shield, SHIELD_POINTS);
  } else if (kind === 'missiles') {
    // As many as there is room for. The rest are left behind.
    player.missiles = Math.min(player.missiles + MISSILES_PER_PICKUP, MISSILE_CAPACITY);
  } else {
    // A boost starts again from full. What was left of the old one is not added.
    player.boosts[kind] = BOOST_TICKS[kind];
  }
}

/**
 * Hands the player every pickup the jet has reached, and sinks those that
 * have floated for too long. A wreck collects nothing.
 */
export function stepPickups(world: World, events: SimEvent[]): void {
  const { player } = world;
  const afloat: Pickup[] = [];
  for (const pickup of world.pickups) {
    const reached =
      player.hp > 0 && distanceSquared(player.x, player.y, pickup.x, pickup.y) <= PICKUP_REACH ** 2;
    if (reached) {
      collect(world, pickup.kind);
      events.push({ type: 'pickup-taken', kind: pickup.kind, x: pickup.x, y: pickup.y });
      continue;
    }
    pickup.ticksLeft -= 1;
    if (pickup.ticksLeft > 0) afloat.push(pickup);
  }
  world.pickups = afloat;
}
