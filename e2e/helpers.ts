import { expect, type Page } from '@playwright/test';

export const STORAGE_KEY = 'brightnest.v3';

/** Seeds the device data before the app starts (skips onboarding). */
export async function seed(page: Page, data: unknown) {
  await page.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [STORAGE_KEY, JSON.stringify(data)] as const);
}

export const child = (overrides: Record<string, unknown> = {}) => ({
  id: 'sami', name: 'Sami', avatar: '🦁', birthYear: new Date().getFullYear() - 6, languages: ['fr'],
  tracks: { ar: 'reading', en: 'oral', fr: 'reading' }, bandOverride: null, showMarks: true, instructions: 'target',
  dailyMinutes: 0, unlockAll: false, createdAt: '2026-12-25T00:00:00.000Z', ...overrides
});

export const appData = (children: unknown[], parent: Record<string, unknown> = { uiLang: 'fr', pin: null }) =>
  ({ version: 1, parent, children, progress: {} });

/** Answers the parent gate multiplication. */
export async function openParentArea(page: Page) {
  await page.getByRole('button', { name: 'Espace parent' }).click();
  const question = await page.locator('.gate-question').textContent();
  const [a, b] = question!.match(/\d+/g)!.map(Number);
  for (const digit of String(a * b)) await page.locator('.keypad').getByRole('button', { name: digit, exact: true }).click();
  await page.locator('.keypad').getByRole('button', { name: 'OK' }).click();
  await expect(page.getByRole('tablist')).toBeVisible();
}

/** Plays the current lesson like a child who tries answers until the right one, up to the celebration screen. */
export async function playLesson(page: Page) {
  for (let step = 0; step < 300; step++) {
    if (await page.locator('.celebration').count()) return;
    const pins = page.locator('.geo-map-game .map-pin:not([disabled])');
    const options = page.locator('.option:not([disabled])');
    const answers = await pins.count() ? pins : options;
    if (await answers.count()) {
      const round = `${await page.locator('.game').getAttribute('class')}${await page.locator('.round-count').textContent()}`;
      await answers.first().click({ force: true });
      if (await page.locator('.option.right, .map-pin.right').count()) {
        await page.waitForFunction(previous => {
          const game = document.querySelector('.game');
          return !game || `${game.getAttribute('class')}${document.querySelector('.round-count')?.textContent}` !== previous;
        }, round, { timeout: 15_000 });
      }
      continue;
    }
    const tiles = page.locator('.tile:not([disabled])');
    if (await tiles.count()) {
      const before = await page.locator('.spelled').textContent();
      const count = await tiles.count();
      for (let index = 0; index < count; index++) {
        await page.locator('.tile:not([disabled])').nth(index).click({ force: true });
        if (await page.locator('.spelled').textContent() !== before) break;
      }
      await page.waitForTimeout(100);
      continue;
    }
    if (await page.locator('.next-big').count()) {
      await page.locator('.next-big').click();
      continue;
    }
    await page.waitForTimeout(250);
  }
  throw new Error('The lesson did not reach the celebration screen');
}
