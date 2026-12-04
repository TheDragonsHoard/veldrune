/*
  DEVELOPMENT ONLY. Shows Veldrune's error log (app_errors, error_log_phase45):
  what broke in people's browsers, most recent first.

    npm run errors              # the last 7 days
    npm run errors -- --days 30
    npm run errors -- --stack   # with each error's stack

  Reads through the Supabase CLI (logged in and linked) in a read-only
  transaction. Nobody using the app can read the log.
*/
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const daysAt = args.indexOf('--days');
const days = Math.max(1, Number(daysAt >= 0 ? args[daysAt + 1] : 7) || 7);
const withStack = args.includes('--stack');

// The CLI reads the query from a file; the temp folder's path has no spaces, which the shell would split
const work = mkdtempSync(path.join(tmpdir(), 'veldrune-errors-'));
const sqlFile = path.join(work, 'query.sql');
writeFileSync(
    sqlFile,
    `select kind, message, stack, page, release, browser, count, first_seen, last_seen
       from app_errors
      where last_seen > now() - interval '${days} days'
      order by last_seen desc
      limit 100`,
);
const run = spawnSync('npx', ['supabase', 'db', 'query', '--remote', '--read-only', '--output-format', 'json', '-f', sqlFile], {
    cwd: root,
    encoding: 'utf8',
    shell: process.platform === 'win32',
});
rmSync(work, { recursive: true, force: true });

// The rows come as a JSON array, or inside "rows" when the CLI runs under an AI agent
const out = run.stdout ?? '';
let rows = null;
const starts = [out.indexOf('['), out.indexOf('{')].filter((i) => i >= 0);
const end = Math.max(out.lastIndexOf(']'), out.lastIndexOf('}'));
try {
    const doc = JSON.parse(out.slice(Math.min(...starts), end + 1));
    rows = Array.isArray(doc) ? doc : doc.rows;
} catch {
    rows = null;
}
if (run.status !== 0 || !Array.isArray(rows)) {
    console.error('Could not read the error log:');
    console.error(`${out}\n${run.stderr ?? ''}`.trim().split('\n').slice(-8).join('\n'));
    process.exit(1);
}

const when = (iso) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
if (!rows.length) {
    console.log(`\nNo errors reported in the last ${days} day(s).\n`);
} else {
    console.log(`\n${rows.length} error(s) seen in the last ${days} day(s), most recent first:\n`);
    for (const r of rows) {
        console.log(`• ${r.message}`);
        console.log(
            `  ${r.kind} · ${r.count} time(s) · last ${when(r.last_seen)} · first ${when(r.first_seen)}` +
                ` · ${r.page ?? 'no page'} · ${r.browser ?? '?'} · release ${r.release ?? '?'}`,
        );
        if (withStack && r.stack) console.log(r.stack.split('\n').map((line) => `    ${line}`).join('\n'));
        console.log('');
    }
}
