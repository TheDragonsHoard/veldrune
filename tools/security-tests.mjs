/*
  DEVELOPMENT ONLY. Runs supabase/tests/security_rules.sql against the linked
  Supabase project and reports each rule.

    npm run test:security

  The SQL is one block that ends by raising an error carrying the results, so
  every row it made is undone, whatever happens. It needs the Supabase CLI to
  be logged in and linked (it isn't part of the GitHub checks, which have no
  database). Exits with code 1 if any rule fails or the tests don't finish.
*/
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const sqlFile = 'supabase/tests/security_rules.sql';

const run = spawnSync('npx', ['supabase', 'db', 'query', '--remote', '--yes', '-f', sqlFile], {
    cwd: root,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    maxBuffer: 16 * 1024 * 1024,
});
const output = `${run.stdout ?? ''}\n${run.stderr ?? ''}`;

// The block's final error carries one digit per test, in order: 1 held, 0 failed
const bits = output.match(/SECURITY_RESULTS ([01]+)/)?.[1];
if (!bits) {
    console.error('The security tests did not finish. A step failed before the report:');
    console.error(output.trim().split('\n').slice(-12).join('\n'));
    process.exit(1);
}

// The test names, in order, read from the SQL: each "(test, passed)" row's quoted name.
// A test with a caught error writes its name twice (held and failed branches), so repeats collapse.
const sql = readFileSync(path.join(root, sqlFile), 'utf8');
const names = [];
for (const m of sql.matchAll(/\(test, passed\)\s+(?:select|values \()\s*'((?:[^']|'')+)'/g)) {
    const name = m[1].replace(/''/g, "'");
    if (names[names.length - 1] !== name) names.push(name);
}
const rows = [...bits].map((b, i) => ({
    test: names.length === bits.length ? names[i] : `Test ${i + 1}`,
    passed: b === '1',
}));

const failed = rows.filter((r) => !r.passed);
console.log(`\nSecurity rules (${rows.length} checks; every change undone afterwards)\n`);
for (const r of rows) console.log(`  ${r.passed ? '✓' : '✗'} ${r.test}`);
console.log(failed.length ? `\n${failed.length} security rule(s) failed.\n` : '\nAll security rules hold.\n');
process.exitCode = failed.length ? 1 : 0;
