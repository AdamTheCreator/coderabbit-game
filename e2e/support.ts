import type { Page } from '@playwright/test';

/*
 * Shared helpers for the browser tests. They read the game through
 * `window.__ALERT_FIVE__` (see src/game/app.ts) and the page's own elements,
 * never through pixels.
 */

/** Collects anything the page reports as broken, so a test can insist there was nothing. */
export function watchForProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(`uncaught: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console.error: ${message.text()}`);
  });
  return problems;
}

/** The app's mode, the seed and a copy of the simulated world, all from the same moment. */
export function snapshot(page: Page) {
  return page.evaluate(() => {
    const api = window.__ALERT_FIVE__;
    if (!api) throw new Error('window.__ALERT_FIVE__ is missing');
    return { mode: api.mode(), seed: api.seed(), world: api.state() };
  });
}

/** How many of the player's own cannon rounds are in the air. */
export async function playerRounds(page: Page): Promise<number> {
  const { world } = await snapshot(page);
  return world.bullets.filter((bullet) => bullet.team === 'player').length;
}
