import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

function modulesIn(directory, recursive = true) {
  return readdirSync(directory, { recursive })
    .filter((file) => file.endsWith('.js'))
    .map((file) => resolve(directory, file));
}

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
  const sources = scope === 'native'
    ? [...modulesIn('mobile', false), ...modulesIn('mobile/components')]
    : modulesIn(scope === 'backend' ? 'src' : 'public');
  const measured = new Set(Object.keys(summary).map((file) => resolve(file)));
  for (const source of sources) {
    if (measured.has(source)) continue;
    console.error(`${scope}: missing coverage for ${source}`);
    failed = true;
  }
  if (!summary.total?.branches?.total) {
    console.error(`${scope}: missing or empty branch totals`);
    failed = true;
  }
  for (const [file, metric] of Object.entries(summary)) {
    const { covered, total, pct } = metric?.branches ?? {};
    if (!Number.isSafeInteger(total) || !Number.isSafeInteger(covered) ||
        total < 0 || covered < 0 || covered > total) {
      console.error(`${scope}: invalid branch counters for ${file}`);
      failed = true;
      continue;
    }
    if (file === 'total') {
      console.log(`${scope}: ${covered}/${total} branches (${pct}%)`);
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
