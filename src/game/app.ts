import { createKeyboard } from '../input/keyboard';
import { createRenderer } from '../render/renderer';
import { autopilot } from '../sim/autopilot';
import { CRUISE_THROTTLE, DT } from '../sim/config';
import type { World } from '../sim/types';
import { createWorld, step } from '../sim/world';
import { requireElement } from '../ui/dom';
import { createHud } from '../ui/hud';
import { createScreens } from '../ui/screens';
import { createLoop } from './loop';
import type { GameOptions } from './options';
import { randomSeed } from './seed';

/**
 * Where the app is, as opposed to where the simulated world is.
 * - title:   title screen up, the autopilot flies in the background
 * - playing: the player (or `?autopilot=1`) flies
 * - paused:  the simulation is frozen
 */
export type AppMode = 'title' | 'playing' | 'paused';

/**
 * Read-only window into the running game, at `window.__ALERT_FIVE__`.
 * It exists so automated tests and reviewers can check what the game is
 * doing without reading pixels. It hands out copies and cannot change the game.
 */
export interface DebugApi {
  /** Seed of the current world. Load `?seed=<this>` to replay it. */
  seed(): number;
  mode(): AppMode;
  /** A deep copy of the simulation state. */
  state(): World;
}

declare global {
  interface Window {
    __ALERT_FIVE__?: DebugApi;
  }
}

export function startApp(doc: Document, options: GameOptions): void {
  const renderer = createRenderer(requireElement(doc, 'view', HTMLCanvasElement));
  const hud = createHud(doc);

  let seed = options.seed;
  let world = createWorld(seed);
  let mode: AppMode = 'title';

  const setMode = (next: AppMode): void => {
    mode = next;
    screens.show(next === 'playing' ? null : next);
    hud.setVisible(next !== 'title');
  };

  /** Starts a new flight from the title screen. */
  const launch = (): void => {
    if (mode !== 'title') return;
    // A seed from the URL replays the same flight every time. Otherwise each
    // flight gets a fresh one.
    if (!options.seedFromUrl) {
      seed = randomSeed();
    }
    world = createWorld(seed);
    screens.setSeed(seed);
    keyboard.resetLever(CRUISE_THROTTLE);
    renderer.reset();
    setMode('playing');
  };

  const pause = (): void => {
    if (mode === 'playing') setMode('paused');
  };

  const resume = (): void => {
    if (mode === 'paused') setMode('playing');
  };

  const screens = createScreens(doc, { onLaunch: launch, onResume: resume });

  const keyboard = createKeyboard(window, (action) => {
    if (action === 'confirm') {
      if (mode === 'title') launch();
      else resume();
    } else if (mode === 'playing') {
      pause();
    } else {
      resume();
    }
  });

  window.addEventListener('resize', () => {
    renderer.resize();
  });

  // Nobody can fly a jet they cannot see. Automated runs keep going.
  doc.addEventListener('visibilitychange', () => {
    if (doc.hidden && !options.autopilot) pause();
  });

  window.__ALERT_FIVE__ = Object.freeze({
    seed: () => seed,
    mode: () => mode,
    state: () => structuredClone(world),
  });

  const loop = createLoop(
    {
      update() {
        if (mode === 'paused') return;
        const pilotFlies = mode === 'title' || options.autopilot;
        step(world, pilotFlies ? autopilot(world) : keyboard.sample(DT));
      },
      render(alpha, frameSeconds) {
        // While paused the world must not appear to creep forward.
        renderer.draw(world, mode === 'paused' ? 0 : alpha, frameSeconds);
        hud.update(world);
      },
    },
    options.timeScale,
  );

  renderer.resize();
  screens.setSeed(seed);
  setMode('title');
  if (options.autopilot) {
    launch();
  }
  loop.start();
}
