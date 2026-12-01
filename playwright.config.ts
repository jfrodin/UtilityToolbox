import { defineConfig } from '@playwright/test';
import path from 'node:path';

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  use: { browserName: 'chromium', channel: process.env.PLAYWRIGHT_CHANNEL, baseURL: 'http://localhost:3100' },
  webServer: {
    command: 'npm run build && npm run start',
    url: 'http://localhost:3100/api/health',
    reuseExistingServer: false,
    timeout: 120000,
    env: { LOCAL_DATA_DIR: path.resolve('data/browser-tests'), ALLOW_EMBEDDED_DB: '1', DATABASE_URL: '', APP_ORIGIN: 'http://localhost:3100', PORT: '3100', HOSTNAME: '127.0.0.1' },
  },
});
