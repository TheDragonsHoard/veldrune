/*
  CSS STRUCTURE CHECK
  `npm run css:audit` reads every stylesheet in src/styles and reports where the
  same selector is written twice, and where one property is given two different
  values by two files, so a stale copy cannot hide behind the one that loads
  last. responsive.css is left out of the cross-file counts on purpose: it
  restates a component in a phone, tablet or print block, which is what it is for.

  Unlike css:dead it looks at rules, not at whether a class is rendered, so the
  two answer different questions and both are cheap.

  It reports, it does not fail: a conflict is a thing to read, and some are
  deliberate. Nothing here is imported by the app.
*/
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const dir = 'src/styles';
const RESPONSIVE = 'responsive.css';
const LISTED = 40;

/** Splits a stylesheet into [selector, declarations] pairs, media queries included. */
function blocks(css) {
    const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const out = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < clean.length; i += 1) {
        const ch = clean[i];
        if (ch !== '{') {
            if (ch === '}') {
                depth -= 1;
                if (depth === 0) start = i + 1;
            }
            continue;
        }
        if (depth === 0) {
            const selector = clean.slice(start, i).trim().replace(/\s+/g, ' ');
            // A statement at-rule's prelude (@font-face, @keyframes) is not a selector
            if (selector && !/^@(?!media|supports)/.test(selector)) {
                let d = 1;
                let j = i + 1;
                for (; j < clean.length && d > 0; j += 1) {
                    if (clean[j] === '{') d += 1;
                    else if (clean[j] === '}') d -= 1;
                }
                out.push([selector, clean.slice(i + 1, j - 1)]);
                i = j - 1;
                start = i + 1;
                continue;
            }
        }
        depth += 1;
    }
    return out;
}

/** The declarations of one block, as property -> value. */
function declarations(body) {
    const map = new Map();
    for (const piece of body.split(';')) {
        const at = piece.indexOf(':');
        if (at === -1) continue;
        const name = piece.slice(0, at).trim().toLowerCase();
        const value = piece.slice(at + 1).trim();
        if (name && value) map.set(name, value);
    }
    return map;
}

const files = readdirSync(dir)
    .filter((file) => file.endsWith('.css') && file !== 'index.css')
    .sort();

/** selector -> [{ file, declarations }] */
const bySelector = new Map();
const twiceInOneFile = [];
let rules = 0;

for (const file of files) {
    const seen = new Set();
    for (const [selector, body] of blocks(readFileSync(join(dir, file), 'utf8'))) {
        if (selector.startsWith('@')) continue;
        rules += 1;
        for (const one of selector.split(',').map((part) => part.trim())) {
            if (!bySelector.has(one)) bySelector.set(one, []);
            bySelector.get(one).push({ file, declarations: declarations(body) });
            const key = `${file} ${one}`;
            if (seen.has(key)) twiceInOneFile.push(key);
            seen.add(key);
        }
    }
}

const crossFile = [];
const conflicts = [];
for (const [selector, places] of bySelector) {
    const outside = places.filter((place) => place.file !== RESPONSIVE);
    const distinct = [...new Set(outside.map((place) => place.file))];
    if (distinct.length < 2) continue;
    crossFile.push([selector, distinct]);
    for (const property of new Set(outside.flatMap((place) => [...place.declarations.keys()]))) {
        const values = new Map();
        for (const place of outside) {
            const value = place.declarations.get(property);
            if (value) values.set(value, place.file);
        }
        if (values.size > 1) conflicts.push([selector, property, [...values]]);
    }
}

console.log(`\n${files.length} stylesheets, ${rules} rules\n`);

console.log(`Selectors written in two or more files (outside ${RESPONSIVE}): ${crossFile.length}`);
for (const [selector, where] of crossFile.slice(0, LISTED)) {
    console.log(`  ${selector}  ->  ${where.join(', ')}`);
}
if (crossFile.length > LISTED) console.log(`  ... and ${crossFile.length - LISTED} more`);

console.log(`\nOne property, two values: ${conflicts.length}`);
for (const [selector, property, values] of conflicts.slice(0, LISTED)) {
    console.log(`  ${selector} { ${property} }`);
    for (const [value, file] of values) console.log(`      ${value}   (${file})`);
}
if (conflicts.length > LISTED) console.log(`  ... and ${conflicts.length - LISTED} more`);

// `h1, h2, h3` counts each name, so a group split across two blocks shows here too
console.log(`\nName written twice in one file: ${twiceInOneFile.length}`);
for (const key of twiceInOneFile.slice(0, LISTED)) console.log(`  ${key}`);

console.log(
    '\nA cross-file selector is only a problem where the same property disagrees: ' +
        'the file imported later wins, and the other value is dead.\n',
);
