import { expect, test } from '@playwright/test';
import { playerRounds, snapshot, watchForProblems } from './support';

/*
 * Smoke tests: does the real, built game start, fly, shoot, launch and pause?
 */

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

  // Space fires the cannon for as long as it is held.
  await page.keyboard.down('Space');
  await expect.poll(() => playerRounds(page)).toBeGreaterThan(0);
  await page.keyboard.up('Space');
  await expect.poll(() => playerRounds(page)).toBe(0);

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

test('F sends one missile for each press, however long it is held', async ({ page }) => {
  const problems = watchForProblems(page);
  await page.goto('/?seed=7');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await snapshot(page)).mode).toBe('playing');

  // A missile needs a bandit to go after: wait for the first one to arrive.
  await expect
    .poll(async () => (await snapshot(page)).world.bandits.length, { timeout: 10_000 })
    .toBeGreaterThan(0);
  const carried = (await snapshot(page)).world.player.missiles;
  expect(carried).toBeGreaterThanOrEqual(2);
  await expect(page.getByTestId('hud-missiles')).toHaveText(String(carried));

  await page.keyboard.down('KeyF');
  await expect.poll(async () => (await snapshot(page)).world.player.missiles).toBe(carried - 1);
  await expect(page.getByTestId('hud-missiles')).toHaveText(String(carried - 1));

  // The key stays down until the missile has run the bandit down. Checked on every frame,
  // so that the count is read at that moment, before the jet can collect what the bandit left.
  const kill = await page.waitForFunction(
    () => {
      const world = window.__ALERT_FIVE__?.state();
      return world && world.kills > 0 ? { carried: world.player.missiles } : null;
    },
    null,
    { timeout: 10_000 },
  );
  // No second missile left while the key was held.
  expect(await kill.jsonValue()).toEqual({ carried: carried - 1 });

  // Let go, and press again once there is something to send the next one after.
  await page.keyboard.up('KeyF');
  await expect
    .poll(async () => (await snapshot(page)).world.bandits.length, { timeout: 10_000 })
    .toBeGreaterThan(0);
  await page.keyboard.down('KeyF');
  await page.waitForFunction(
    () => (window.__ALERT_FIVE__?.state().missiles.length ?? 0) > 0,
    null,
    { timeout: 10_000 },
  );
  await page.keyboard.up('KeyF');

  expect(problems).toEqual([]);
});

test('the Launch and Resume buttons work with the mouse', async ({ page }) => {
  const problems = watchForProblems(page);
  await page.goto('/?seed=3');

  await page.getByTestId('button-launch').click();
  await expect.poll(async () => (await snapshot(page)).mode).toBe('playing');

  // The button that was clicked is gone, and must not swallow the fire key.
  await page.keyboard.down('Space');
  await expect.poll(() => playerRounds(page)).toBeGreaterThan(0);
  await page.keyboard.up('Space');

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('screen-paused')).toBeVisible();
  await page.getByTestId('button-resume').click();
  await expect.poll(async () => (await snapshot(page)).mode).toBe('playing');

  expect(problems).toEqual([]);
});

test('Space launches from the title screen too', async ({ page }) => {
  const problems = watchForProblems(page);
  await page.goto('/?seed=3');

  await page.keyboard.press('Space');
  await expect.poll(async () => (await snapshot(page)).mode).toBe('playing');
  await expect(page.getByTestId('screen-title')).toBeHidden();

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
