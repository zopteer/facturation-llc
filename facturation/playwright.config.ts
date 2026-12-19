import { defineConfig, devices } from '@playwright/test';

// Tests de bout en bout sur le site exporté, servi comme sur GitHub Pages
// (avec un chemin de base). Lancer : npm run e2e
const BASE_PATH = '/facturation-wail';
const PORT = 4310;

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}${BASE_PATH}/`,
    trace: 'off',
    acceptDownloads: true,
    // Chromium déjà installé ailleurs (ex. conteneur) : PW_CHROMIUM=/chemin/vers/chromium
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } } }],
  webServer: {
    command: `npm run build && node e2e/serve.mjs out ${BASE_PATH} ${PORT}`,
    url: `http://localhost:${PORT}${BASE_PATH}/`,
    env: { NEXT_PUBLIC_BASE_PATH: BASE_PATH },
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
});
