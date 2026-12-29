import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

/**
 * Smoke tests: does the real, built game start, fly and pause?
 *
 * They read the game through `window.__ALERT_FIVE__` (see src/game/app.ts)
 * and the HUD's page elements, never through pixels.
 */

/** Collects anything the page reports as broken, so a test can insist there was nothing. */
function watchForProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(`uncaught: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console.error: ${message.text()}`);
  });
  return problems;
}

function snapshot(page: Page) {
  return page.evaluate(() => {
    const api = window.__ALERT_FIVE__;
    if (!api) throw new Error('window.__ALERT_FIVE__ is missing');
    return { mode: api.mode(), seed: api.seed(), world: api.state() };
  });
}

test('shows the title screen while the demo pilot flies behind it', async ({ page }) => {
  const problems = watchForProblems(page);
  await page.goto('/?seed=7');

  await expect(page.getByRole('heading', { name: 'ALERT FIVE' })).toBeVisible();
  await expect(page.getByTestId('button-launch')).toBeVisible();
  await expect(page.getByTestId('hud-flight')).toBeHidden();

  expect((await snapshot(page)).mode).toBe('title');
  await expect.poll(async () => (await snapshot(page)).world.tick).toBeGreaterThan(30);

  expect(problems).toEqual([]);
});

test('launches, answers the controls and pauses', async ({ page }) => {
  const problems = watchForProblems(page);
  await page.goto('/?seed=7');

  await page.keyboard.press('Enter');
  await expect(page.getByTestId('screen-title')).toBeHidden();
  await expect(page.getByTestId('hud-flight')).toBeVisible();

  const start = await snapshot(page);
  expect(start.mode).toBe('playing');
  expect(start.seed).toBe(7);

  // The instruments show live, sensible numbers.
  await expect(page.getByTestId('hud-speed')).toHaveText(/^\d{3}$/);
  await expect(page.getByTestId('hud-heading')).toHaveText(/^\d{3}$/);
  const speed = Number(await page.getByTestId('hud-speed').textContent());
  expect(speed).toBeGreaterThanOrEqual(120);
  expect(speed).toBeLessThanOrEqual(420);

  // Right stick turns right.
  await page.keyboard.down('KeyD');
  await expect.poll(async () => (await snapshot(page)).world.player.turnRate).toBeGreaterThan(1);
  await page.keyboard.up('KeyD');
  await expect
    .poll(async () => Math.abs((await snapshot(page)).world.player.turnRate))
    .toBeLessThan(0.01);

  // Throttle back and the engine winds down.
  await page.keyboard.down('KeyS');
  await expect.poll(async () => (await snapshot(page)).world.player.throttle).toBeLessThan(0.3);
  await page.keyboard.up('KeyS');

  // Pause freezes the simulation and shows the seed for bug reports.
  await page.keyboard.press('KeyP');
  await expect(page.getByTestId('screen-paused')).toBeVisible();
  await expect(page.getByTestId('seed-value')).toHaveText('7');
  const frozen = (await snapshot(page)).world.tick;
  await page.waitForTimeout(300);
  expect((await snapshot(page)).world.tick).toBe(frozen);

  // Resume picks up where it left off.
  await page.keyboard.press('KeyP');
  await expect(page.getByTestId('screen-paused')).toBeHidden();
  await expect.poll(async () => (await snapshot(page)).world.tick).toBeGreaterThan(frozen);

  expect(problems).toEqual([]);
});

test('the Launch and Resume buttons work with the mouse', async ({ page }) => {
  const problems = watchForProblems(page);
  await page.goto('/?seed=3');

  await page.getByTestId('button-launch').click();
  await expect.poll(async () => (await snapshot(page)).mode).toBe('playing');

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('screen-paused')).toBeVisible();
  await page.getByTestId('button-resume').click();
  await expect.poll(async () => (await snapshot(page)).mode).toBe('playing');

  expect(problems).toEqual([]);
});

test('autopilot mode skips the title screen and can fast-forward', async ({ page }) => {
  const problems = watchForProblems(page);
  await page.goto('/?seed=99&autopilot=1&timescale=8');

  await expect(page.getByTestId('screen-title')).toBeHidden();
  const start = await snapshot(page);
  expect(start.mode).toBe('playing');
  expect(start.seed).toBe(99);

  // Ten simulated seconds should take well under ten real ones at 8x.
  await expect
    .poll(async () => (await snapshot(page)).world.tick, { timeout: 5000 })
    .toBeGreaterThan(600);

  expect(problems).toEqual([]);
});
