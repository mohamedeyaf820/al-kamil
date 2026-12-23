import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // Un fuseau avec changement d'heure, pour couvrir les lecteurs hors du Sénégal.
    env: { TZ: 'Europe/Paris' },
  },
});
