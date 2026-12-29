import { requireElement } from './dom';

/** A full-screen panel shown over the game. */
export type ScreenName = 'title' | 'paused' | 'over';

export interface ScreenHandlers {
  onLaunch(): void;
  onResume(): void;
  onRestart(): void;
}

/** How a flight ended, for the "shot down" screen. */
export interface FlightResults {
  score: number;
  wave: number;
  kills: number;
}

export interface Screens {
  /** Shows one screen and hides the others. Pass null to hide them all. */
  show(screen: ScreenName | null): void;
  /** Shows the seed of the current flight wherever a screen quotes it. */
  setSeed(seed: number): void;
  /** Fills in the "shot down" screen. */
  setResults(results: FlightResults): void;
}

export function createScreens(doc: Document, handlers: ScreenHandlers): Screens {
  const panels: Record<ScreenName, HTMLElement> = {
    title: requireElement(doc, 'screen-title', HTMLElement),
    paused: requireElement(doc, 'screen-paused', HTMLElement),
    over: requireElement(doc, 'screen-over', HTMLElement),
  };
  const seedValues = [
    requireElement(doc, 'seed-value', HTMLElement),
    requireElement(doc, 'over-seed', HTMLElement),
  ];
  const overScore = requireElement(doc, 'over-score', HTMLElement);
  const overWave = requireElement(doc, 'over-wave', HTMLElement);
  const overKills = requireElement(doc, 'over-kills', HTMLElement);

  requireElement(doc, 'button-launch', HTMLButtonElement).addEventListener(
    'click',
    handlers.onLaunch,
  );
  requireElement(doc, 'button-resume', HTMLButtonElement).addEventListener(
    'click',
    handlers.onResume,
  );
  requireElement(doc, 'button-again', HTMLButtonElement).addEventListener(
    'click',
    handlers.onRestart,
  );

  return {
    show(screen) {
      for (const [name, panel] of Object.entries(panels)) {
        const hide = name !== screen;
        // A button on a screen that is going away must not keep the keyboard:
        // the next press of Space would click it instead of firing the cannon.
        const focused = doc.activeElement;
        if (hide && focused instanceof HTMLElement && panel.contains(focused)) {
          focused.blur();
        }
        panel.hidden = hide;
      }
    },
    setSeed(seed) {
      for (const element of seedValues) {
        element.textContent = String(seed);
      }
    },
    setResults(results) {
      overScore.textContent = String(results.score);
      overWave.textContent = String(results.wave);
      overKills.textContent = String(results.kills);
    },
  };
}
