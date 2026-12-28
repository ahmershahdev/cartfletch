import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import coverage from 'istanbul-lib-coverage';
const { createCoverageMap } = coverage;
import instrument from 'istanbul-lib-instrument';
const { createInstrumenter } = instrument;
import report from 'istanbul-lib-report';
const { createContext } = report;
import reports from 'istanbul-reports';
const output = resolve('runtime/web-coverage');
mkdirSync(output, { recursive: true });
const before = new Set(readdirSync(output));
const run = spawnSync(
  process.execPath,
  ['node_modules/@playwright/test/cli.js', 'test', '--project', 'desktop', '--project', 'mobile'],
  { stdio: 'inherit', env: { ...process.env, CARTFLETCH_WEB_COVERAGE: '1' } },
);
const map = createCoverageMap({});
for (const file of readdirSync(output))
  if (!before.has(file) && file.endsWith('.json'))
    map.merge(JSON.parse(readFileSync(join(output, file), 'utf8')));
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
