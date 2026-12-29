import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { resolve, join } from 'node:path';
import coverage from 'istanbul-lib-coverage';
const { createCoverageMap } = coverage;
import instrument from 'istanbul-lib-instrument';
const { createInstrumenter } = instrument;
import report from 'istanbul-lib-report';
const { createContext } = report;
import reports from 'istanbul-reports';
const output = resolve('runtime/web-coverage');
// A failed or interrupted run must not leave a passing summary for the release gate.
rmSync(resolve('coverage/web/coverage-summary.json'), { force: true });
mkdirSync(output, { recursive: true });
const runDirectory = mkdtempSync(join(output, 'run-'));
const run = spawnSync(
  process.execPath,
  ['node_modules/@playwright/test/cli.js', 'test', '--project', 'desktop', '--project', 'mobile'],
  {
    stdio: 'inherit',
    env: { ...process.env, CARTFLETCH_WEB_COVERAGE: '1', CARTFLETCH_COVERAGE_DIR: runDirectory },
  },
);
if (run.error) throw run.error;
if (run.status !== 0) throw Error('Instrumented browser tests failed. No coverage report issued.');
const map = createCoverageMap({});
for (const file of readdirSync(runDirectory))
  if (file.endsWith('.json'))
    map.merge(JSON.parse(readFileSync(join(runDirectory, file), 'utf8')));
if (!map.files().length) throw Error('No browser coverage was collected.');
for (const name of ['app.js', 'glacier.js', 'admin.js', 'workspace.js', 'viewer.js']) {
  const file = resolve('public', name);
  if (!map.files().includes(file)) {
    const instrumenter = createInstrumenter({ esModules: true });
    instrumenter.instrumentSync(readFileSync(file, 'utf8'), file);
    map.addFileCoverage(instrumenter.lastFileCoverage());
  }
}
const context = createContext({ coverageMap: map, dir: 'coverage/web' });
for (const format of ['text', 'json-summary', 'html']) reports.create(format).execute(context);
process.exitCode = run.status ?? 1;
