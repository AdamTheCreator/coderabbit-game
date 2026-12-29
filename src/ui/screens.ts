import { requireElement } from './dom';

/** A full-screen panel shown over the game. */
export type ScreenName = 'title' | 'paused';

export interface ScreenHandlers {
  onLaunch(): void;
  onResume(): void;
}

export interface Screens {
  /** Shows one screen and hides the others. Pass null to hide them all. */
  show(screen: ScreenName | null): void;
  /** Shows the seed of the current flight on the pause screen. */
  setSeed(seed: number): void;
}

export function createScreens(doc: Document, handlers: ScreenHandlers): Screens {
  const panels: Record<ScreenName, HTMLElement> = {
    title: requireElement(doc, 'screen-title', HTMLElement),
    paused: requireElement(doc, 'screen-paused', HTMLElement),
  };
  const launch = requireElement(doc, 'button-launch', HTMLButtonElement);
  const resume = requireElement(doc, 'button-resume', HTMLButtonElement);
  const seedValue = requireElement(doc, 'seed-value', HTMLElement);

  launch.addEventListener('click', handlers.onLaunch);
  resume.addEventListener('click', handlers.onResume);

  return {
    show(screen) {
      for (const [name, panel] of Object.entries(panels)) {
        panel.hidden = name !== screen;
      }
    },
    setSeed(seed) {
      seedValue.textContent = String(seed);
    },
  };
}
