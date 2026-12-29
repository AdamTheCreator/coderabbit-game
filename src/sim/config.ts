import type { Airframe, BoostKind, Gun, PickupKind } from './types';

/*
 * Every gameplay number lives in this file, so that a change in how the game
 * feels is a change here and nowhere else.
 */

/** Simulation steps per second. The simulation only ever advances by exactly DT. */
export const TICK_RATE = 60;
/** Length of one simulation step in seconds. */
export const DT = 1 / TICK_RATE;

/** Whole simulation ticks in a number of seconds. Timers count ticks so they are exact. */
export function ticks(seconds: number): number {
  return Math.round(seconds * TICK_RATE);
}

// ---------- Flight ----------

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
 * How far ahead (ticks) a pilot follows the path of an aircraft that is
 * turning, to see whether the turn brings it back in. Long enough for the
 * tightest turn to come nearly half-way round, short enough that the turn has
 * probably not changed by then.
 */
export const TURN_LOOK_AHEAD_TICKS = ticks(1);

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

/**
 * The player's jet with the agility boost. Its circle is a quarter tighter
 * (76 u across the radius, down from 100 u), it rolls into a turn faster, and
 * turning costs it less speed: held at full stick and full throttle it settles
 * near 232 u/s and comes round a quarter faster than the plain jet.
 */
export const AGILE_AIRFRAME: Airframe = {
  ...PLAYER_AIRFRAME,
  maxTurnRate: 3.4,
  inducedDrag: 12,
  rollRate: 13,
};

/**
 * A bandit. It turns worse than the player's jet and is slower flat out, so
 * the player wins a one-on-one by flying well and loses by being outnumbered.
 * But it is faster than the player's cruise speed (about 359 u/s at the
 * starting throttle): a player who flies straight at cruise gets caught.
 */
export const BANDIT_AIRFRAME: Airframe = {
  stallSpeed: 110,
  cornerSpeed: 230,
  maxSpeed: 385,
  maxTurnRate: 2.0,
  thrust: 135,
  inducedDrag: 24,
  rollRate: 7,
  spoolRate: 1.5,
  radius: 16,
};

// ---------- Hull ----------

export const PLAYER_MAX_HP = 5;
export const BANDIT_HP = 3;
/** Hull the player loses in a collision with a bandit. The bandit is destroyed. */
export const RAM_DAMAGE = 2;
/**
 * Two aircraft collide when their centres come this close (u). That is less
 * than the two hit radii added together: wingtips may overlap, fuselages may not.
 */
export const RAM_DISTANCE = 22;
/** Hull the player gets back for clearing a wave. */
export const WAVE_REPAIR = 1;

// ---------- Guns ----------

/** 12 rounds a second, reaching 665 u. */
export const PLAYER_GUN: Gun = {
  intervalTicks: 5,
  speed: 950,
  lifeTicks: ticks(0.7),
  spread: 0.012,
  muzzleOffset: 30,
  barrels: [0],
};

/** The player's cannon with the twin boost: the same gun twice, one each side of the nose. */
export const TWIN_GUN: Gun = {
  ...PLAYER_GUN,
  barrels: [-9, 9],
};

/** 7.5 rounds a second in short bursts, reaching 558 u. Slower rounds can be dodged. */
export const BANDIT_GUN: Gun = {
  intervalTicks: 8,
  speed: 620,
  lifeTicks: ticks(0.9),
  spread: 0.035,
  muzzleOffset: 30,
  barrels: [0],
};

/** How far a round from `gun` travels before it expires (u). */
export function gunRange(gun: Gun): number {
  return gun.speed * gun.lifeTicks * DT;
}

// ---------- Missiles ----------

/**
 * A homing missile. It leaves the jet at the jet's own speed, lights its motor
 * and runs down the bandit it can reach soonest. It is faster than any
 * aircraft and slower than a cannon round.
 *
 * At top speed the tightest circle it can fly has a radius of 160 u, wider
 * than the tightest a bandit can fly. It catches a bandit by heading for where
 * the bandit is going, not by turning inside it.
 */
