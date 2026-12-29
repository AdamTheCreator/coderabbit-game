import { DT, PLAYER_AIRFRAME } from '../sim/config';
import type { Aircraft, Airframe, World } from '../sim/types';
import type { Pose } from './aircraft';
import { NOZZLE, PLAYER_STYLE, WINGTIP, drawAircraft, drawShadow, wingScale } from './aircraft';
import { createVignette, drawAbove, drawBelow } from './background';
import type { Emitter } from './trails';
import { createAircraftTrails } from './trails';
import type { View } from './view';
import { MAX_PIXEL_RATIO, VIEW_SPAN, useLayer } from './view';

/** How far ahead of the jet the camera looks at top speed, in world units. */
const LOOK_AHEAD = 110;
/** How quickly the camera swings round to a new heading (per second). */
const LOOK_SMOOTHING = 3;
/** Wingtip vapour shows above this share of the airframe's g limit. */
const VAPOUR_G_SHARE = 0.6;

export interface Renderer {
  /** Matches the canvas to the window. Call on start and whenever the window resizes. */
  resize(): void;
  /**
   * Draws one frame.
   * @param alpha how far into the next simulation step this frame is (0 to 1);
   *   moving things are drawn that much ahead so motion stays smooth on any display
   * @param frameSeconds real time since the previous frame
   */
  draw(world: World, alpha: number, frameSeconds: number): void;
  /** Forgets trails and camera swing. Call when a new world starts. */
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

export function createRenderer(canvas: HTMLCanvasElement): Renderer {
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) {
    throw new Error('This browser cannot draw to a 2D canvas.');
  }
  const ctx = context;

  const view: View = { width: 1, height: 1, pixelRatio: 1, scale: 1, camX: 0, camY: 0 };
  let vignette = createVignette(ctx, view);
  const playerTrails = createAircraftTrails();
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
    },

    draw(world, alpha, frameSeconds) {
      const lead = alpha * DT;
      const seconds = (world.tick + alpha) * DT;
      const { player } = world;
      const airframe = PLAYER_AIRFRAME;
      const at = poseOf(player, airframe, 0);
      const live = poseOf(player, airframe, lead);

      // The camera looks a little ahead of the jet, more so at speed, and
      // swings round smoothly when the jet turns.
      const reach = LOOK_AHEAD * (player.speed / airframe.maxSpeed);
      const blend = 1 - Math.exp(-LOOK_SMOOTHING * frameSeconds);
      lookX += (Math.cos(live.heading) * reach - lookX) * blend;
      lookY += (Math.sin(live.heading) * reach - lookY) * blend;
      view.camX = live.x + lookX;
      view.camY = live.y + lookY;

      drawBelow(ctx, view, seconds);

      useLayer(ctx, view, 1);
      drawShadow(ctx, live);

      const gLimit = airframe.maxTurnRate * airframe.cornerSpeed;
      const pullingHard = player.speed * Math.abs(player.turnRate) > VAPOUR_G_SHARE * gLimit;
      playerTrails.update(
        emitter(at, live, WINGTIP.x, -WINGTIP.y),
        emitter(at, live, WINGTIP.x, WINGTIP.y),
        emitter(at, live, NOZZLE.x, NOZZLE.y),
        world.tick,
        pullingHard,
      );
      playerTrails.draw(ctx, world.tick);
      drawAircraft(ctx, live, PLAYER_STYLE, seconds);

      drawAbove(ctx, view, seconds, vignette);
    },

    reset() {
      playerTrails.clear();
      lookX = 0;
      lookY = 0;
    },
  };
}
