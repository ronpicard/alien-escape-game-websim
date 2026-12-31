import { defineConfig } from '@playwright/test';

const port = Number(process.env.PORT ?? 8431);

export default defineConfig({
  testDir: 'tests/e2e',
  workers: 2,
  fullyParallel: true,
  timeout: 40_000,
  use: {
    // Point BASE_URL at the live site to check a release.
    baseURL: process.env.BASE_URL ?? `http://localhost:${port}/`,
    launchOptions: { args: ['--enable-gpu', '--ignore-gpu-blocklist'] },
  },
  webServer: process.env.BASE_URL
    ? undefined
    : { command: `node scripts/serve.mjs ${port}`, port, reuseExistingServer: false },
});
