import { spawnSync } from 'node:child_process';

const blockingSeverities = new Set(['high', 'critical']);
const npmExecutable = process.env.npm_execpath;
if (!npmExecutable) {
  throw new Error('Run this audit through `npm run audit:production`.');
}

const result = spawnSync(
  process.execPath,
  [npmExecutable, 'audit', '--omit=dev', '--audit-level=high', '--json'],
  {
    cwd: process.cwd(),
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  },
);

if (result.error) {
  throw result.error;
}

let report;
try {
  report = JSON.parse(result.stdout);
} catch {
  const diagnostic = result.stderr || result.stdout || 'npm audit returned no diagnostic output.';
  throw new Error(`Unable to parse npm audit output:\n${diagnostic}`);
}
if (report.auditReportVersion !== 2 || report.error) {
  const diagnostic = report.error?.summary ?? report.error?.message ?? 'Unexpected npm audit report.';
  throw new Error(`npm audit did not complete successfully: ${diagnostic}`);
}

const vulnerabilities = report.vulnerabilities ?? {};
const remainingFindings = Object.entries(vulnerabilities).filter(
  ([, finding]) => finding && blockingSeverities.has(finding.severity),
);

if (remainingFindings.length > 0) {
  for (const [name, finding] of remainingFindings) {
    console.error(`${name}: ${finding.severity}`);
    for (const via of finding.via ?? []) {
      console.error(`  - ${typeof via === 'string' ? via : `${via.title} (${via.url})`}`);
    }
  }
  process.exit(result.status || 1);
}

console.log('No unmitigated high or critical production dependency vulnerabilities found.');
