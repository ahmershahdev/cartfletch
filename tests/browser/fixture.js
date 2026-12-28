import { test as base, expect } from '@playwright/test';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import instrument from 'istanbul-lib-instrument';
const { createInstrumenter } = instrument;
import coverage from 'istanbul-lib-coverage';
const { createCoverageMap } = coverage;
const enabled = process.env.CARTFLETCH_WEB_COVERAGE === '1';
export const test = base.extend({
  browserCoverage: [
    async ({ page }, use, testInfo) => {
      if (!enabled) {
        await use();
        return;
      }
      const map = createCoverageMap({});
      const instrumenter = createInstrumenter({
        esModules: true,
        compact: false,
        produceSourceMap: false,
        coverageGlobalScope: 'globalThis',
        coverageGlobalScopeFunc: false,
      });
      await page.exposeBinding('__cfReportCoverage', (_source, data) => {
        if (data) map.merge(data);
      });
      await page.addInitScript(() => {
        const report = () => {
          if (globalThis.__coverage__) void globalThis.__cfReportCoverage(globalThis.__coverage__);
        };
        addEventListener('pagehide', report);
        setInterval(report, 1000);
      });
      await page.route(/\/(app|glacier)\.js(?:\?|$)/, async (route) => {
        const filename = resolve('public', new URL(route.request().url()).pathname.slice(1));
        await route.fulfill({
          contentType: 'text/javascript; charset=utf-8',
          body: instrumenter.instrumentSync(readFileSync(filename, 'utf8'), filename),
        });
      });
      await use();
      const current = await page.evaluate(() => globalThis.__coverage__ || null).catch(() => null);
      if (current) map.merge(current);
      mkdirSync('runtime/web-coverage', { recursive: true });
      writeFileSync(
        `runtime/web-coverage/${testInfo.project.name}-${randomUUID()}.json`,
        JSON.stringify(map),
      );
    },
    { auto: true },
  ],
});
export { expect };
