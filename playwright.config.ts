import { defineConfig, devices } from '@playwright/test';

/**
 * L'app est construite avec une fausse adresse Supabase : aucun test ne peut
 * atteindre la base de production. Voir e2e/mock.ts pour le serveur simulé.
 */
export const APP_URL = 'http://127.0.0.1:5199';
const outDir = 'node_modules/.e2e-dist';

export default defineConfig({
  testDir: './e2e',
  outputDir: 'node_modules/.e2e-results',
  fullyParallel: true,
  workers: 8,
  timeout: 20_000,
  expect: { timeout: 4_000 },
  reporter: [['list']],
  use: {
    baseURL: APP_URL,
    locale: 'fr-FR',
    timezoneId: 'Africa/Dakar',
    // Un service worker pourrait contourner les requêtes simulées.
    serviceWorkers: 'block',
    actionTimeout: 4_000,
    trace: 'off', // pour enquêter : npx playwright test --trace on
  },
  projects: [
    { name: 'mobile', use: { ...devices['Pixel 7'], viewport: { width: 375, height: 812 } } },
    { name: 'ordinateur', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 860 } } },
  ],
  webServer: {
    command: `npx vite build --outDir ${outDir} --emptyOutDir --logLevel warn && npx vite preview --outDir ${outDir} --host 127.0.0.1 --port 5199 --strictPort`,
    url: APP_URL,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'cle-de-test',
    },
  },
});
