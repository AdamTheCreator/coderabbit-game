import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { snapshot, watchForProblems } from './support';

/*
 * Combat, end to end: bandits arrive, shots land, the score is kept, pickups
 * are collected, boosts run their time, missiles leave their rails, a flight
 * ends, and the same seed replays the same flight.
 *
 * These fast-forward the simulation (`timescale`) and use fixed seeds, so
 * each takes a few seconds and plays out the same way every time.
 */

/** Simulation ticks in a second. */
const TICKS_PER_SECOND = 60;
/** How long a boost lasts, in ticks. */
const BOOST_TICKS = 12 * TICKS_PER_SECOND;
const BOOSTS = ['twin', 'agility'] as const;

/** Text of the HUD and the world it describes, read in one go so the game cannot move on between. */
function hudAndWorld(page: Page) {
  return page.evaluate(() => {
    const api = window.__ALERT_FIVE__;
    if (!api) throw new Error('window.__ALERT_FIVE__ is missing');
    const text = (testId: string): string =>
      document.querySelector(`[data-testid="${testId}"]`)?.textContent ?? '';
    const count = (selector: string): number => document.querySelectorAll(selector).length;
    const notice = document.querySelector<HTMLElement>('[data-testid="hud-notice"]');
    /** One boost's row: whether it is showing, the seconds it says are left, and how full its bar is. */
    const boost = (kind: string) => {
      const row = document.querySelector<HTMLElement>(`[data-testid="hud-${kind}-row"]`);
      const bar = row?.querySelector<HTMLElement>('.bar-fill');
      return {
        showing: row ? !row.hidden : false,
        seconds: text(`hud-${kind}`),
        bar: bar?.style.width ?? '',
      };
    };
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
      missiles: text('hud-missiles'),
      missilePipsLit: count('#hud-missile-pips .pip-on'),
      /** The word for a pickup just collected, or '' when none is showing. */
      notice: notice && !notice.hidden ? (notice.textContent ?? '') : '',
      boosts: { twin: boost('twin'), agility: boost('agility') },
    };
  });
}

type Reading = Awaited<ReturnType<typeof hudAndWorld>>;

/** Looks at the game often until `wanted` is true of what it sees, and returns that look. */
async function lookUntil(
  page: Page,
  wanted: (reading: Reading) => boolean,
  timeout: number,
): Promise<Reading> {
  let latest: Reading | undefined;
  await expect
    .poll(
      async () => {
        latest = await hudAndWorld(page);
        return wanted(latest);
      },
      { intervals: [100], timeout },
    )
    .toBe(true);
  if (!latest) throw new Error('the game was never looked at');
  return latest;
}

/** Checks that the HUD's boost rows say what the simulation says about the jet's boosts. */
function expectBoostRowsToMatch(reading: Reading): void {
  for (const kind of BOOSTS) {
    const left = reading.world.player.boosts[kind];
    const row = reading.boosts[kind];
    expect(row.showing, `${kind} row showing`).toBe(left > 0);
    if (left === 0) continue;
    expect(row.seconds, `${kind} seconds`).toBe(String(Math.ceil(left / TICKS_PER_SECOND)));
    expect(row.bar, `${kind} bar`).toBe(`${Math.round((left / BOOST_TICKS) * 100)}%`);
  }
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
  expect(reading.missiles).toBe(String(reading.world.player.missiles));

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
    .toMatch(/^(REPAIR|ARMOUR \+1|SHIELD|TWIN CANNON|AGILITY|MISSILES)$/);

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
  expect(reading.missiles).toBe(String(player.missiles));
  expect(reading.missilePipsLit).toBe(player.missiles);
  expectBoostRowsToMatch(reading);

  expect(problems).toEqual([]);
});

