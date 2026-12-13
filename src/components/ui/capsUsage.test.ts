/// <reference types="node" />
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * A label the stylesheet draws in capitals is read by screen readers in those
 * capitals, and Chromium puts the case into the accessible name, so a reader can
 * be handed "MONEY" and spell it out. Caps.tsx gives it the words as written; this
 * keeps the next label from quietly going back to a plain element, and keeps the
 * two rules the fix depends on (Dec 12, 2026).
 */
const SRC = fileURLToPath(new URL('../../', import.meta.url));
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

function read(file: string): string {
    return readFileSync(`${SRC}${file}`, 'utf8');
}

function components(folder = `${SRC}components/`): string[] {
    return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
        const path = `${folder}${entry.name}`;
        if (entry.isDirectory()) return components(`${path}/`);
        if (!entry.name.endsWith('.tsx') || entry.name.includes('.test.')) return [];
        return [path.slice(SRC.length).replace(/\\/g, '/')];
    });
}

/** Every component in src, as a path relative to src. */
function everyComponent(folder = SRC): string[] {
    return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
        const path = `${folder}${entry.name}`;
        if (entry.isDirectory()) return everyComponent(`${path}/`);
        if (!entry.name.endsWith('.tsx') || entry.name.includes('.test.')) return [];
        return [path.slice(SRC.length).replace(/\\/g, '/')];
    });
}

describe('labels drawn in capitals', () => {
    it('gives every eyebrow to Caps, not to a plain paragraph', () => {
        const wrong = everyComponent().filter((file) => /<p className="eyebrow">/.test(read(file)));
        expect(wrong, `these draw an eyebrow by hand; use Caps: ${wrong.join(', ')}`).toEqual([]);
        const usingCapsForAnEyebrow = everyComponent().filter((file) => read(file).includes('className="eyebrow"'));
        for (const file of usingCapsForAnEyebrow) {
            expect(read(file), `${file} draws an eyebrow without Caps`).toMatch(/<Caps[^>]*className="eyebrow"|className="eyebrow"[\s\S]{0,120}?<\/Caps>/);
        }
    });

    it('leaves the words a screen reader reads uncapitalised', () => {
        const css = readFileSync(`${ROOT}src/styles/base.css`, 'utf8');
        const at = css.indexOf('.sr-only {');
        expect(at).toBeGreaterThan(-1);
        const block = css.slice(at, css.indexOf('}', at) + 1);
        expect(block, '.sr-only must not inherit a capitalised label').toContain('text-transform: none');
    });

    it('gives every status pill to Caps, so "DUE" is not a word to spell out', () => {
        const wrong = everyComponent().filter((file) => /<span className="pill/.test(read(file)));
        expect(wrong, `these draw a pill by hand; use Caps: ${wrong.join(', ')}`).toEqual([]);
    });

    it('never writes a label in capitals of its own', () => {
        // The stylesheet's capitals are only paint; it is a label whose own letters
        // are capitals that a reader spells out ("DUE"), so none is written that way.
        // A word that is genuinely an acronym is written in capitals on purpose
        const ACRONYMS = new Set(['GBIF', 'USDA', 'ASPCA', 'FDA', 'PDF', 'CSV']);
        const literal = />\s*([A-Z]{2,8}(?:\s+[A-Z]{2,8})?)\s*</g;
        const wrong = everyComponent().flatMap((file) =>
            [...read(file).matchAll(literal)]
                .filter((match) => !ACRONYMS.has(match[1]))
                .map((match) => `${file}: "${match[1]}"`),
        );
        expect(wrong, `write the word as a word and let the stylesheet draw it: ${wrong.join(', ')}`).toEqual([]);
    });

    it('names each tab as its label is written', () => {
        const tabs = read('components/ui/Tabs.tsx');
        expect(tabs).toMatch(/aria-label=\{typeof item\.label === 'string' \? item\.label : undefined\}/);
    });

    it('names each filter select as its label is written', () => {
        const files = ['features/kitchen/book/BookFilters.tsx', 'features/kitchen/recipe/IngredientsSection.tsx', 'features/health/ConditionSearch.tsx'];
        for (const file of files) {
            const text = read(file);
            const labels = text.split('<label className="book-filters__select">').slice(1);
            expect(labels.length, `${file} should have a filter select to check`).toBeGreaterThan(0);
            for (const label of labels) {
                const block = label.slice(0, label.indexOf('</label>'));
                expect(block, `${file}: a select with a capitalised label needs its own aria-label`).toMatch(/<Select[\s\S]*?aria-label=/);
            }
        }
    });

    it('keeps the small caps out of a table head, which names itself instead', () => {
        const ledger = read('components/ui/Ledger.tsx');
        expect(ledger).toMatch(/aria-label=\{column\.label\}/);
    });

    it('finds the components it is meant to guard', () => {
        // A sanity line: the sweep walked the tree, rather than an empty list
        expect(components().length).toBeGreaterThan(5);
        expect(everyComponent().length).toBeGreaterThan(100);
    });
});