export const MISSILE = {
  /** Top speed (u/s). */
  maxSpeed: 640,
  /** Acceleration up to top speed (u/s^2). */
  thrust: 900,
  /** Fastest it can turn (rad/s). */
  turnRate: 4,
  /** Ticks its motor burns. After that it falls away. */
  lifeTicks: ticks(4),
  /** It goes off when it passes this close to the centre of a bandit (u). */
  fuse: 24,
  /** How far out along the wing its rail is, either side of the nose (u). */
  railOffset: 10,
} as const;
/** Missiles the jet takes off with. */
export const MISSILE_LOADOUT = 2;
/** Missiles one pickup adds. */
export const MISSILES_PER_PICKUP = 2;
/** The most missiles the jet can carry. */
export const MISSILE_CAPACITY = 4;

// ---------- Bandit behaviour ----------

export const BANDIT_AI = {
  /** Stick deflection per radian of aiming error. */
  steerGain: 3,
  /** A bandit fires when the player is inside this angle off its nose (rad)... */
  fireCone: 0.09,
  /** ...and closer than this (u). */
  fireRange: 520,
  /** Rounds in one burst. */
  burstRounds: 4,
  /** Ticks a bandit holds fire between bursts. */
  burstPauseTicks: ticks(1.4),
  /** Closer than this (u) a bandit gives up the shot and breaks away. */
  breakDistance: 150,
  /** It also breaks away when this close (seconds) to flying into the player. */
  breakSeconds: 0.6,
  /**
   * A bandit breaking away with the player ahead of it turns until it expects
   * to pass at least this far (u) from the player, then flies on past.
   */
  clearDistance: 110,
  /** How long a bandit flies away before turning back in (ticks). */
  extendMinTicks: ticks(1.2),
  extendMaxTicks: ticks(2.4),
  /** A bandit that has opened the range this far (u) turns back in early. */
  extendDistance: 700,
  /** Bandits closer together than this (u) steer apart. */
  separation: 140,
  /** How hard they steer apart, as stick deflection. */
  separationPush: 0.6,
} as const;

// ---------- Pickups ----------

/** How often a destroyed bandit leaves a pickup. The last bandit of a wave always leaves one. */
export const PICKUP_DROP_CHANCE = 0.3;
/** Ticks a pickup floats before it sinks. */
export const PICKUP_LIFE_TICKS = ticks(14);
/** The player collects a pickup by flying this close to it (u). */
export const PICKUP_REACH = 36;
/**
 * How likely each kind is, compared with the others. Only kinds the jet has a
 * use for at that moment are in the draw.
 *
 * The boosts are the rare ones. Each one in the draw is a repair or a shield
 * that is not, and the jet lives on those: at twice this weight the built-in
 * pilot's flights were a fifth shorter.
 */
export const PICKUP_WEIGHTS: Readonly<Record<PickupKind, number>> = {
  repair: 3,
  shield: 2,
  armour: 1,
  twin: 1,
  agility: 1,
  missiles: 1,
};
/** Hull points a repair gives back. */
export const REPAIR_HP = 2;
/** The most hull points armour can build the jet up to. */
export const ARMOUR_MAX_HP = 8;
/** Shield points a shield gives. A second shield tops the first up: they do not add. */
export const SHIELD_POINTS = 3;
/**
 * Ticks each boost lasts. Collecting one that is already running starts it
 * again from full: what was left of the old one is not added.
 */
export const BOOST_TICKS: Readonly<Record<BoostKind, number>> = {
  twin: ticks(12),
  agility: ticks(12),
};

// ---------- Waves and score ----------

/** Ticks before the first wave arrives. */
export const FIRST_WAVE_TICKS = ticks(2);
/** Ticks between clearing a wave and the next one arriving. */
export const WAVE_GAP_TICKS = ticks(3);
/** Most bandits in the sky at once. */
export const MAX_BANDITS = 8;
/** Bandits arrive this far from the player (u), which is off screen. */
export const SPAWN_DISTANCE_MIN = 900;
export const SPAWN_DISTANCE_MAX = 1100;
/**
 * The first bandit of a wave arrives within this angle (rad) of dead astern,
 * so a flight opens with a chase and not a head-on collision. The rest of the
 * wave is spread evenly round the player from there.
 */
export const WAVE_REAR_ARC = 1.2;
/** How far a bandit's arrival bearing may stray from its evenly spaced slot (rad). */
export const SPAWN_BEARING_JITTER = 0.3;
/**
 * The player's jet is faster than a bandit, so it could simply fly away. A
 * bandit left this far behind (u) is brought back in ahead of the player.
 */
export const LEASH_DISTANCE = 1500;

export const SCORE_PER_KILL = 100;
export const SCORE_PER_WAVE = 250;
export const SCORE_PER_PICKUP = 50;