test('a boost shows on the HUD while it runs, counts down, and goes when it is spent', async ({
  page,
}) => {
  const problems = watchForProblems(page);
  // On this seed the pilot collects a twin cannon and then agility in the first ten seconds,
  // and no other boost for the rest of the first minute.
  await page.goto('/?seed=458&autopilot=1&timescale=3');

  const none = await hudAndWorld(page);
  expect(none.world.player.boosts).toEqual({ twin: 0, agility: 0 });
  expectBoostRowsToMatch(none);

  // The twin cannon comes first. The word for it is only up for a moment.
  const twin = await lookUntil(page, ({ notice }) => notice === 'TWIN CANNON', 15_000);
  expect(twin.world.player.boosts.twin).toBeGreaterThan(0);
  expect(twin.world.player.boosts.agility).toBe(0);
  expectBoostRowsToMatch(twin);

  // Agility follows while the twin cannon is still running.
  const both = await lookUntil(page, ({ notice }) => notice === 'AGILITY', 15_000);
  expect(both.world.player.boosts.twin).toBeGreaterThan(0);
  expect(both.world.player.boosts.agility).toBeGreaterThan(0);
  expectBoostRowsToMatch(both);
  // The twin cannon was collected first, so it has less time left.
  expect(Number(both.boosts.twin.seconds)).toBeLessThan(Number(both.boosts.agility.seconds));

  // A little later both have run down, on the HUD as in the simulation.
  const later = await lookUntil(
    page,
    ({ world }) =>
      world.player.boosts.twin > 0 &&
      world.player.boosts.twin < both.world.player.boosts.twin - TICKS_PER_SECOND,
    15_000,
  );
  expectBoostRowsToMatch(later);
  expect(Number(later.boosts.twin.seconds)).toBeLessThan(Number(both.boosts.twin.seconds));

  const spent = await lookUntil(
    page,
    ({ world }) => world.player.boosts.twin === 0 && world.player.boosts.agility === 0,
    15_000,
  );
  expect(spent.world.player.hp).toBeGreaterThan(0);
  expectBoostRowsToMatch(spent);

  expect(problems).toEqual([]);
});

test('the pilot sends its missiles after bandits, and the HUD counts them off the rails', async ({
  page,
}) => {
  const problems = watchForProblems(page);
  // On this seed the pilot has sent both of the missiles it took off with a quarter of a
  // minute in, and collects no more in the first minute.
  await page.goto('/?seed=13&autopilot=1&timescale=2');

  // Once the world has taken a step, the HUD has been drawn from it.
  const start = await lookUntil(page, ({ world }) => world.tick > 0, 5_000);
  expect(start.world.player.missiles).toBeGreaterThan(0);
  expect(start.world.missiles).toEqual([]);
  expect(start.missiles).toBe(String(start.world.player.missiles));
  expect(start.missilePipsLit).toBe(start.world.player.missiles);
  await expect(page.getByTestId('hud-missiles')).toHaveClass(/is-armed/);

  // A missile is in the air for a second or so: look often.
  const flying = await lookUntil(page, ({ world }) => world.missiles.length > 0, 20_000);
  expect(flying.world.player.missiles).toBeLessThan(start.world.player.missiles);
  expect(flying.missiles).toBe(String(flying.world.player.missiles));
  expect(flying.missilePipsLit).toBe(flying.world.player.missiles);
  // Each one is after a bandit that is in the sky.
  const inTheSky = flying.world.bandits.map((bandit) => bandit.id);
  for (const missile of flying.world.missiles) {
    expect(inTheSky).toContain(missile.targetId);
  }

  const empty = await lookUntil(page, ({ world }) => world.player.missiles === 0, 20_000);
  expect(empty.missiles).toBe('0');
  expect(empty.missilePipsLit).toBe(0);
  await expect(page.getByTestId('hud-missiles')).not.toHaveClass(/is-armed/);
  // They were not wasted: the pilot only sends one when it is outnumbered.
  expect(empty.world.kills).toBeGreaterThanOrEqual(2);
  expect(empty.world.player.hp).toBeGreaterThan(0);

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
  // A seed on which the demo pilot does not last long, pickups, boosts and missiles and all.
  await page.goto('/?seed=173&timescale=16');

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
