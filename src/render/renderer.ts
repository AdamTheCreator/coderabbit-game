import { playerAirframe } from '../sim/boosts';
import { BANDIT_AIRFRAME, DT, PLAYER_AIRFRAME } from '../sim/config';
import { isChased } from '../sim/missiles';
import type { Aircraft, Airframe, PickupKind, SimEvent, World } from '../sim/types';
import type { Pose } from './aircraft';
import {
  BANDIT_STYLE,
  NOZZLE,
  PLAYER_STYLE,
  WINGTIP,
  drawAircraft,
  drawShadow,
  wingScale,
} from './aircraft';
import { createDamageTint, createVignette, drawAbove, drawBelow } from './background';
import { createEffects } from './effects';
import { hash2 } from './hash';
import type { MarkerStyle } from './markers';
import { drawEdgeMarkers } from './markers';
import { MISSILE_SMOKE, drawLocks, drawMissiles, missileNozzle } from './missiles';
import { PICKUP_COLOR, drawBoosts, drawPickups, drawShield } from './pickups';
import { drawTracers } from './tracers';
import type { AircraftTrails, Emitter } from './trails';
import { createAircraftTrails, createTrail, createTrailSet } from './trails';
import type { View } from './view';
import { MAX_PIXEL_RATIO, VIEW_SPAN, useLayer, useScreen } from './view';

/** How far ahead of the jet the camera looks at top speed, in world units. */
const LOOK_AHEAD = 110;
/** How quickly the camera swings round to a new heading (per second). */
const LOOK_SMOOTHING = 3;
/** Wingtip vapour shows above this share of the airframe's g limit. */
const VAPOUR_G_SHARE = 0.6;
/** How far a hit knocks the camera, in world units. */
const SHAKE_REACH = 9;
/** How long the trail of a bandit or a missile that has gone is kept so it can fade out, in ticks. */
const TRAIL_LINGER_TICKS = 60;

/** A pickup that is off screen is marked with a diamond in its own colour. */
function pickupMarker(kind: PickupKind): MarkerStyle {
  return { fill: PICKUP_COLOR[kind], outline: 'rgb(4 18 32 / 80%)', shape: 'diamond' };
}

export interface Renderer {
  /** Matches the canvas to the window. Call on start and whenever the window resizes. */
  resize(): void;
  /**
   * Starts the visual effects for the events of one simulation step.
   * @param tick the world's tick after that step
   */
  handle(events: readonly SimEvent[], tick: number): void;
  /**
   * Draws one frame.
   * @param alpha how far into the next simulation step this frame is (0 to 1);
   *   moving things are drawn that much ahead so motion stays smooth on any display
   * @param frameSeconds real time since the previous frame
   */
  draw(world: World, alpha: number, frameSeconds: number): void;
  /** Forgets trails, effects and camera swing. Call when a new world starts. */
  reset(): void;
}

function poseOf(aircraft: Aircraft, airframe: Airframe, lead: number): Pose {
  return {
    x: aircraft.x + Math.cos(aircraft.heading) * aircraft.speed * lead,
    y: aircraft.y + Math.sin(aircraft.heading) * aircraft.speed * lead,
    heading: aircraft.heading + aircraft.turnRate * lead,
    bank: aircraft.turnRate / airframe.maxTurnRate,
    throttle: aircraft.throttle,
  };
}

/** World position of a point given in the aircraft's own frame (nose along +x). */
function emitter(at: Pose, live: Pose, localX: number, localY: number): Emitter {
  const place = (pose: Pose): [number, number] => {
    const y = localY * wingScale(pose.bank);
    const cos = Math.cos(pose.heading);
    const sin = Math.sin(pose.heading);
    return [pose.x + cos * localX - sin * y, pose.y + sin * localX + cos * y];
  };
  const [x, y] = place(at);
  const [liveX, liveY] = place(live);
  return { x, y, liveX, liveY };
}

/** Lays this tick's trail points behind one aircraft. */
function layTrails(
  trails: AircraftTrails,
  aircraft: Aircraft,
  airframe: Airframe,
  at: Pose,
  live: Pose,
  tick: number,
): void {
  const gLimit = airframe.maxTurnRate * airframe.cornerSpeed;
  const pullingHard = aircraft.speed * Math.abs(aircraft.turnRate) > VAPOUR_G_SHARE * gLimit;
  trails.update(
    emitter(at, live, WINGTIP.x, -WINGTIP.y),
    emitter(at, live, WINGTIP.x, WINGTIP.y),
    emitter(at, live, NOZZLE.x, NOZZLE.y),
    tick,
    pullingHard,
  );
}

