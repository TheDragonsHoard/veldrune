// Development only: reports CSS classes no source file mentions, and classes
// whose base name is used but whose exact name is not (those are usually built
// from a template string, so they need a person's eyes).
//
//   npm run css:dead
//
// It reads every stylesheet in src/styles and every source file under src,
// plus index.html. A class counts as used when its name appears as a whole
// word in that source, which is the way the app writes them: `className="row"`
// and `'chore-row--done'` both count. Nothing here edits a file.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = process.cwd();

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
}

const sourceExt = new Set(['.ts', '.tsx', '.js', '.jsx', '.html']);
const sources = walk(join(root, 'src'))
  .filter((path) => sourceExt.has(path.slice(path.lastIndexOf('.'))))
  .filter((path) => !path.includes(join('src', 'styles')));
sources.push(join(root, 'index.html'));

const corpus = sources.map((path) => readFileSync(path, 'utf8')).join('\n');

const cssFiles = walk(join(root, 'src', 'styles')).filter((path) =>
  path.endsWith('.css'),
);

// Libraries add classes of their own at runtime (Recharts draws its tooltip
// and axis text these way), so a stylesheet may style a name no source file
// writes. They are not dead, just not ours.
const runtime = [/^recharts-/];

const classes = new Map(); // name -> Set(file)
for (const file of cssFiles) {
  const text = readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/url\([^)]*\)/g, '');
  for (const match of text.matchAll(/\.(-?[A-Za-z_][\w-]*)/g)) {
    const name = match[1];
    if (/^\d/.test(name)) continue;
    const where = relative(root, file);
    if (!classes.has(name)) classes.set(name, new Set());
    classes.get(name).add(where);
  }
}

const escape = (name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isUsed = (name) =>
  new RegExp(`(?<![\\w-])${escape(name)}(?![\\w-])`).test(corpus);
// A base name counts as used even when something follows it, since the class
// is usually assembled from a template string: `alert alert--${kind}`.
const isMentioned = (name) => new RegExp(`(?<![\\w-])${escape(name)}`).test(corpus);

const dead = [];
const baseOnly = [];
for (const [name, files] of [...classes].sort((a, b) => a[0].localeCompare(b[0]))) {
  if (isUsed(name) || runtime.some((pattern) => pattern.test(name))) continue;
  const base = name.includes('--') ? name.slice(0, name.indexOf('--')) : null;
  if (base && isMentioned(base)) baseOnly.push({ name, base, files: [...files] });
  else dead.push({ name, files: [...files] });
}

const list = (items) =>
  items.map((item) => `  ${item.name}  (${item.files.join(', ')})`).join('\n');

console.log(`${classes.size} classes in ${cssFiles.length} stylesheets.`);
console.log(`${dead.length} mentioned nowhere:`);
if (dead.length) console.log(list(dead));
console.log(`\n${baseOnly.length} base name used, exact name not (check by eye):`);
if (baseOnly.length) console.log(list(baseOnly));
