/*
  DEVELOPMENT ONLY. A copy of every row in the hosted database, saved on this PC.

    npm run backup                       # into OneDrive\Veldrune backups (or ~\Veldrune backups)
    npm run backup -- --to "D:\Backups"  # somewhere else
    npm run backup -- --keep 12          # keep the latest 12 (default 8)

  Windows Task Scheduler runs it every Sunday (see README, Backups). It reads
  through the Supabase CLI, which must be logged in and linked, in read-only
  transactions, so it can never change anything. Docker isn't needed.

  Each backup is one file, veldrune-YYYY-MM-DD.json.gz: every table in the
  public schema, the sign-in accounts (id, email and dates only; never
  passwords or tokens) and the list of stored files (names and sizes; the
  photos themselves stay in Supabase Storage). The schema is in
  supabase/migrations, so a restore is: apply the migrations to a fresh
  project, then insert these rows.
*/
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const option = (name) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
};
const oneDrive = process.env.OneDrive;
const dest = option('--to') ?? path.join(oneDrive && existsSync(oneDrive) ? oneDrive : homedir(), 'Veldrune backups');
const keep = Math.max(1, Number(option('--keep') ?? 8));

// The CLI reads each query from a file; the temp folder's path has no spaces, which the shell would split
const work = mkdtempSync(path.join(tmpdir(), 'veldrune-backup-'));
const sqlFile = path.join(work, 'query.sql');
process.on('exit', () => rmSync(work, { recursive: true, force: true }));

/** Runs one read-only query through the CLI and returns its rows. */
function query(sql) {
    writeFileSync(sqlFile, sql);
    const run = spawnSync('npx', ['supabase', 'db', 'query', '--remote', '--read-only', '--output-format', 'json', '-f', sqlFile], {
        cwd: root,
        encoding: 'utf8',
        shell: process.platform === 'win32',
        maxBuffer: 512 * 1024 * 1024,
    });
    const out = run.stdout ?? '';
    // The answer is a JSON array of rows, or (when the CLI runs under an AI agent) an object
    // holding them in "rows". Lines outside the first { or [ and the last } or ] are notices.
    let rows = null;
    const starts = [out.indexOf('['), out.indexOf('{')].filter((i) => i >= 0);
    const end = Math.max(out.lastIndexOf(']'), out.lastIndexOf('}'));
    if (starts.length && end > 0) {
        try {
            const doc = JSON.parse(out.slice(Math.min(...starts), end + 1));
            rows = Array.isArray(doc) ? doc : Array.isArray(doc?.rows) ? doc.rows : null;
        } catch {
            rows = null;
        }
    }
    if (run.status !== 0 || !rows) {
        const said = `${out}\n${run.stderr ?? ''}`.trim().split('\n').slice(-12).join('\n');
        throw new Error(`The query failed:\n${said}`);
    }
    return rows;
}

const quote = (name) => `"${name.replace(/"/g, '""')}"`;
const rowsOf = (from) => `(select coalesce(json_agg(t), '[]'::json) from ${from} t)`;

console.log(`Backing up Veldrune to ${dest}`);
const tables = query(
    "select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name",
).map((r) => r.table_name);

const backup = {
    taken_at: new Date().toISOString(),
    note: 'Rows of every public table, plus sign-in accounts (no secrets) and the stored file list. The schema is in supabase/migrations.',
    tables: {},
    auth_users: [],
    storage_objects: [],
};

// A few tables a query, so no single answer gets too large
const GROUP = 8;
for (let i = 0; i < tables.length; i += GROUP) {
    const group = tables.slice(i, i + GROUP);
    const sql = `select json_build_object(${group.map((t) => `'${t}', ${rowsOf(`public.${quote(t)}`)}`).join(', ')}) as data`;
    const data = query(sql)[0].data;
    for (const t of group) backup.tables[t] = data[t];
    process.stdout.write(`  ${Math.min(i + GROUP, tables.length)} of ${tables.length} tables\r`);
}
console.log('');

backup.auth_users = query(
    `select ${rowsOf('(select id, email, created_at, last_sign_in_at, raw_user_meta_data from auth.users order by created_at)')} as data`,
)[0].data;
backup.storage_objects = query(
    `select ${rowsOf("(select bucket_id, name, created_at, metadata->>'size' as size, metadata->>'mimetype' as mimetype from storage.objects order by bucket_id, name)")} as data`,
)[0].data;

mkdirSync(dest, { recursive: true });
const now = new Date();
const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; // this PC's date
const file = path.join(dest, `veldrune-${day}.json.gz`);
writeFileSync(file, gzipSync(JSON.stringify(backup)));

const rowCount = Object.values(backup.tables).reduce((sum, rows) => sum + rows.length, 0);
console.log(
    `Saved ${path.basename(file)}: ${tables.length} tables, ${rowCount} rows, ${backup.auth_users.length} accounts, ` +
        `${backup.storage_objects.length} stored files listed (${Math.round(statSync(file).size / 1024)} KB).`,
);

// Keep the latest few
const old = readdirSync(dest)
    .filter((f) => /^veldrune-\d{4}-\d{2}-\d{2}\.json\.gz$/.test(f))
    .sort()
    .reverse()
    .slice(keep);
for (const f of old) rmSync(path.join(dest, f));
if (old.length) console.log(`Removed ${old.length} older backup(s); keeping the latest ${keep}.`);
