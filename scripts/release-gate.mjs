import { readFileSync, existsSync } from 'node:fs';
const reports = [
  ['backend', 'coverage/coverage-summary.json'],
  ['browser', 'coverage/web/coverage-summary.json'],
  ['native', 'mobile/coverage/coverage-summary.json'],
];
const requested = process.argv.slice(2);
for (const scope of requested)
  if (!reports.some(([name]) => name === scope)) throw Error(`Unknown coverage scope: ${scope}`);
let failed = false;
for (const [scope, path] of reports) {
  if (requested.length && !requested.includes(scope)) continue;
  if (!existsSync(path)) {
    console.error(`${scope}: no measured coverage report`);
    failed = true;
    continue;
  }
  const summary = JSON.parse(readFileSync(path, 'utf8'));
  for (const [file, metric] of Object.entries(summary)) {
    const { covered, total, pct } = metric.branches;
    if (file === 'total') {
      console.log(`${scope}: ${covered}/${total} branches (${pct}%)`);
      continue;
    }
    if (covered !== total) {
      failed = true;
      console.error(`${scope}: ${file} has ${total - covered} uncovered branches`);
    }
  }
}
if (failed) {
  console.error('Release branch-coverage gate failed.');
  process.exitCode = 1;
} else console.log('All measured first-party modules meet the 100% branch requirement.');