export function createRenderer(canvas: HTMLCanvasElement): Renderer {
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) {
    throw new Error('This browser cannot draw to a 2D canvas.');
  }
  const ctx = context;

  // People who ask their system for less motion get no camera shake and a gentler flash.
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const view: View = { width: 1, height: 1, pixelRatio: 1, scale: 1, camX: 0, camY: 0 };
  let vignette = createVignette(ctx, view);
  let damageTint = createDamageTint(ctx, view);
  const effects = createEffects();
  const playerTrails = createAircraftTrails();
  const banditTrails = createTrailSet(createAircraftTrails, TRAIL_LINGER_TICKS);
  const missileSmoke = createTrailSet(() => createTrail(MISSILE_SMOKE), TRAIL_LINGER_TICKS);
  let lookX = 0;
  let lookY = 0;

  return {
    resize() {
      const width = Math.max(window.innerWidth, 1);
      const height = Math.max(window.innerHeight, 1);
      const pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
      canvas.width = Math.round(width * pixelRatio);
      canvas.height = Math.round(height * pixelRatio);
      view.width = width;
      view.height = height;
      view.pixelRatio = pixelRatio;
      view.scale = Math.min(width, height) / VIEW_SPAN;
      vignette = createVignette(ctx, view);
      damageTint = createDamageTint(ctx, view);
    },

    handle(events, tick) {
      effects.add(events, tick);
    },

    draw(world, alpha, frameSeconds) {
      const lead = alpha * DT;
      const now = world.tick + alpha;
      const seconds = now * DT;
      const { player, tick } = world;
      const alive = player.hp > 0;
      // The airframe the jet has now, so that a boosted turn banks it no further than a plain one.
      const airframe = playerAirframe(player);
      const at = poseOf(player, airframe, 0);
      // A wreck no longer moves, so it must not be drawn ahead of where it is.
      const live = poseOf(player, airframe, alive ? lead : 0);

      // The camera looks a little ahead of the jet, more so at speed, and
      // swings round smoothly when the jet turns.
      const reach = LOOK_AHEAD * (player.speed / PLAYER_AIRFRAME.maxSpeed);
      const blend = 1 - Math.exp(-LOOK_SMOOTHING * frameSeconds);
      lookX += (Math.cos(live.heading) * reach - lookX) * blend;
      lookY += (Math.sin(live.heading) * reach - lookY) * blend;
      view.camX = live.x + lookX;
      view.camY = live.y + lookY;

      // A hit knocks the camera about for a moment.
      const jolt = effects.impact(now);
      if (jolt > 0 && !calm) {
        const shake = SHAKE_REACH * jolt * jolt;
        view.camX += (hash2(tick, 0, 71) * 2 - 1) * shake;
        view.camY += (hash2(tick, 1, 71) * 2 - 1) * shake;
      }

      drawBelow(ctx, view, seconds);
      useLayer(ctx, view, 1);

      const bandits = world.bandits.map((bandit) => ({
        bandit,
        at: poseOf(bandit, BANDIT_AIRFRAME, 0),
        live: poseOf(bandit, BANDIT_AIRFRAME, lead),
      }));

      for (const entry of bandits) {
        drawShadow(ctx, entry.live);
      }
      if (alive) {
        drawShadow(ctx, live);
      }
      effects.drawBelow(ctx, now);

      // Trails. A destroyed aircraft lays no more trail, nor does a missile
      // that has gone off or burnt out; what is left fades out.
      for (const entry of bandits) {
        const trails = banditTrails.of(entry.bandit.id, tick);
        layTrails(trails, entry.bandit, BANDIT_AIRFRAME, entry.at, entry.live, tick);
      }
      banditTrails.draw(ctx, tick);
      for (const missile of world.missiles) {
        const nozzle = missileNozzle(missile, lead);
        missileSmoke
          .of(missile.id, tick)
          .update(nozzle.x, nozzle.y, nozzle.liveX, nozzle.liveY, tick, true);
      }
      missileSmoke.draw(ctx, tick);
      if (alive) {
        // Judged against the plain jet's limit: vapour is a matter of how hard the
        // air is worked, so a jet with the agility boost streams more of it.
        layTrails(playerTrails, player, PLAYER_AIRFRAME, at, live, tick);
      }
      playerTrails.draw(ctx, tick);

      drawPickups(ctx, world.pickups, tick, alpha, calm);
      drawTracers(ctx, world.bullets, lead);
      // Under the aircraft, so that a missile is seen to leave from beneath the wing.
      drawMissiles(ctx, world.missiles, lead, seconds);
      for (const entry of bandits) {
        // Offset each engine's flicker so a formation does not pulse as one.
        drawAircraft(ctx, entry.live, BANDIT_STYLE, seconds + entry.bandit.id * 0.37);
      }
      if (alive) {
        drawAircraft(ctx, live, PLAYER_STYLE, seconds);
        drawShield(
          ctx,
          live.x,
          live.y,
          player.shield,
          effects.shieldFlash(now),
          calm ? 0 : seconds,
        );
        drawBoosts(ctx, live.x, live.y, player.boosts, alpha, calm ? 0 : seconds);
      }
      drawLocks(
        ctx,
        bandits.filter((entry) => isChased(world, entry.bandit)).map((entry) => entry.live),
        calm ? 0 : seconds,
      );
      effects.drawAbove(ctx, now);

      drawAbove(ctx, view, seconds, vignette);
      for (const pickup of world.pickups) {
        drawEdgeMarkers(ctx, view, [pickup], pickupMarker(pickup.kind));
      }
      drawEdgeMarkers(
        ctx,
        view,
        bandits.map((entry) => entry.live),
      );

      // Red at the edges of the screen while a hit is being felt.
      if (jolt > 0) {
        useScreen(ctx, view);
        ctx.globalAlpha = jolt * (calm ? 0.35 : 0.7);
        ctx.fillStyle = damageTint;
        ctx.fillRect(0, 0, view.width, view.height);
        ctx.globalAlpha = 1;
      }
    },

    reset() {
      playerTrails.clear();
      banditTrails.clear();
      missileSmoke.clear();
      effects.clear();
      lookX = 0;
      lookY = 0;
    },
  };
}
