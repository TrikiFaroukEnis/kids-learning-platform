import { expect, test } from '@playwright/test';
import { appData, child, openParentArea, playLesson, seed } from './helpers';

test('first launch: the parent sets up the app and creates a child profile', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Français' }).click();
  await page.getByRole('button', { name: 'Passer' }).click();
  await page.getByLabel('Prénom').fill('Yasmine');
  await page.getByRole('checkbox', { name: 'Français' }).check();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByRole('heading', { name: 'Qui joue ?' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Yasmine' })).toBeVisible();
});

test('a child plays a whole French lesson and earns stars', async ({ page }) => {
  await seed(page, appData([child()]));
  await page.goto('./');
  await page.getByRole('button', { name: 'Sami' }).click();
  await page.getByRole('button', { name: 'Les animaux 1', exact: true }).click();
  await playLesson(page);
  await expect(page.locator('.celebration .stars .star.on')).not.toHaveCount(0);
  await page.getByRole('button', { name: 'Carte' }).click();
  await expect(page.getByRole('button', { name: 'Les animaux 2', exact: true })).not.toHaveClass(/locked/);
});

test('a child who learns French and Spanish picks Spanish and plays a lesson', async ({ page }) => {
  await seed(page, appData([child({ languages: ['fr', 'es'], tracks: { ar: 'reading', en: 'oral', fr: 'reading', es: 'reading' } })]));
  await page.goto('./');
  await page.getByRole('button', { name: 'Sami' }).click();
  await page.getByRole('button', { name: /Español/ }).click();
  await page.getByRole('button', { name: 'Los animales 1', exact: true }).click();
  await playLesson(page);
  await expect(page.locator('.celebration .stars .star.on')).not.toHaveCount(0);
});

test('a 9-year-old reads a story, answers with pictures and puts the words back in order', async ({ page }) => {
  await seed(page, appData([child({ birthYear: new Date().getFullYear() - 9 })]));
  await page.goto('./');
  await page.getByRole('button', { name: 'Sami' }).click();
  await expect(page.locator('.world-title').first()).toContainText('Les histoires');
  await page.locator('.world').first().locator('.lesson-node').first().click();
  await expect(page.locator('.story-page')).toBeVisible();
  await playLesson(page);
  await expect(page.locator('.celebration .stars .star.on')).not.toHaveCount(0);
});

test('the parent area is protected by a question, then by the PIN once set', async ({ page }) => {
  await seed(page, appData([child()]));
  await page.goto('./');
  await page.getByRole('button', { name: 'Espace parent' }).click();
  await page.locator('.keypad').getByRole('button', { name: '1', exact: true }).click();
  await page.locator('.keypad').getByRole('button', { name: 'OK' }).click();
  await expect(page.getByRole('alert')).toHaveText('Ce n’est pas ça, réessayez.');
  await page.getByRole('button', { name: 'Retour' }).click();

  await openParentArea(page);
  await page.getByRole('tab', { name: /Réglages/ }).click();
  await page.getByRole('button', { name: 'Définir un code' }).click();
  for (const digit of '2468') await page.locator('.keypad').getByRole('button', { name: digit, exact: true }).click();
  await page.locator('.keypad').getByRole('button', { name: 'OK' }).click();
  await page.getByRole('button', { name: 'Retour aux enfants' }).click();

  await page.getByRole('button', { name: 'Espace parent' }).click();
  await expect(page.getByText('Entrez le code parent')).toBeVisible();
  for (const digit of '2468') await page.locator('.keypad').getByRole('button', { name: digit, exact: true }).click();
  await page.locator('.keypad').getByRole('button', { name: 'OK' }).click();
  await expect(page.getByRole('tablist')).toBeVisible();
});

test('display settings apply high contrast and a larger interface', async ({ page }) => {
  await seed(page, appData([child()]));
  await page.goto('./');
  await openParentArea(page);
  await page.getByRole('tab', { name: /Réglages/ }).click();
  await page.getByRole('button', { name: 'Très grande' }).click();
  await page.getByRole('checkbox', { name: 'Contraste élevé' }).check();
  await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high');
  expect(await page.evaluate(() => getComputedStyle(document.body).zoom)).toBe('1.3');
});

test('Arabic is shown right to left with its own letters', async ({ page }) => {
  await seed(page, appData([child({ languages: ['ar'] })]));
  await page.goto('./');
  await page.getByRole('button', { name: 'Sami' }).click();
  await expect(page.locator('.world-title').first()).toContainText('الحروف');
  await expect(page.locator('.path').first()).toHaveAttribute('dir', 'rtl');
});

test('without any voice on the device, the instruction is written at the top without tapping', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'speechSynthesis', { value: undefined }));
  await seed(page, appData([child({ languages: ['ar'] })]));
  await page.goto('./');
  await page.getByRole('button', { name: 'Sami' }).click();
  await page.locator('.lesson-node').first().click();
  await expect(page.locator('.prompt-banner')).toContainText('حَرْفُ', { timeout: 5_000 });
  await page.waitForTimeout(6_000);
  await expect(page.locator('.prompt-banner')).toBeVisible();
});

test('a 9-year-old completes everyday dialogues', async ({ page }) => {
  await seed(page, appData([child({ birthYear: new Date().getFullYear() - 9, languages: ['en'], unlockAll: true })]));
  await page.goto('./');
  await page.getByRole('button', { name: 'Sami' }).click();
  await page.locator('.world', { hasText: 'Dialogues' }).locator('.lesson-node').first().click();
  await expect(page.locator('.dialogue-line')).toHaveCount(3);
  await playLesson(page);
  await expect(page.locator('.celebration')).toBeVisible();
});

test('a child explores Tunisia’s islands in the geography section and finds them on the map', async ({ page }) => {
  await seed(page, appData([child()]));
  await page.goto('./');
  await page.getByRole('button', { name: 'Sami' }).click();
  await page.getByRole('button', { name: 'Géographie' }).click();
  await page.getByRole('button', { name: 'Les îles de Tunisie 1', exact: true }).click();
  await expect(page.locator('.geo-card')).toContainText('Djerba');
  await playLesson(page);
  await expect(page.locator('.celebration .stars .star.on')).not.toHaveCount(0);
});

test('the whole app is cached for offline use', async ({ page }) => {
  await page.goto('./');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 15_000 });
  const cached = await page.evaluate(async () => {
    const [name] = await caches.keys();
    return (await (await caches.open(name)).keys()).map(request => new URL(request.url).pathname);
  });
  expect(cached).toContain('/brightnest/index.html');
  expect(cached.some(path => /\/assets\/index-.*\.js$/.test(path))).toBe(true);
  expect(cached.some(path => path.startsWith('/brightnest/images/emoji/'))).toBe(true);
});
