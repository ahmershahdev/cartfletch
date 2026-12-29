import { test as base, expect } from '@playwright/test';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import instrument from 'istanbul-lib-instrument';
const { createInstrumenter } = instrument;
import coverage from 'istanbul-lib-coverage';
const { createCoverageMap } = coverage;
const enabled = process.env.CARTFLETCH_WEB_COVERAGE === '1';
const instrumented = new Map();
export const test = base.extend({
  // Keep IP quotas, orders and verification mail independent across scenarios.
  sandbox: [
    async ({ baseURL }, use) => {
      const origin = new URL(baseURL);
      const directory = await mkdtemp(resolve(tmpdir(), 'cartfletch-e2e-'));
      const server = spawn(process.execPath, ['src/server.js'], {
        stdio: ['ignore', 'pipe', 'inherit'],
        env: {
          ...process.env,
          PORT: origin.port,
          HOST: origin.hostname,
          PUBLIC_ORIGIN: origin.origin,
          DATABASE_PATH: resolve(directory, 'test.sqlite'),
          MAIL_OUTBOX_PATH: resolve(directory, 'mail'),
          NODE_ENV: 'test',
          ADMIN_EMAIL: 'browser-admin@example.test',
          ADMIN_PASSWORD: 'Synthetic-admin-browser-password-2026',
          RESEND_API_KEY: '',
          RECAPTCHA_MODE: 'off',
        },
      });
      const closed = once(server, 'close');
      try {
        const ready = await Promise.race([once(server.stdout, 'data'), closed]);
        if (!String(ready[0]).includes('Cartfletch listening'))
          throw Error('Test server failed to listen on ' + origin.origin);
        await use();
      } finally {
        server.kill();
        await closed;
        await rm(directory, { recursive: true, force: true, maxRetries: 3 });
      }
    },
    { auto: true },
  ],
  browserCoverage: [
    async ({ page }, use, testInfo) => {
      if (!enabled) {
        await use();
        return;
      }
      const map = createCoverageMap({});
      const instrumenter = createInstrumenter({
        esModules: true,
        compact: true,
        produceSourceMap: false,
        coverageGlobalScope: 'globalThis',
        coverageGlobalScopeFunc: false,
      });
      // Send one JSON string per document instead of serializing every counter via Playwright.
      await page.exposeBinding('__cfReportCoverage', (_source, data) => {
        if (data) map.merge(JSON.parse(data));
      });
      await page.addInitScript(() => {
        const report = () => {
          if (globalThis.__coverage__) {
            void globalThis.__cfReportCoverage(JSON.stringify(globalThis.__coverage__));
          }
        };
        addEventListener('pagehide', report);
      });
      await page.route(/\/(app|glacier|admin|workspace|viewer)\.js(?:\?|$)/, async (route) => {
        const filename = resolve('public', new URL(route.request().url()).pathname.slice(1));
        const source = readFileSync(filename, 'utf8');
        if (instrumented.get(filename)?.source !== source) {
          instrumented.set(filename, { source, body: instrumenter.instrumentSync(source, filename) });
        }
        await route.fulfill({
          contentType: 'text/javascript; charset=utf-8',
          body: instrumented.get(filename).body,
        });
      });
      await use();
      const current = await page.evaluate(() => JSON.stringify(globalThis.__coverage__));
      if (current) map.merge(JSON.parse(current));
      const output = process.env.CARTFLETCH_COVERAGE_DIR || 'runtime/web-coverage';
      mkdirSync(output, { recursive: true });
      writeFileSync(
        resolve(output, `${testInfo.project.name}-${randomUUID()}.json`),
        JSON.stringify(map),
      );
    },
    { auto: true },
  ],
});
export { expect };
