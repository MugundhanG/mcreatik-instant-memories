import { defineConfig, devices } from '@playwright/test'

/**
 * Browser end-to-end tests against a LOCAL stack only: the backend on :8080 (local Postgres, disk storage, emails to
 * an outbox folder, no AWS) and the production web build on :4173 (`npm run build && npx vite preview --port 4173`).
 * E2E_OUTBOX is that backend's MAIL_OUTBOX_DIR. Never point these at production.
 */
const WEB = process.env.E2E_WEB ?? 'http://localhost:4173'

export default defineConfig({
  testDir: '.',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 2,
  retries: 0,
  reporter: [['list']],
  use: { baseURL: WEB, trace: 'off', screenshot: 'only-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, grep: /@mobile/ },
  ],
})
