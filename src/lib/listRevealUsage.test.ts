/// <reference types="node" />
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Long lists settle their rows in from the first load, which only happens where
 * a row is handed to lib/listReveal.ts with `ref={revealRow}`. Nothing else
 * checks that, so a refactor can quietly drop it and the list simply pops in
 * again. These are the lists that do it; add a row here when adding one.
 */
const REVEALED = [
    'features/chores/ChoreListTab.tsx',
    'features/garden/LibraryView.tsx',
    'features/garden/PlantingCalendar.tsx',
    'features/health/journal/EntryRows.tsx',
    'features/houseplants/CareToday.tsx',
    'features/houseplants/PlantPhotos.tsx',
    'features/kitchen/PantryTab.tsx',
    'features/kitchen/book/BookChapters.tsx',
    'features/lists/ListsPanel.tsx',
    'features/pets/PetsBoard.tsx',
    'features/shopping/ShoppingPage.tsx',
    'features/shopping/deals/AdShelf.tsx',
    'features/shopping/deals/DealsPanel.tsx',
    'features/shopping/deals/FlyerSaleGroups.tsx',
    'features/shopping/deals/FlyersSection.tsx',
    'features/shopping/deals/WeeklyAdPanel.tsx',
    'features/shopping/offers/OfferGroups.tsx',
];

const SRC = fileURLToPath(new URL('../', import.meta.url));

function read(file: string): string {
    return readFileSync(`${SRC}${file}`, 'utf8');
}

/** Every component in src, as a path relative to it, so Windows and CI agree. */
function components(folder = SRC): string[] {
    return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
        const path = `${folder}${entry.name}`;
        if (entry.isDirectory()) return components(`${path}/`);
        if (!entry.name.endsWith('.tsx') || entry.name.includes('.test.')) return [];
        return [path.slice(SRC.length).replace(/\\/g, '/')];
    });
}

describe('long-list reveal', () => {
    it.each(REVEALED)('%s hands its rows to the reveal', (file) => {
        const text = read(file);
        expect(text, `${file} must import revealRow`).toMatch(/import \{[^}]*\brevealRow\b[^}]*\} from '[^']*lib\/listReveal'/);
        expect(text, `${file} must put ref={revealRow} on its rows`).toContain('ref={revealRow}');
    });

    it('names every component that uses the reveal', () => {
        // The import, not a mention in a comment
        const using = components()
            .filter((file) => /from '[^']*lib\/listReveal'/.test(read(file)))
            .sort();
        expect(using).toEqual([...REVEALED].sort());
    });
});
