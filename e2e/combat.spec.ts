import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { snapshot, watchForProblems } from './support';

/*
 * Combat, end to end: bandits arrive, shots land, the score is kept, pickups
 * are collected, a flight ends, and the same seed replays the same flight.
 *
 * These fast-forward the simulation (`timescale`) and use fixed seeds, so
 * each takes a few seconds and plays out the same way every time.
 */

/** Text of the HUD and the world it describes, read in one go so the game cannot move on between. */
function hudAndWorld(page: Page) {
  return page.evaluate(() => {
    const api = window.__ALERT_FIVE__;
    if (!api) throw new Error('window.__ALERT_FIVE__ is missing');
    const text = (testId: string): string =>
      document.querySelector(`[data-testid="${testId}"]`)?.textContent ?? '';
    const count = (selector: string): number => document.querySelectorAll(selector).length;
    const notice = document.querySelector<HTMLElement>('[data-testid="hud-notice"]');
    return {
      world: api.state(),
      score: text('hud-score'),
      wave: text('hud-wave'),
      bandits: text('hud-bandits'),
      hull: text('hud-hull'),
      shield: text('hud-shield'),
      hullPips: count('#hud-hull-pips .pip:not([hidden])'),
      hullPipsLit: count('#hud-hull-pips .pip-on'),
      shieldPipsLit: count('#hud-shield-pips .pip-on'),
      /** The word for a pickup just collected, or '' when none is showing. */
      notice: notice && !notice.hidden ? (notice.textContent ?? '') : '',
    };
  });
}

/** What the "shot down" screen says. */
async function results(page: Page) {
  return {
    score: await page.getByTestId('over-score').textContent(),
    wave: await page.getByTestId('over-wave').textContent(),
    kills: await page.getByTestId('over-kills').textContent(),
    seed: await page.getByTestId('over-seed').textContent(),
  };
}

test('bandits arrive, get shot down, and the HUD keeps score', async ({ page }) => {
  const problems = watchForProblems(page);
  await page.goto('/?seed=5&autopilot=1&timescale=16');

  await expect
    .poll(async () => (await snapshot(page)).world.kills, { timeout: 15_000 })
    .toBeGreaterThan(0);

  const reading = await hudAndWorld(page);
  expect(reading.world.wave).toBeGreaterThanOrEqual(1);
  expect(reading.world.score).toBeGreaterThanOrEqual(reading.world.kills * 100);
  expect(reading.score).toBe(String(reading.world.score));
  expect(reading.wave).toBe(String(reading.world.wave));
  expect(reading.bandits).toBe(String(reading.world.bandits.length));
  expect(reading.hull).toBe(String(reading.world.player.hp));
  expect(reading.shield).toBe(String(reading.world.player.shield));

  expect(problems).toEqual([]);
});

test('the jet collects what a downed bandit leaves behind, and the HUD shows it', async ({
  page,
}) => {
  const problems = watchForProblems(page);
  // The first wave is a single bandit, and the last bandit of a wave always leaves a pickup.
  await page.goto('/?seed=5&autopilot=1&timescale=2');

  // The word for it is only up for a moment, so look often.
  await expect
    .poll(async () => (await hudAndWorld(page)).notice, { intervals: [100], timeout: 20_000 })
    .toMatch(/^(REPAIR|ARMOUR \+1|SHIELD)$/);

  const reading = await hudAndWorld(page);
  const { player } = reading.world;
  // A kill, a wave cleared and a pickup collected.
  expect(reading.world.score).toBeGreaterThanOrEqual(100 + 250 + 50);
  expect(reading.score).toBe(String(reading.world.score));
  // Whatever it was, the HUD and the simulation agree about the jet.
  expect(reading.hull).toBe(String(player.hp));
  expect(reading.hullPips).toBe(player.maxHp);
  expect(reading.hullPipsLit).toBe(player.hp);
  expect(reading.shield).toBe(String(player.shield));
  expect(reading.shieldPipsLit).toBe(player.shield);

  expect(problems).toEqual([]);
});

test('being shot down ends the flight, and the same seed replays it exactly', async ({ page }) => {
  const problems = watchForProblems(page);
  // Nobody touches the stick: the jet flies straight until the bandits get it.
  await page.goto('/?seed=3&timescale=16');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await snapshot(page)).mode, { timeout: 20_000 }).toBe('over');

  await expect(page.getByTestId('screen-over')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'SHOT DOWN' })).toBeVisible();
  await expect(page.getByTestId('hud-hull')).toHaveText('0');
  const first = await snapshot(page);
  const firstResults = await results(page);
  expect(first.world.player.hp).toBe(0);
  expect(firstResults).toEqual({
    score: String(first.world.score),
    wave: String(first.world.wave),
    kills: String(first.world.kills),
    seed: '3',
  });

  // The fire key must not start a new flight: a pilot going down is usually still holding it.
  await page.keyboard.press('Space');
  expect((await snapshot(page)).mode).toBe('over');

  // Enter does.
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('screen-over')).toBeHidden();
  await expect.poll(async () => (await snapshot(page)).world.tick).toBeLessThan(first.world.tick);

  // Same seed, same (absent) inputs: the second flight ends in exactly the same place.
  await expect.poll(async () => (await snapshot(page)).mode, { timeout: 20_000 }).toBe('over');
  const second = await snapshot(page);
  expect(second.world.player).toEqual(first.world.player);
  expect(await results(page)).toEqual(firstResults);

  // The button starts another flight as well.
  await page.getByTestId('button-again').click();
  await expect.poll(async () => (await snapshot(page)).mode).toBe('playing');

  expect(problems).toEqual([]);
});

test('the demo starts again after the demo pilot is shot down', async ({ page }) => {
  const problems = watchForProblems(page);
  // A seed on which the demo pilot does not last long, pickups and all.
  await page.goto('/?seed=37&timescale=16');

  // Checked on every frame, because the wreck is only on screen for a moment at this speed.
  // The tick is read in the same look at the page that sees the wreck: a second look could
  // come after the restart, and would then read the new world's tick.
  const wreck = await page.waitForFunction(
    () => {
      const world = window.__ALERT_FIVE__?.state();
      return world?.player.hp === 0 ? { tick: world.tick } : null;
    },
    null,
    { timeout: 20_000 },
  );
  const { tick: wreckedAt } = (await wreck.jsonValue()) as { tick: number };

  await expect.poll(async () => (await snapshot(page)).world.tick).toBeLessThan(wreckedAt);
  const fresh = await snapshot(page);
  expect(fresh.mode).toBe('title');
  expect(fresh.world.player.hp).toBeGreaterThan(0);
  await expect(page.getByTestId('button-launch')).toBeVisible();

  expect(problems).toEqual([]);
});
