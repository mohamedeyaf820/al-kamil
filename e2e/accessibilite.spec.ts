import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './mock';

const openAt = (url: string, button?: string | RegExp) => async (page: Page) => {
  await page.goto(url);
  if (button) await page.getByRole('button', { name: button }).first().click();
};
const K = '/?khatm=c-1';

const SCREENS: Record<string, (page: Page) => Promise<void>> = {
  accueil: openAt('/', undefined),
  tableau: openAt(K),
  liste: openAt(K, 'Vue liste'),
  lecteurs: openAt(`${K}&vue=lecteurs`),
  rappels: openAt(`${K}&vue=rappels`),
  historique: openAt(`${K}&vue=historique`),
  juz: openAt(K, 'Juz 5, voir le détail'),
  reserver: openAt(K, 'Prendre plusieurs juz'),
  cloture: openAt(K, /^Clôturer/),
  reglages: openAt(K, /Paramètres/),
  notifications: openAt('/', /^Notifications/),
  creer: openAt('/', 'Créer un Khatm'),
  superadmin: openAt('/', 'Back-office'),
};

async function check(page: Page) {
  // Position de départ : une cible à demi cachée sous la barre du bas n'est pas un défaut
  await page.evaluate(() => window.scrollTo(0, 0));
  // Les ouvertures sont animées : on attend la fin pour mesurer les vraies couleurs
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null))));
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((v) => `${v.id} : ${v.nodes.slice(0, 4).map((n) => `${n.target} ${n.any[0]?.message ?? ''}`).join(' | ')}`)).toEqual([]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, 'débordement horizontal').toBeLessThanOrEqual(0);
}

for (const [name, open] of Object.entries(SCREENS)) {
  test(`accessibilité : ${name}`, async ({ page, mock }) => {
    mock.superAdmin = name === 'superadmin';
    await open(page);
    await expect(page.getByRole('heading').first()).toBeVisible();
    await check(page);
  });
}

test.describe('sans session', () => {
  test.use({ signedIn: false });
  test('accessibilité : connexion', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Al-Kamil' })).toBeVisible();
    await check(page);
  });
});

test('clavier : la fenêtre garde le focus, Échap ferme et rend le focus', async ({ page }) => {
  await page.goto(K);
  const opener = page.getByRole('button', { name: 'Juz 5, voir le détail' });
  await opener.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 15; i++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();

  await page.goto('/');
  const create = page.getByRole('button', { name: 'Créer un Khatm' });
  await create.click();
  await expect(page.getByLabel('Nom du Khatm')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(create).toBeFocused();
});
