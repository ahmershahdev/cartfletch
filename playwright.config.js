import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: './tests/browser',
  timeout: 90000,
  expect: { timeout: 12000 },
  use: { baseURL: 'http://127.0.0.1:3100', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: {
    command: 'node src/server.js',
    url: 'http://127.0.0.1:3100/api/health',
    env: {
      PORT: '3100',
      HOST: '127.0.0.1',
      PUBLIC_ORIGIN: 'http://127.0.0.1:3100',
      DATABASE_PATH: `runtime/e2e-${Date.now()}.sqlite`,
      NODE_ENV: 'test',
      ADMIN_EMAIL: 'browser-admin@example.test',
      ADMIN_PASSWORD: 'Synthetic-admin-browser-password-2026',
      RESEND_API_KEY: '',
      RECAPTCHA_MODE: 'off',
      MAIL_OUTBOX_PATH: 'runtime/e2e-mail',
    },
    reuseExistingServer: false,
  },
  workers: 1,
  reporter: 'list',
});
