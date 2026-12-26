import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Picks up TEST_DATABASE_URL from .env. Variables already set in the shell win.
const envFile = fileURLToPath(new URL('./.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const source = (name: string) =>
  fileURLToPath(new URL(`./packages/${name}/src/index.ts`, import.meta.url));

export default defineConfig({
  resolve: {
    // Tests run against source, so they never pick up a stale build.
    alias: {
      '@inside-man/contracts': source('contracts'),
      '@inside-man/engine': source('engine'),
    },
  },
  test: {
    include: ['{packages,apps}/*/test/**/*.test.{ts,tsx}'],
    hookTimeout: 30_000,
  },
});
