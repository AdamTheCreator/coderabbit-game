import { createKeyboard } from '../input/keyboard';
import { createRenderer } from '../render/renderer';
import { autopilot } from '../sim/autopilot';
import { CRUISE_THROTTLE, DT, ticks } from '../sim/config';
import type { World } from '../sim/types';
import { createWorld, isOver, step } from '../sim/world';
import { requireElement } from '../ui/dom';
import { createHud } from '../ui/hud';
import { createScreens } from '../ui/screens';
import { createLoop } from './loop';
import type { GameOptions } from './options';
import { randomSeed } from './seed';

/**
 * Where the app is, as opposed to where the simulated world is.
 * - title:   title screen up, the autopilot flies a demo in the background
 * - playing: the player (or `?autopilot=1`) flies
 * - paused:  the simulation is frozen
 * - over:    the jet was shot down; the results are on screen
 */
export type AppMode = 'title' | 'playing' | 'paused' | 'over';

/** How long the wreck is left on screen before the results cover it, in simulation ticks. */
const OVER_DELAY_TICKS = ticks(1.25);
/** How long after the demo pilot is shot down a new demo starts, in simulation ticks. */
const DEMO_RESTART_TICKS = ticks(4);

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
  /** Simulation steps since the jet was destroyed. */
  let ticksSinceDown = 0;

  const setMode = (next: AppMode): void => {
    mode = next;
    screens.show(next === 'playing' ? null : next);
    hud.setVisible(next !== 'title');
  };

  /** Builds a fresh world and shows it in the given mode. */
  const begin = (next: AppMode): void => {
    // A seed from the URL replays the same flight every time. Otherwise each
    // world gets a fresh one.
    if (!options.seedFromUrl) {
      seed = randomSeed();
    }
    world = createWorld(seed);
    ticksSinceDown = 0;
    screens.setSeed(seed);
    renderer.reset();
    hud.reset();
    setMode(next);
  };

  const startFlight = (): void => {
    keyboard.resetLever(CRUISE_THROTTLE);
    begin('playing');
  };

  /** Starts a flight from the title screen. */
  const launch = (): void => {
    if (mode === 'title') startFlight();
  };

  /** Starts another flight after being shot down. */
  const restart = (): void => {
    if (mode === 'over') startFlight();
  };

  const pause = (): void => {
    if (mode === 'playing') setMode('paused');
  };

  const resume = (): void => {
    if (mode === 'paused') setMode('playing');
  };

  const screens = createScreens(doc, { onLaunch: launch, onResume: resume, onRestart: restart });

  const keyboard = createKeyboard(window, (action) => {
    if (action === 'confirm') {
      if (mode === 'title') launch();
      else if (mode === 'paused') resume();
      else if (mode === 'over') restart();
    } else if (action === 'trigger') {
      launch();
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
        const events = step(world, pilotFlies ? autopilot(world) : keyboard.sample(DT));
        renderer.handle(events, world.tick);
        hud.handle(events, world.tick);

        // The world keeps running after the jet is destroyed, so the wreck,
        // the smoke and the departing bandits can be seen.
        if (!isOver(world)) return;
        ticksSinceDown += 1;
        if (mode === 'playing' && ticksSinceDown >= OVER_DELAY_TICKS) {
          screens.setResults({ score: world.score, wave: world.wave, kills: world.kills });
          setMode('over');
        } else if (mode === 'title' && ticksSinceDown >= DEMO_RESTART_TICKS) {
          // The demo pilot was shot down. Send up another.
          begin('title');
        }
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
