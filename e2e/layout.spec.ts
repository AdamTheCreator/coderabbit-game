import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { snapshot, watchForProblems } from './support';

interface Box {
  name: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Window sizes from a small phone to a desktop: on both sides of each change
 * of layout, and inside the ranges where the panels, at their widest, did not
 * fit before those changes were moved.
 */
const SIZES = [
  { width: 320, height: 568 },
  { width: 375, height: 667 },
  { width: 440, height: 700 },
  { width: 480, height: 640 },
  { width: 481, height: 640 },
  { width: 600, height: 700 },
  { width: 900, height: 600 },
  { width: 980, height: 700 },
  { width: 981, height: 700 },
  { width: 1280, height: 720 },
];

/**
 * Where each part of the HUD is when it has the most to fit in at once: a
 * long wave announcement, the stall warning, the word for a pickup, every
 * hull pip that armour can add, and both boosts running.
 *
 * They are switched on by hand, measured in the same call (before the game's
 * next frame takes them down again) and then put back. What is being tested
 * is the layout, not when the game shows them.
 */
function hudBoxes(page: Page): Promise<Box[]> {
  return page.evaluate(() => {
    const part = (testId: string): HTMLElement => {
      const element = document.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
      if (!element) throw new Error(`no element with data-testid="${testId}"`);
      return element;
    };
    const banner = part('hud-banner');
    const warning = part('hud-warning');
    const notice = part('hud-notice');
    const pips = [...part('hud-combat').querySelectorAll<HTMLElement>('.pip')];
    const boosts = [part('hud-twin-row'), part('hud-agility-row')];
    const before = {
      words: banner.textContent,
      bannerHidden: banner.hidden,
      warningHidden: warning.hidden,
      notice: notice.textContent,
      noticeHidden: notice.hidden,
      pipsHidden: pips.map((pip) => pip.hidden),
      boostsHidden: boosts.map((row) => row.hidden),
    };
    banner.textContent = 'WAVE 12 CLEARED';
    banner.hidden = false;
    warning.hidden = false;
    notice.textContent = 'ARMOUR +1';
    notice.hidden = false;
    // Both fly in. Measure them where they come to rest.
    banner.style.animation = 'none';
    notice.style.animation = 'none';
    for (const pip of pips) pip.hidden = false;
    for (const row of boosts) row.hidden = false;

    const names = [
      'hud-flight',
      'hud-combat',
      'hud-banner',
      'hud-warning',
      'hud-notice',
      'hud-hint',
    ];
    const boxes = names.map((name) => {
      const { left, top, right, bottom } = part(name).getBoundingClientRect();
      return { name, left, top, right, bottom };
    });

    banner.textContent = before.words;
    banner.hidden = before.bannerHidden;
    banner.style.animation = '';
    warning.hidden = before.warningHidden;
    notice.textContent = before.notice;
    notice.hidden = before.noticeHidden;
    notice.style.animation = '';
    pips.forEach((pip, index) => {
      pip.hidden = before.pipsHidden[index] ?? false;
    });
    boosts.forEach((row, index) => {
      row.hidden = before.boostsHidden[index] ?? true;
    });
    return boxes;
  });
}

test('no part of the HUD covers another, or runs off the screen, at any window size', async ({
  page,
}) => {
  const problems = watchForProblems(page);
  await page.goto('/?seed=1&autopilot=1');
  await expect.poll(async () => (await snapshot(page)).mode).toBe('playing');
  await expect(page.getByTestId('hud-flight')).toBeVisible();

  for (const size of SIZES) {
    await page.setViewportSize(size);
    const boxes = await hudBoxes(page);
    const at = `${size.width}x${size.height}`;

    const offScreen = boxes
      .filter(
        (box) => box.left < 0 || box.top < 0 || box.right > size.width || box.bottom > size.height,
      )
      .map((box) => box.name);
    expect(offScreen, `off the screen at ${at}`).toEqual([]);

    const covering: string[] = [];
    boxes.forEach((a, index) => {
      for (const b of boxes.slice(index + 1)) {
        const apart =
          a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
        if (!apart) covering.push(`${a.name} and ${b.name}`);
      }
    });
    expect(covering, `covering each other at ${at}`).toEqual([]);
  }

  expect(problems).toEqual([]);
});
