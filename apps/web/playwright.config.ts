import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const root = fileURLToPath(new URL('../../', import.meta.url));
/** Set this to use a Chromium that is already installed instead of Playwright's own download. */
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;

/** Set this to test a game that is already running, such as the production containers. */
const deployed = process.env.E2E_BASE_URL;
const port = 3100;

/**
 * Runs the built game as production does: one server with the API, the client and its security
 * headers. Needs PostgreSQL: see DATABASE_URL in .env.
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 120_000,
  expect: { timeout: 10_000 },
  workers: 1,
  outputDir: `${root}node_modules/.cache/playwright`,
  use: {
    baseURL: deployed ?? `http://localhost:${port}`,
    // A local deployment signs its own certificate.
    ignoreHTTPSErrors: deployed !== undefined,
    trace: 'off',
    launchOptions: {
      // Draws the sea backdrop on machines without a graphics card, such as CI runners.
      args: ['--enable-unsafe-swiftshader'],
      ...(executablePath ? { executablePath } : {}),
    },
  },
  ...(deployed === undefined
    ? {
        webServer: {
          command: 'npm run db:migrate && npm start',
          cwd: root,
          url: `http://127.0.0.1:${port}/health`,
          env: {
            PORT: String(port),
            WEB_DIR: `${root}apps/web/dist`,
            ALLOWED_ORIGINS: `http://localhost:${port}`,
          },
          reuseExistingServer: false,
        },
      }
    : {}),
});
