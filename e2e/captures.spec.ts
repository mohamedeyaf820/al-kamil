import { test, type Page } from '@playwright/test';
import { install } from './mock.ts';

/** Captures de tous les écrans. Lancer avec CAPTURES=<dossier> npx playwright test captures --project=mobile */
const dir = process.env.CAPTURES;
test.use({ trace: 'off', deviceScaleFactor: 1, isMobile: false, actionTimeout: 10_000 });
test.skip(!dir, 'Définir CAPTURES pour enregistrer les captures');

const widths = [375, 820, 1280];
const open = async (page: Page) => {
  await page.getByRole('article').filter({ hasText: 'Khatm Famille Teranga' }).getByRole('button', { name: /^Ouvrir/ }).click();
  await page.getByRole('button', { name: 'Paramètres' }).waitFor();
};
const tab = (page: Page, name: string) => page.getByRole('navigation').getByRole('button', { name: new RegExp(name) }).and(page.locator(':visible')).first().click();

const screens: Record<string, (page: Page) => Promise<void>> = {
  hub: async () => {},
  tableau: open,
  lecteurs: async (p) => { await open(p); await tab(p, '^Lecteurs'); },
  rappels: async (p) => { await open(p); await tab(p, 'Rappels'); },
  historique: async (p) => { await open(p); await tab(p, '^Historique'); },
  reglages: async (p) => { await open(p); await p.getByRole('button', { name: 'Paramètres' }).click(); },
  notifications: async (p) => { await p.getByRole('button', { name: /^Notifications/ }).click(); },
  creer: async (p) => { await p.getByRole('button', { name: 'Créer un Khatm' }).first().click(); },
  cloture: async (p) => { await open(p); await p.getByRole('button', { name: /^Clôturer/ }).click(); },
};

for (const width of widths) {
  for (const [name, go] of Object.entries(screens)) {
    test(`${name} ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
      await install(page);
      await page.goto('/');
      await page.getByText('Khatm Famille Teranga').first().waitFor();
      await go(page);
      await page.waitForTimeout(500);
      const modal = await page.getByRole('dialog').count();
      await page.screenshot({ path: `${dir}/${name}-${width}.png`, fullPage: !modal });
    });
  }
  test(`connexion ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
    await install(page, { signedIn: false });
    await page.goto('/');
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${dir}/connexion-${width}.png` });
  });
}
