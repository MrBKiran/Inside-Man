import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const root = fileURLToPath(new URL('../../', import.meta.url));
/** Set this to use a Chromium that is already installed instead of Playwright's own download. */
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;

/** Runs the built game. Needs PostgreSQL: see DATABASE_URL in .env. */
export default defineConfig({
  testDir: 'e2e',
  timeout: 120_000,
  expect: { timeout: 10_000 },
  workers: 1,
  outputDir: `${root}node_modules/.cache/playwright`,
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'off',
    launchOptions: {
      // Draws the sea backdrop on machines without a graphics card, such as CI runners.
      args: ['--enable-unsafe-swiftshader'],
      ...(executablePath ? { executablePath } : {}),
    },
  },
  webServer: [
    {
      command: 'npm run db:migrate && npm start',
      cwd: root,
      url: 'http://127.0.0.1:3000/health',
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'npm run preview --workspace @inside-man/web',
      cwd: root,
      url: 'http://localhost:5173',
      reuseExistingServer: !process.env.CI,
    },
  ],
});
